// Turns an editor project into an ffmpeg command. Preview and export share
// the same timeline math via computeLayout / clipDuration.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const PRESETS = readJson('shared/presets.json');
const TRANSITIONS = readJson('shared/transitions.json');
const FONTS = readJson('shared/fonts.json');
const TEXT_ANIMATIONS = readJson('shared/text-animations.json');

export function clipDuration(c) {
  const src = Math.max(0.05, Number(c.trimEnd) - Number(c.trimStart));
  const speed = Number(c.speed) || 1;
  return src / speed;
}

export function transitionDuration(a, b) {
  if (!a || !b || !a.transition || a.transition.kind === 'none') return 0;
  const wanted = Math.max(0, Number(a.transition.duration) || 0);
  return Math.min(wanted, clipDuration(a) * 0.45, clipDuration(b) * 0.45);
}

/**
 * Piecewise-linear ffmpeg expression for one keyframe channel.
 * Returns null when there are no keyframes, so callers keep their plain path.
 * `timeVar` is `t` for drawtext and `time` for zoompan; `offset` converts a
 * layer-relative keyframe time into stream time.
 */
function keyframeExpr(keyframes, prop, fallback, options = {}) {
  const timeVar = options.timeVar || 't';
  const offset = Number(options.offset) || 0;
  const clock = offset > 0 ? `(${timeVar}-${offset.toFixed(3)})` : timeVar;
  const points = (Array.isArray(keyframes) ? keyframes : [])
    .filter((k) => k && Number.isFinite(Number(k.time)))
    .map((k) => ({
      time: Math.max(0, Number(k.time)),
      value: Number.isFinite(Number(k[prop])) ? Number(k[prop]) : fallback,
    }))
    .sort((a, b) => a.time - b.time);
  if (!points.length) return null;

  const num = (value) => value.toFixed(4);
  let expr = num(points[points.length - 1].value);
  for (let i = points.length - 2; i >= 0; i--) {
    const from = points[i];
    const to = points[i + 1];
    const span = Math.max(0.001, to.time - from.time);
    const segment =
      `${num(from.value)}+(${num(to.value - from.value)})*(${clock}-${from.time.toFixed(3)})/${span.toFixed(3)}`;
    expr = `if(lt(${clock},${to.time.toFixed(3)}),${segment},${expr})`;
  }
  return `if(lt(${clock},${points[0].time.toFixed(3)}),${num(points[0].value)},${expr})`;
}

/** Sequential layout: each transition overlaps the tail of a clip with the head of the next. */
export function computeLayout(clips) {
  const durations = clips.map(clipDuration);
  const transitions = clips.map((c, i) => (i < clips.length - 1 ? transitionDuration(c, clips[i + 1]) : 0));
  const items = [];
  let t = 0;
  for (let i = 0; i < clips.length; i++) {
    items.push({ start: t, end: t + durations[i], duration: durations[i], transitionOut: transitions[i] });
    t = t + durations[i] - transitions[i];
  }
  return { items, total: clips.length ? items[items.length - 1].end : 0 };
}

export function encoderArgs(encoder, width, height, fps) {
  const pixels = width * height * fps;
  // 1080p30 ≈ 6 Mbps, 4K30 ≈ 25 Mbps, 4K60 capped at 45 Mbps.
  const kbps = Math.max(2500, Math.min(45000, Math.round((pixels * 0.1) / 1000)));
  if (encoder === 'h264_amf') {
    return [
      '-c:v', 'h264_amf',
      '-quality', 'balanced',
      '-rc', 'vbr_peak',
      '-b:v', `${kbps}k`,
      '-maxrate', `${Math.round(kbps * 1.5)}k`,
      '-bufsize', `${kbps * 2}k`,
      '-pix_fmt', 'yuv420p',
    ];
  }
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
}

function fontFor(family, bold, jobRel, jobDir) {
  const entry = FONTS.find((f) => f.family === family) || FONTS[0];
  const fontsDir = path.join(process.env.WINDIR || 'C:/Windows', 'Fonts');
  const candidates = [bold ? entry.bold : entry.regular, entry.regular, 'segoeui.ttf'].filter(Boolean);
  for (const name of candidates) {
    const src = path.join(fontsDir, name);
    if (!fs.existsSync(src)) continue;
    const dir = path.join(jobDir, 'fonts');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, name);
    if (!fs.existsSync(dest)) fs.copyFileSync(src, dest);
    return `${jobRel}/fonts/${name}`;
  }
  return null;
}

/**
 * Builds the complete ffmpeg argument list (minus log/global flags).
 * cwd must be the project root so all paths are relative and colon-free.
 */
export function buildExport({ project, mediaList, jobRel, jobDir, encoder }) {
  const mediaMap = new Map(mediaList.map((m) => [m.id, m]));
  const clips = Array.isArray(project.clips) ? project.clips : [];
  const texts = Array.isArray(project.texts) ? project.texts : [];
  const audioClips = Array.isArray(project.audio) ? project.audio : [];

  if (!clips.length) throw new Error('The timeline is empty — add a clip before exporting.');

  const width = Math.round(Number(project.width) || 1920);
  const height = Math.round(Number(project.height) || 1080);
  const fps = Math.max(1, Math.round(Number(project.fps) || 30));
  if (width % 2 || height % 2) throw new Error('Export resolution must use even numbers.');

  const layout = computeLayout(clips);
  const args = [];
  const inputs = [];
  let index = 0;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const media = mediaMap.get(clip.mediaId);
    if (!media) throw new Error(`Clip ${i + 1} references missing media.`);
    const file = media.file;
    if (!fs.existsSync(path.join(ROOT, file))) throw new Error(`Media file not found: ${media.name || file}`);

    if (media.kind === 'image') {
      args.push('-loop', '1', '-t', clipDuration(clip).toFixed(3), '-i', file);
    } else {
      const ss = Math.max(0, Number(clip.trimStart) || 0);
      const dur = Math.max(0.05, (Number(clip.trimEnd) || 0) - ss);
      args.push('-ss', ss.toFixed(3), '-t', dur.toFixed(3), '-i', file);
    }
    inputs.push({ index: index++, clip, media, slot: i });
  }

  for (const clip of audioClips) {
    const media = mediaMap.get(clip.mediaId);
    if (!media) continue;
    if (!fs.existsSync(path.join(ROOT, media.file))) continue;
    const ss = Math.max(0, Number(clip.trimStart) || 0);
    const dur = Math.max(0.05, (Number(clip.trimEnd) || 0) - ss);
    args.push('-ss', ss.toFixed(3), '-t', dur.toFixed(3), '-i', media.file);
    inputs.push({ index: index++, media, audioClip: clip });
  }

  const lines = [];
  const videoLabels = [];

  inputs
    .filter((i) => i.clip)
    .forEach((input) => {
      const clip = input.clip;
      const speed = Number(clip.speed) || 1;
      const chain = ['setpts=PTS-STARTPTS'];
      if (speed !== 1) chain.push(`setpts=PTS/${speed}`);
      chain.push(
        `fps=${fps}`,
        `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`
      );

      // Keyframed zoom/pan: only add this pass when the clip actually has keyframes.
      // Pan is expressed in input pixels, which is half the zoomed overscan, matching
      // the clamped offsets the canvas preview uses.
      const zoomExpr = keyframeExpr(clip.keyframes, 'scale', 1, { timeVar: 'time' });
      if (zoomExpr) {
        const panX = keyframeExpr(clip.keyframes, 'x', 0, { timeVar: 'time' });
        const panY = keyframeExpr(clip.keyframes, 'y', 0, { timeVar: 'time' });
        chain.push(
          `zoompan=z='max(1,min(4,${zoomExpr}))'` +
            `:x='iw/2-(iw/zoom/2)-(${panX})*(iw/zoom)'` +
            `:y='ih/2-(ih/zoom/2)-(${panY})*(ih/zoom)'` +
            `:d=1:s=${width}x${height}:fps=${fps}`
        );
      }

      chain.push('setsar=1', 'settb=AVTB', 'format=yuv420p');

      const preset = PRESETS.find((p) => p.id === clip.filter);
      const intensity = Math.max(0, Math.min(1, Number(clip.filterIntensity ?? 1)));
      const out = `v${input.slot}`;

      if (preset && preset.ffmpeg && intensity > 0.001) {
        lines.push(`[${input.index}:v]${chain.join(',')}[b${input.slot}]`);
        lines.push(`[b${input.slot}]split=2[s1${input.slot}][s2${input.slot}]`);
        lines.push(`[s2${input.slot}]${preset.ffmpeg}[f${input.slot}]`);
        // blend's opacity weights the first input, so invert to get filter strength.
        lines.push(
          `[s1${input.slot}][f${input.slot}]blend=all_mode=normal:all_opacity=${(1 - intensity).toFixed(3)}[${out}]`
        );
      } else {
        lines.push(`[${input.index}:v]${chain.join(',')}[${out}]`);
      }
      videoLabels.push(out);
    });

  let current = videoLabels[0];
  let accumulated = layout.items[0].duration;

  for (let i = 1; i < videoLabels.length; i++) {
    const transition = layout.items[i - 1].transitionOut;
    const kind = clips[i - 1].transition?.kind;
    const xfade = TRANSITIONS.find((t) => t.id === kind)?.xfade;
    if (transition > 0.01 && xfade) {
      const offset = Math.max(0, accumulated - transition);
      lines.push(
        `[${current}][${videoLabels[i]}]xfade=transition=${xfade}:duration=${transition.toFixed(3)}:offset=${offset.toFixed(3)}[x${i}]`
      );
      current = `x${i}`;
      accumulated = accumulated + layout.items[i].duration - transition;
    } else {
      lines.push(`[${current}][${videoLabels[i]}]concat=n=2:v=1:a=0[x${i}]`);
      current = `x${i}`;
      accumulated += layout.items[i].duration;
    }
  }

  // Text overlays (one drawtext per rendered line so multiline text matches preview).
  let textOut = current;
  texts.forEach((text, ti) => {
    const rows = String(text.text ?? '').split('\n').slice(0, 5);
    if (!rows.some((r) => r.trim().length)) return;
    const fontSize = Math.max(10, Math.round(Number(text.size) || 64));
    const lineHeight = fontSize * 1.25;
    const start = Math.max(0, Number(text.start) || 0);
    const end = Math.max(start + 0.05, Number(text.end) || start + 3);
    const opacity = Math.max(0, Math.min(1, Number(text.opacity ?? 1)));
    const font = fontFor(text.font || 'Segoe UI', !!text.bold, jobRel, jobDir);
    const color = `${text.color || '#ffffff'}@${opacity.toFixed(2)}`;

    // Same catalog and maths as textAnimation() in src/lib/model.ts.
    const anim = TEXT_ANIMATIONS.find((entry) => entry.id === (text.animation || 'none')) || TEXT_ANIMATIONS[0];
    const span = Math.max(0.05, end - start);
    const animDuration = Math.min(Math.max(0.05, Number(text.animationDuration) || 0.5), span);
    // in-animations ramp 0→1 from the start; out-animations ramp 1→0 towards the end.
    const progress =
      anim.mode === 'out'
        ? `min(1,max(0,(${end.toFixed(3)}-t)/${animDuration.toFixed(3)}))`
        : `min(1,max(0,(t-${start.toFixed(3)})/${animDuration.toFixed(3)}))`;

    // Keyframe times are relative to the layer start; drawtext's t is stream time.
    const kfX = keyframeExpr(text.keyframes, 'x', 0, { offset: start });
    const kfY = keyframeExpr(text.keyframes, 'y', 0, { offset: start });
    const kfOpacity = keyframeExpr(text.keyframes, 'opacity', 1, { offset: start });

    rows.forEach((row, ri) => {
      if (!row.trim()) return;
      const textFile = `${jobRel}/text_${ti}_${ri}.txt`;
      fs.writeFileSync(path.join(ROOT, textFile), row);
      const offsetY = (ri - (rows.length - 1) / 2) * lineHeight;
      let xExpr = `w*${(Number(text.x ?? 0.5)).toFixed(4)}-text_w/2`;
      let yExpr = `h*${(Number(text.y ?? 0.5)).toFixed(4)}-text_h/2+${offsetY.toFixed(2)}`;
      if (kfX) xExpr += `+(${kfX})*w`;
      if (kfY) yExpr += `+(${kfY})*h`;
      let alphaExpr = '';
      const fade = anim.mode !== 'none' && anim.fade;
      if (anim.mode !== 'none') {
        if (anim.dx) xExpr += `+(${anim.dx.toFixed(4)}*w)*(1-${progress})`;
        if (anim.dy) yExpr += `+(${anim.dy.toFixed(4)}*h)*(1-${progress})`;
      }
      if (fade && kfOpacity) alphaExpr = `:alpha='(${progress})*(${kfOpacity})'`;
      else if (fade) alphaExpr = `:alpha='${progress}'`;
      else if (kfOpacity) alphaExpr = `:alpha='${kfOpacity}'`;
      let filter =
        `${font ? `fontfile=${font}:` : ''}textfile=${textFile}:fontsize=${fontSize}:fontcolor=${color}` +
        `:x='${xExpr}':y='${yExpr}'${alphaExpr}:shadowcolor=black@0.55:shadowx=3:shadowy=3`;
      if (text.box) {
        filter += `:box=1:boxcolor=${text.boxColor || '#000000'}@0.55:boxborderw=${Math.round(fontSize * 0.22)}`;
      }
      filter += `:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`;
      const label = `tx${ti}_${ri}`;
      lines.push(`[${textOut}]drawtext=${filter}[${label}]`);
      textOut = label;
    });
  });

  // Audio: clip audio + music track, delayed into place and mixed.
  const audioLabels = [];
  let audioCount = 0;

  inputs
    .filter((i) => i.clip)
    .forEach((input) => {
      const clip = input.clip;
      if (!input.media.hasAudio) return;
      const speed = Number(clip.speed) || 1;
      const srcDur = Math.max(0.05, Number(clip.trimEnd) - Number(clip.trimStart));
      const slot = input.slot;
      const fadeIn = slot > 0 ? layout.items[slot - 1].transitionOut : 0;
      const fadeOut = layout.items[slot].transitionOut;
      const volume = clip.muted ? 0 : Math.max(0, Math.min(2, Number(clip.volume ?? 1)));
      let chain =
        `[${input.index}:a]atrim=0:${srcDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`;
      if (speed !== 1) chain += `,atempo=${speed}`;
      chain += `,volume=${volume.toFixed(2)}`;
      if (fadeIn > 0.01) chain += `,afade=t=in:st=0:d=${fadeIn.toFixed(3)}`;
      if (fadeOut > 0.01) {
        chain += `,afade=t=out:st=${Math.max(0, layout.items[slot].duration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`;
      }
      const delayMs = Math.round(layout.items[slot].start * 1000);
      chain += `,adelay=${delayMs}|${delayMs}[av${slot}]`;
      lines.push(chain);
      audioLabels.push(`av${slot}`);
      audioCount++;
    });

  inputs
    .filter((i) => i.audioClip)
    .forEach((input, ai) => {
      const clip = input.audioClip;
      const srcDur = Math.max(0.05, Number(clip.trimEnd) - Number(clip.trimStart));
      const volume = Math.max(0, Math.min(2, Number(clip.volume ?? 1)));
      const fadeIn = Math.max(0, Number(clip.fadeIn ?? 0));
      const fadeOut = Math.max(0, Number(clip.fadeOut ?? 0));
      let chain =
        `[${input.index}:a]atrim=0:${srcDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${volume.toFixed(2)}`;
      if (fadeIn > 0.01) chain += `,afade=t=in:st=0:d=${Math.min(fadeIn, srcDur).toFixed(3)}`;
      if (fadeOut > 0.01) chain += `,afade=t=out:st=${Math.max(0, srcDur - fadeOut).toFixed(3)}:d=${Math.min(fadeOut, srcDur).toFixed(3)}`;
      const delayMs = Math.round(Math.max(0, Number(clip.start) || 0) * 1000);
      chain += `,adelay=${delayMs}|${delayMs}[aa${ai}]`;
      lines.push(chain);
      audioLabels.push(`aa${ai}`);
      audioCount++;
    });

  if (audioCount === 0) {
    args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
    lines.push(`[${index}:a]anull[aout]`);
  } else if (audioCount === 1) {
    lines.push(`[${audioLabels[0]}]anull[aout]`);
  } else {
    lines.push(
      `${audioLabels.map((l) => `[${l}]`).join('')}amix=inputs=${audioCount}:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]`
    );
  }

  args.push(
    '-filter_complex_script', `${jobRel}/filters.txt`,
    '-map', `[${textOut}]`,
    '-map', '[aout]',
    ...encoderArgs(encoder, width, height, fps),
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-t', layout.total.toFixed(3),
    '-movflags', '+faststart',
    '-y',
    `${jobRel}/output.mp4`
  );

  return { args, filterScript: lines.join(';\n') + ';\n', duration: layout.total };
}
