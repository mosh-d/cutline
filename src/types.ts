export type MediaKind = 'video' | 'audio' | 'image';

export interface MediaItem {
  id: string;
  name: string;
  file: string;
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  thumb: string | null;
}

export interface Keyframe {
  id: string;
  /** Seconds from the start of the clip or text layer. */
  time: number;
  /** Horizontal offset as a fraction of the canvas. */
  x: number;
  /** Vertical offset as a fraction of the canvas. */
  y: number;
  /** Multiplier for the clip's zoom (1 = unchanged). */
  scale: number;
  /** Multiplier for opacity (1 = unchanged). */
  opacity: number;
}

export interface Transition {
  kind: string;
  duration: number;
}

export interface VideoClip {
  id: string;
  mediaId: string;
  trimStart: number;
  trimEnd: number;
  speed: number;
  volume: number;
  muted: boolean;
  filter: string;
  filterIntensity: number;
  transition: Transition;
  /** Id from shared/clip-animations.json. */
  animation: string;
  animationDuration: number;
  keyframes: Keyframe[];
}

export interface AudioClip {
  id: string;
  mediaId: string;
  start: number;
  trimStart: number;
  trimEnd: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

export interface TextClip {
  id: string;
  text: string;
  start: number;
  end: number;
  x: number;
  y: number;
  size: number;
  color: string;
  font: string;
  bold: boolean;
  box: boolean;
  boxColor: string;
  opacity: number;
  /** Id from shared/text-animations.json. */
  animation: string;
  animationDuration: number;
  keyframes: Keyframe[];
}

export interface Project {
  name: string;
  width: number;
  height: number;
  fps: number;
  clips: VideoClip[];
  texts: TextClip[];
  audio: AudioClip[];
}

export type Selection = { kind: 'clip' | 'audio' | 'text'; id: string } | null;
