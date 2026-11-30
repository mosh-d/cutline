import type { Keyframe, Project, TextClip, VideoClip } from '../types';
import TEXT_ANIMATIONS from '../../shared/text-animations.json';
import CLIP_ANIMATIONS from '../../shared/clip-animations.json';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function clipDuration(clip: VideoClip) {
  const source = Math.max(0.05, Number(clip.trimEnd) - Number(clip.trimStart));
  return source / (Number(clip.speed) || 1);
}

export function transitionDuration(a: VideoClip, b: VideoClip) {
  if (!a || !b || !a.transition || a.transition.kind === 'none') return 0;
  const wanted = Math.max(0, Number(a.transition.duration) || 0);
  return Math.min(wanted, clipDuration(a) * 0.45, clipDuration(b) * 0.45);
}

export interface LayoutItem {
  index: number;
  start: number;
  end: number;
  duration: number;
  transitionOut: number;
}

export function layoutVideo(clips: VideoClip[]): { items: LayoutItem[]; total: number } {
  const durations = clips.map(clipDuration);
  const transitions = clips.map((c, i) => (i < clips.length - 1 ? transitionDuration(c, clips[i + 1]) : 0));
  const items: LayoutItem[] = [];
  let t = 0;
  for (let i = 0; i < clips.length; i++) {
    items.push({ index: i, start: t, end: t + durations[i], duration: durations[i], transitionOut: transitions[i] });
    t = t + durations[i] - transitions[i];
  }
  return { items, total: clips.length ? items[items.length - 1].end : 0 };
}

interface TextAnimation {
  id: string;
  label: string;
  kind: 'none' | 'slide' | 'type' | 'bounce' | 'pulse' | 'wave';
  mode: 'none' | 'in' | 'out' | 'loop';
  fade: boolean;
  dx: number;
  dy: number;
  amplitude?: number;
  cycles?: number;
  floor?: number;
  period?: number;
  maxSteps?: number;
}

export const TEXT_ANIMATION_CATALOG = TEXT_ANIMATIONS as TextAnimation[];

export interface TextAnimationState {
  alpha: number;
  dx: number;
  dy: number;
  /** Fraction of the text visible so far; only typewriter uses it. */
  reveal: number;
}

/**
 * Animation state for a text layer at a given time. Offsets are fractions of the
 * canvas, so the preview multiplies by width/height and ffmpeg by `w`/`h`.
 * Formulas are mirrored in server/ffmpeg.mjs — change both together.
 */
export function textAnimation(text: TextClip, time: number): TextAnimationState {
  const anim = TEXT_ANIMATION_CATALOG.find((entry) => entry.id === (text.animation || 'none')) || TEXT_ANIMATION_CATALOG[0];
  const idle: TextAnimationState = { alpha: 1, dx: 0, dy: 0, reveal: 1 };
  if (!anim || anim.kind === 'none' || anim.mode === 'none') return idle;

  const start = Number(text.start) || 0;
  const local = Math.max(0, time - start);
  const span = Math.max(0.05, Number(text.end) - start);
  const duration = Math.min(Math.max(0.05, Number(text.animationDuration) || 0.5), span);
  const progress =
    anim.mode === 'out'
      ? clamp((Number(text.end) - time) / duration, 0, 1)
      : clamp(local / duration, 0, 1);

  switch (anim.kind) {
    case 'type':
      return { ...idle, reveal: progress };
    case 'bounce':
      return {
        ...idle,
        alpha: anim.fade ? progress : 1,
        dy: -(anim.amplitude || 0.05) * (1 - progress) * Math.abs(Math.cos(progress * Math.PI * (anim.cycles || 3))),
      };
    case 'pulse': {
      const floor = clamp(Number(anim.floor ?? 0.55), 0, 1);
      const wave = 0.5 + 0.5 * Math.sin((local / (anim.period || 1.2)) * Math.PI * 2);
      return { ...idle, alpha: floor + (1 - floor) * wave };
    }
    case 'wave':
      return {
        ...idle,
        dy: (anim.amplitude || 0.014) * Math.sin((local / (anim.period || 1.6)) * Math.PI * 2),
      };
    default:
      return {
        ...idle,
        alpha: anim.fade ? progress : 1,
        dx: (anim.dx || 0) * (1 - progress),
        dy: (anim.dy || 0) * (1 - progress),
      };
  }
}

/**
 * Characters visible for a typewriter reveal. The step cap bounds how many
 * drawtext filters the export needs; the preview uses the same maths so the
 * two reveal in the same chunks (step is 1 for ordinary captions).
 */
export function typewriterVisible(total: number, reveal: number, maxSteps = 160) {
  const step = Math.max(1, Math.ceil(total / Math.max(1, maxSteps)));
  return Math.min(total, Math.floor((total * clamp(reveal, 0, 1)) / step) * step);
}

export interface ClipAnimation {
  id: string;
  label: string;
  kind: 'none' | 'fade' | 'zoom' | 'shake' | 'sway';
  in?: boolean;
  out?: boolean;
  from?: number;
  to?: number;
  dx?: number;
  dy?: number;
  amount?: number;
  cycles?: number;
  period?: number;
  zoom?: number;
}

export const CLIP_ANIMATION_CATALOG = CLIP_ANIMATIONS as ClipAnimation[];

export interface ClipAnimationState {
  zoom: number;
  dx: number;
  dy: number;
  alpha: number;
}

/**
 * Motion for a video clip, in the clip's own timeline seconds. `duration` is the
 * clip's timeline length. Mirrored in server/ffmpeg.mjs.
 */
export function clipAnimation(clip: VideoClip, localTime: number, duration: number): ClipAnimationState {
  const anim = CLIP_ANIMATION_CATALOG.find((entry) => entry.id === (clip.animation || 'none')) || CLIP_ANIMATION_CATALOG[0];
  const idle: ClipAnimationState = { zoom: 1, dx: 0, dy: 0, alpha: 1 };
  if (!anim || anim.kind === 'none') return idle;

  const span = Math.max(0.05, duration);
  const animDuration = Math.min(Math.max(0.05, Number(clip.animationDuration) || 0.6), span);
  const progress = clamp(localTime / animDuration, 0, 1);

  switch (anim.kind) {
    case 'fade':
      return {
        ...idle,
        alpha: Math.min(
          anim.in ? progress : 1,
          anim.out ? clamp((span - localTime) / animDuration, 0, 1) : 1
        ),
      };
    case 'zoom':
      return {
        ...idle,
        zoom: (anim.from ?? 1) + ((anim.to ?? 1) - (anim.from ?? 1)) * progress,
        dx: (anim.dx || 0) * progress,
        dy: (anim.dy || 0) * progress,
      };
    case 'shake': {
      const decay = 1 - progress;
      const angle = progress * Math.PI * 2 * (anim.cycles || 4);
      return {
        ...idle,
        zoom: anim.zoom || 1.06,
        dx: (anim.amount || 0.01) * decay * Math.sin(angle),
        dy: (anim.amount || 0.01) * decay * Math.cos(angle * 1.3),
      };
    }
    case 'sway':
      return {
        ...idle,
        zoom: anim.zoom || 1.1,
        dx: (anim.amount || 0.03) * Math.sin((localTime / (anim.period || 3)) * Math.PI * 2),
      };
    default:
      return idle;
  }
}

export interface KeyframeState {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

const neutralKeyframe: KeyframeState = { x: 0, y: 0, scale: 1, opacity: 1 };

/** Linear interpolation between keyframes; holds the first/last value outside them. */
export function keyframeState(keyframes: Keyframe[] | undefined, localTime: number): KeyframeState {
  const list = (keyframes || []).filter((k) => Number.isFinite(k.time)).slice().sort((a, b) => a.time - b.time);
  if (!list.length) return neutralKeyframe;
  const valueOf = (k: Keyframe): KeyframeState => ({
    x: Number.isFinite(k.x) ? k.x : 0,
    y: Number.isFinite(k.y) ? k.y : 0,
    scale: Number.isFinite(k.scale) ? k.scale : 1,
    opacity: Number.isFinite(k.opacity) ? k.opacity : 1,
  });
  const first = valueOf(list[0]);
  if (localTime <= list[0].time) return first;
  for (let i = 1; i < list.length; i++) {
    const to = list[i];
    if (localTime <= to.time) {
      const from = list[i - 1];
      const a = valueOf(from);
      const b = valueOf(to);
      const span = Math.max(0.001, to.time - from.time);
      const t = (localTime - from.time) / span;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        scale: a.scale + (b.scale - a.scale) * t,
        opacity: a.opacity + (b.opacity - a.opacity) * t,
      };
    }
  }
  return valueOf(list[list.length - 1]);
}

export function projectDuration(project: Project) {
  let total = layoutVideo(project.clips).total;
  for (const text of project.texts) total = Math.max(total, text.end);
  for (const audio of project.audio) total = Math.max(total, audio.start + (audio.trimEnd - audio.trimStart));
  return total;
}

export function formatTime(seconds: number) {
  const s = Math.max(0, seconds || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

export function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function hexToRgba(hex: string, alpha: number) {
  const clean = (hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

/** Splits a video clip at an absolute timeline time, preserving transitions on the tail half. */
export function splitVideoClip(project: Project, clipId: string, time: number): Project {
  const index = project.clips.findIndex((c) => c.id === clipId);
  if (index < 0) return project;
  const layout = layoutVideo(project.clips);
  const item = layout.items[index];
  const local = time - item.start;
  if (local <= 0.12 || local >= item.duration - 0.12) return project;
  const clip = project.clips[index];
  const cut = clamp(clip.trimStart + local * (clip.speed || 1), clip.trimStart + 0.05, clip.trimEnd - 0.05);
  const first: VideoClip = { ...clip, trimEnd: cut, transition: { kind: 'none', duration: 0 } };
  const second: VideoClip = { ...clip, id: uid(), trimStart: cut };
  const clips = [...project.clips];
  clips.splice(index, 1, first, second);
  return { ...project, clips };
}
