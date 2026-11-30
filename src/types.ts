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
