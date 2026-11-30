import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import {
  clamp,
  clipAnimation,
  formatTime,
  hexToRgba,
  keyframeState,
  layoutVideo,
  projectDuration,
  textAnimation,
  typewriterVisible,
  TEXT_ANIMATION_CATALOG,
} from '../lib/model';
import type { ClipAnimationState, KeyframeState } from '../lib/model';
import type { LayoutItem } from '../lib/model';
import type { MediaItem, Project, TextClip, VideoClip } from '../types';
import PRESETS from '../../shared/presets.json';

type PoolEntry = {
  el: HTMLVideoElement | HTMLImageElement;
  isImage: boolean;
  mediaId: string;
  src?: MediaElementAudioSourceNode;
  gain?: GainNode;
};

type ActiveClip = {
  clip: VideoClip;
  item: LayoutItem;
  el: HTMLVideoElement | HTMLImageElement;
  kf: KeyframeState;
  anim: ClipAnimationState;
  /** Keyframe zoom multiplied by the clip animation's zoom, clamped to zoompan's range. */
  zoom: number;
  /** Combined pan in canvas pixels, clamped to the overscan so it matches zoompan. */
  pan: { x: number; y: number };
};

export default function Preview() {
  const editor = useEditor();
  const { project, mediaMap, playback, selection, update, pushHistory, setSelection, preferences } = editor;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const totalRef = useRef<HTMLSpanElement>(null);
  const projectRef = useRef<Project>(project);
  const mediaMapRef = useRef(mediaMap);
  const selectionRef = useRef(selection);
  const updateRef = useRef(update);
  const pushHistoryRef = useRef(pushHistory);
  const setSelectionRef = useRef(setSelection);

  projectRef.current = project;
  mediaMapRef.current = mediaMap;
  selectionRef.current = selection;
  updateRef.current = update;
  pushHistoryRef.current = pushHistory;
  setSelectionRef.current = setSelection;

  const [playing, setPlaying] = useState(() => playback.playing);
  const [buffering, setBuffering] = useState(false);
  const [warming, setWarming] = useState<{ done: number; total: number } | null>(null);
  const bufferingRef = useRef(false);
  const bufferingSinceRef = useRef(0);
  const warmRef = useRef<(() => void) | null>(null);
  const pool = useRef(new Map<string, PoolEntry>());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; x: number; y: number; w: number; h: number } | null>(
    null
  );

  // Canvas internal resolution follows the project aspect, capped for smooth preview.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cap = preferences.previewCap || 1280;
    const scale = Math.min(1, cap / Math.max(project.width, project.height));
    let width = Math.max(2, Math.round(project.width * scale));
    let height = Math.max(2, Math.round(project.height * scale));
    if (width % 2) width -= 1;
    if (height % 2) height -= 1;
    canvas.width = width;
    canvas.height = height;
  }, [project.width, project.height, preferences.previewCap]);

  useEffect(() => {
    const unsub = playback.subscribe(() => {
      setPlaying((prev) => (prev === playback.playing ? prev : playback.playing));
      if (totalRef.current) totalRef.current.textContent = formatTime(projectDuration(projectRef.current));
    });
    return () => {
      unsub();
    };
  }, [playback]);

  // Main render + playback loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const ensureAudio = (entry: PoolEntry) => {
      if (!window.AudioContext) return;
      if (!audioCtxRef.current) {
        try {
          audioCtxRef.current = new AudioContext();
        } catch {
          return;
        }
      }
      if (!entry.src) {
        try {
          entry.src = audioCtxRef.current.createMediaElementSource(entry.el as HTMLVideoElement);
          entry.gain = audioCtxRef.current.createGain();
          entry.src.connect(entry.gain);
          entry.gain.connect(audioCtxRef.current.destination);
        } catch {
          /* element already routed */
        }
      }
    };

    const getEntry = (clip: VideoClip, media: MediaItem): PoolEntry => {
      let entry = pool.current.get(clip.id);
      if (entry && entry.mediaId === media.id) return entry;
      if (entry) {
        try {
          (entry.el as HTMLVideoElement).pause?.();
          entry.el.remove();
        } catch {
          /* noop */
        }
        pool.current.delete(clip.id);
      }

      const isImage = media.kind === 'image';
      const el = isImage ? document.createElement('img') : document.createElement('video');
      el.src = '/' + media.file;
      el.style.position = 'fixed';
      el.style.left = '-10000px';
      el.style.top = '0';
      el.style.width = '2px';
      el.style.height = '2px';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      if (!isImage) {
        const video = el as HTMLVideoElement;
        video.preload = 'auto';
        video.playsInline = true;
        video.muted = false;
      }
      document.body.appendChild(el);
      entry = { el, isImage, mediaId: media.id };
      pool.current.set(clip.id, entry);
      return entry;
    };

    const prepare = (clip: VideoClip, item: LayoutItem, time: number) => {
      const media = mediaMapRef.current.get(clip.mediaId);
      if (!media) return null;
      const entry = getEntry(clip, media);
      if (entry.isImage) return entry.el;

      const video = entry.el as HTMLVideoElement;
      const speed = clamp(Number(clip.speed) || 1, 0.25, 4);
      const sourceTime = clamp(clip.trimStart + (time - item.start) * speed, clip.trimStart, Math.max(clip.trimStart, clip.trimEnd - 0.02));
      video.playbackRate = speed;

      if (playback.playing) {
        ensureAudio(entry);
        audioCtxRef.current?.resume().catch(() => {});
        if (entry.gain) entry.gain.gain.value = clip.muted ? 0 : clamp(Number(clip.volume ?? 1), 0, 2);
        if (video.paused) video.play().catch(() => {});
        if (Math.abs(video.currentTime - sourceTime) > 0.3) video.currentTime = sourceTime;
      } else {
        if (!video.paused) video.pause();
        if (Math.abs(video.currentTime - sourceTime) > 0.03) video.currentTime = sourceTime;
        if (entry.gain) entry.gain.gain.value = 0;
      }
      return video;
    };

    const paintClip = (
      ctx: CanvasRenderingContext2D,
      clip: VideoClip,
      el: HTMLVideoElement | HTMLImageElement,
      alpha: number,
      dx: number,
      dy: number,
      zoom: number
    ) => {
      const canvas = ctx.canvas;
      const W = canvas.width;
      const H = canvas.height;
      const source = el as HTMLVideoElement;
      const iw = source.videoWidth || (el as HTMLImageElement).naturalWidth;
      const ih = source.videoHeight || (el as HTMLImageElement).naturalHeight;
      if (!iw || !ih || alpha <= 0.001) return;
      const scale = Math.min(W / iw, H / ih) * zoom;
      const dw = iw * scale;
      const dh = ih * scale;
      const x = (W - dw) / 2 + dx;
      const y = (H - dh) / 2 + dy;

      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(el, x, y, dw, dh);
      const preset = PRESETS.find((presetItem) => presetItem.id === clip.filter);
      const intensity = clamp(Number(clip.filterIntensity ?? 1), 0, 1);
      if (preset && preset.css !== 'none' && intensity > 0.001) {
        ctx.globalAlpha = clamp(alpha, 0, 1) * intensity;
        ctx.filter = preset.css;
        ctx.drawImage(el, x, y, dw, dh);
        ctx.filter = 'none';
      }
      ctx.restore();
    };

    const paintTransition = (
      ctx: CanvasRenderingContext2D,
      prev: ActiveClip,
      next: ActiveClip,
      kind: string,
      progress: number
    ) => {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      const paint = (active: ActiveClip, alpha: number, dx: number, zoom: number) =>
        paintClip(
          ctx,
          active.clip,
          active.el,
          alpha * active.anim.alpha,
          dx + active.pan.x,
          active.pan.y,
          zoom * active.zoom
        );
      switch (kind) {
        case 'slideLeft':
          paint(prev, 1, -progress * W, 1);
          paint(next, 1, (1 - progress) * W, 1);
          break;
        case 'slideRight':
          paint(prev, 1, progress * W, 1);
          paint(next, 1, -(1 - progress) * W, 1);
          break;
        case 'wipeLeft':
          paint(prev, 1, 0, 1);
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W * progress, H);
          ctx.clip();
          paint(next, 1, 0, 1);
          ctx.restore();
          break;
        case 'wipeRight':
          paint(prev, 1, 0, 1);
          ctx.save();
          ctx.beginPath();
          ctx.rect(W * (1 - progress), 0, W * progress, H);
          ctx.clip();
          paint(next, 1, 0, 1);
          ctx.restore();
          break;
        case 'zoom':
          paint(prev, 1 - progress * 0.85, 0, 1 + progress * 0.18);
          paint(next, Math.min(1, progress * 1.5), 0, 1.25 - progress * 0.25);
          break;
        case 'circle':
          paint(prev, 1, 0, 1);
          ctx.save();
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, Math.hypot(W, H) * 0.5 * progress, 0, Math.PI * 2);
          ctx.clip();
          paint(next, 1, 0, 1);
          ctx.restore();
          break;
        case 'fadeBlack':
          if (progress < 0.5) paint(prev, 1 - progress * 2, 0, 1);
          else paint(next, (progress - 0.5) * 2, 0, 1);
          break;
        case 'fade':
        case 'dissolve':
        default:
          paint(prev, 1, 0, 1);
          paint(next, progress, 0, 1);
          break;
      }
    };

    const paintTexts = (
      ctx: CanvasRenderingContext2D,
      proj: Project,
      time: number,
      selectedId: string | null
    ) => {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      const scale = W / proj.width;
      for (const text of proj.texts) {
        if (time < text.start || time > text.end) continue;
        const anim = textAnimation(text, time);
        const kf = keyframeState(text.keyframes, time - text.start);
        const alpha = anim.alpha * kf.opacity;
        if (alpha <= 0.001) continue;
        const ox = (anim.dx + kf.x) * W;
        const oy = (anim.dy + kf.y) * H;
        const size = Math.max(8, text.size * scale);
        const lineHeight = size * 1.25;
        const rows = text.text.split('\n');
        const animDef = TEXT_ANIMATION_CATALOG.find((entry) => entry.id === text.animation);
        const typing = animDef?.kind === 'type';
        const totalChars = rows.join('').length;
        const visibleChars = typing ? typewriterVisible(totalChars, anim.reveal, animDef?.maxSteps ?? 160) : totalChars;
        if (typing && visibleChars <= 0) continue;
        let remaining = visibleChars;
        // Typing grows from the layer's left edge, which is also what the export
        // can anchor to without measuring the full string.
        const rowX = text.x * W + ox;
        ctx.save();
        ctx.textAlign = typing ? 'left' : 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${text.bold ? '700' : '400'} ${size}px "${text.font}", "Segoe UI", sans-serif`;
        ctx.globalAlpha = clamp(text.opacity ?? 1, 0, 1) * clamp(alpha, 0, 1);

        const shownRows: string[] = [];
        rows.forEach((row, index) => {
          const shown = typing ? row.slice(0, clamp(remaining, 0, row.length)) : row;
          if (typing) remaining -= row.length;
          shownRows.push(shown);
          const y = text.y * H + oy + (index - (rows.length - 1) / 2) * lineHeight;
          if (!shown) return;
          const x = rowX;
          if (text.box) {
            const metrics = ctx.measureText(shown);
            const padX = size * 0.28;
            ctx.fillStyle = hexToRgba(text.boxColor || '#000000', 0.55);
            const boxX = typing ? x - padX : x - metrics.width / 2 - padX;
            ctx.fillRect(boxX, y - lineHeight / 2, metrics.width + padX * 2, lineHeight);
          }
          ctx.shadowColor = 'rgba(0,0,0,0.55)';
          ctx.shadowBlur = size * 0.08;
          ctx.shadowOffsetY = size * 0.05;
          ctx.fillStyle = text.color || '#ffffff';
          ctx.fillText(shown, x, y);
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        });

        if (selectedId === text.id) {
          const widths = shownRows.map((row) => ctx.measureText(row || ' ').width);
          const boxWidth = Math.max(...widths, 12) + size * 0.35;
          const boxHeight = rows.length * lineHeight + size * 0.25;
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(77,141,255,0.95)';
          ctx.lineWidth = Math.max(1, size * 0.03);
          ctx.setLineDash([size * 0.14, size * 0.1]);
          const boxX = typing ? rowX - size * 0.15 : rowX - boxWidth / 2;
          ctx.strokeRect(boxX, text.y * H + oy - boxHeight / 2, boxWidth, boxHeight);
        }
        ctx.restore();
      }
    };

    const setBufferingState = (value: boolean) => {
      if (bufferingRef.current === value) return;
      bufferingRef.current = value;
      if (value) bufferingSinceRef.current = performance.now();
      setBuffering(value);
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const proj = projectRef.current;
      const time = playback.time;
      const W = canvas.width;
      const H = canvas.height;

      const layout = layoutVideo(proj.clips);
      const active: ActiveClip[] = [];
      layout.items.forEach((item, index) => {
        const clip = proj.clips[index];
        if (!clip) return;
        if (time < item.start - 1e-4 || time > item.end + 1e-4) return;
        const el = prepare(clip, item, time);
        if (!el) return;
        const rawKf = keyframeState(clip.keyframes, time - item.start);
        const anim = clipAnimation(clip, time - item.start, item.duration);
        // Same 1–4x range the export's zoompan clamps to, so preview and file agree.
        const kf = { ...rawKf, scale: clamp(rawKf.scale, 1, 4) };
        const zoom = clamp(kf.scale * anim.zoom, 1, 4);
        const iw = (el as HTMLVideoElement).videoWidth || (el as HTMLImageElement).naturalWidth;
        const ih = (el as HTMLVideoElement).videoHeight || (el as HTMLImageElement).naturalHeight;
        let panX = 0;
        let panY = 0;
        if (iw && ih) {
          // Only pan inside the overscan created by the zoom, matching zoompan's cropping.
          const fit = Math.min(W / iw, H / ih) * zoom;
          const overscanX = Math.max(0, (iw * fit - W) / 2);
          const overscanY = Math.max(0, (ih * fit - H) / 2);
          panX = clamp((kf.x + anim.dx) * W, -overscanX, overscanX);
          panY = clamp((kf.y + anim.dy) * H, -overscanY, overscanY);
        }
        active.push({ clip, item, el, kf, anim, zoom, pan: { x: panX, y: panY } });
      });

      const activeIds = new Set(active.map((a) => a.clip.id));
      const liveIds = new Set(proj.clips.map((c) => c.id));
      pool.current.forEach((entry, id) => {
        if (!liveIds.has(id)) {
          try {
            (entry.el as HTMLVideoElement).pause?.();
            entry.el.remove();
          } catch {
            /* noop */
          }
          pool.current.delete(id);
          return;
        }
        if (activeIds.has(id)) return;
        if (!entry.isImage) {
          const video = entry.el as HTMLVideoElement;
          if (!video.paused) video.pause();
        }
        if (entry.gain) entry.gain.gain.value = 0;
      });

      // Never paint over the last good frame while a clip has no decoded frame yet.
      // Clearing the canvas here was what made stalls look like black screens or stills.
      const waiting = active.some(({ el }) => {
        if (el.tagName === 'IMG') {
          const image = el as HTMLImageElement;
          // A failed image never gets a width; do not wait on it forever.
          return image.naturalWidth === 0 && !image.complete;
        }
        const video = el as HTMLVideoElement;
        return !video.error && (video.readyState < 2 || video.seeking);
      });
      if (waiting) {
        setBufferingState(true);
        return;
      }
      setBufferingState(false);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.fillStyle = '#05060a';
      ctx.fillRect(0, 0, W, H);

      if (active.length >= 2) {
        const prev = active[0];
        const next = active[1];
        const kind = prev.clip.transition?.kind || 'none';
        const overlap = Math.max(0.001, prev.item.end - next.item.start);
        const progress = clamp((time - next.item.start) / overlap, 0, 1);
        paintTransition(ctx, prev, next, kind, progress);
      } else if (active.length === 1) {
        paintClip(
          ctx,
          active[0].clip,
          active[0].el,
          active[0].anim.alpha,
          active[0].pan.x,
          active[0].pan.y,
          active[0].zoom
        );
      }

      paintTexts(
        ctx,
        proj,
        time,
        selectionRef.current?.kind === 'text' ? selectionRef.current.id : null
      );

      if (timeRef.current) timeRef.current.textContent = formatTime(playback.time);
    };

    // Warms every clip at its in-point so the first play does not stall on a seek.
    const seekReady = (video: HTMLVideoElement, time: number) =>
      new Promise<void>((resolve) => {
        let finished = false;
        let timer = 0;
        const finish = () => {
          if (finished) return;
          finished = true;
          video.removeEventListener('seeked', finish);
          video.removeEventListener('loadeddata', finish);
          window.clearTimeout(timer);
          resolve();
        };
        timer = window.setTimeout(finish, 1500);
        video.addEventListener('seeked', finish);
        video.addEventListener('loadeddata', finish);
        try {
          video.currentTime = time;
        } catch {
          finish();
          return;
        }
        if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.05) finish();
      });

    const warm = async () => {
      const clips = projectRef.current.clips;
      if (!clips.length) return;
      playback.playing = false;
      playback.emit();
      setWarming({ done: 0, total: clips.length });
      for (let index = 0; index < clips.length; index++) {
        const clip = clips[index];
        const media = mediaMapRef.current.get(clip.mediaId);
        if (media) {
          const entry = getEntry(clip, media);
          if (!entry.isImage) {
            const startAt = clamp(clip.trimStart + 0.05, 0, Math.max(clip.trimStart, clip.trimEnd - 0.02));
            await seekReady(entry.el as HTMLVideoElement, startAt);
          }
        }
        setWarming({ done: index + 1, total: clips.length });
      }
      setWarming(null);
    };
    warmRef.current = warm;

    const loop = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (playback.playing) {
        const total = projectDuration(projectRef.current);
        // Freeze the clock while the picture is not ready, so audio and video stay together —
        // but never for more than 2 s, so one broken file cannot stop playback for good.
        const stalled = bufferingRef.current && performance.now() - bufferingSinceRef.current < 2000;
        if (!stalled) playback.time = Math.min(total, playback.time + dt);
        if (playback.time >= total) {
          playback.time = total;
          playback.playing = false;
        }
      }
      draw();
      playback.emit();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const toggle = () => {
      if (!audioCtxRef.current) {
        try {
          audioCtxRef.current = new AudioContext();
        } catch {
          /* no audio */
        }
      }
      audioCtxRef.current?.resume().catch(() => {});
      if (!playback.playing) {
        if (playback.time >= projectDuration(projectRef.current) - 0.05) playback.seek(0);
        playback.playing = true;
      } else {
        playback.playing = false;
      }
      playback.emit();
    };
    window.addEventListener('cutline:toggle-play', toggle);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('cutline:toggle-play', toggle);
      pool.current.forEach((entry) => {
        try {
          (entry.el as HTMLVideoElement).pause?.();
          entry.el.remove();
        } catch {
          /* noop */
        }
      });
      warmRef.current = null;
      pool.current.clear();
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, [playback]);

  const togglePlay = () => {
    window.dispatchEvent(new CustomEvent('cutline:toggle-play'));
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const proj = projectRef.current;
    const time = playback.time;
    const scale = canvas.width / proj.width;

    let hit: TextClip | null = null;
    for (const text of proj.texts) {
      if (time < text.start || time > text.end) continue;
      const size = Math.max(8, text.size * scale);
      ctx.font = `${text.bold ? '700' : '400'} ${size}px "${text.font}", sans-serif`;
      const rows = text.text.split('\n');
      const width = Math.max(...rows.map((row) => ctx.measureText(row || ' ').width), 10);
      const height = rows.length * size * 1.25;
      const typing = text.animation === 'typewriter';
      const left = typing
        ? text.x * canvas.width - size * 0.15
        : text.x * canvas.width - width / 2 - size * 0.25;
      const top = text.y * canvas.height - height / 2 - size * 0.15;
      if (x >= left && x <= left + width + size * 0.5 && y >= top && y <= top + height + size * 0.3) hit = text;
    }

    if (!hit) {
      if (selectionRef.current?.kind === 'text') setSelectionRef.current(null);
      return;
    }

    setSelectionRef.current({ kind: 'text', id: hit.id });
    pushHistoryRef.current();
    dragRef.current = {
      id: hit.id,
      startX: event.clientX,
      startY: event.clientY,
      x: hit.x,
      y: hit.y,
      w: rect.width,
      h: rect.height,
    };
    canvas.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (event.clientX - drag.startX) / drag.w;
    const dy = (event.clientY - drag.startY) / drag.h;
    updateRef.current(
      (p) => ({
        ...p,
        texts: p.texts.map((text) =>
          text.id === drag.id ? { ...text, x: clamp(drag.x + dx, 0, 1), y: clamp(drag.y + dy, 0, 1) } : text
        ),
      }),
      false
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* noop */
    }
  };

  const total = projectDuration(project);

  return (
    <div className="stage">
      <div className="preview-wrap">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          aria-label="Video preview"
        />
        {(buffering || warming) && (
          <div className="preview-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>{warming ? `Pre-rendering ${warming.done} / ${warming.total}` : 'Rendering preview…'}</span>
          </div>
        )}
        {!project.clips.length && <div className="preview-empty">Add a clip to start editing</div>}
      </div>

      <div className="transport">
        <button className="icon-btn" onClick={() => playback.seek(0)} title="Go to start">
          <svg viewBox="0 0 24 24" width="16" height="16">
            <path d="M6 5v14M9 12l9-6v12z" fill="currentColor" />
          </svg>
        </button>
        <button className="icon-btn play" onClick={togglePlay} title="Play / Pause (Space)">
          {playing ? (
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M8 5l11 7-11 7z" fill="currentColor" />
            </svg>
          )}
        </button>
        <button
          className="ghost pre-render"
          onClick={() => warmRef.current?.()}
          disabled={!project.clips.length || warming !== null}
          title="Warm every clip at its in-point so playback starts without stalling"
        >
          {warming ? `Pre-rendering ${warming.done}/${warming.total}` : 'Pre-render'}
        </button>
        <span className="time readout">
          <span ref={timeRef}>00:00.0</span>
          <span className="muted"> / </span>
          <span ref={totalRef}>{formatTime(total)}</span>
        </span>
        <div className="spacer" />
        <span className="chip subtle">
          {project.width}×{project.height} · {project.fps} fps
        </span>
      </div>
    </div>
  );
}
