import type { Project, TextClip, VideoClip } from '../types';
import TEXT_ANIMATIONS from '../../shared/text-animations.json';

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
  mode: 'none' | 'in' | 'out';
  fade: boolean;
  dx: number;
  dy: number;
}

export const TEXT_ANIMATION_CATALOG = TEXT_ANIMATIONS as TextAnimation[];

/**
 * Animation state for a text layer at a given time. Offsets are fractions of the
 * canvas, so the preview multiplies by width/height and ffmpeg by `w`/`h`.
 */
export function textAnimation(text: TextClip, time: number): { alpha: number; dx: number; dy: number } {
  const anim = TEXT_ANIMATION_CATALOG.find((entry) => entry.id === (text.animation || 'none')) || TEXT_ANIMATION_CATALOG[0];
  if (!anim || anim.mode === 'none') return { alpha: 1, dx: 0, dy: 0 };
  const span = Math.max(0.05, Number(text.end) - Number(text.start));
  const duration = Math.min(Math.max(0.05, Number(text.animationDuration) || 0.5), span);
  const progress =
    anim.mode === 'out'
      ? clamp((Number(text.end) - time) / duration, 0, 1)
      : clamp((time - Number(text.start)) / duration, 0, 1);
  return {
    alpha: anim.fade ? progress : 1,
    dx: anim.dx * (1 - progress),
    dy: anim.dy * (1 - progress),
  };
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
