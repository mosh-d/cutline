import type { useEditor } from './editor';
import { layoutVideo, splitVideoClip, uid } from './model';
import type { TextClip } from '../types';

export type EditorApi = ReturnType<typeof useEditor>;

/** Creates a text overlay at the playhead and selects it. */
export function addTextClip(editor: EditorApi) {
  const { playback, update, setSelection } = editor;
  const start = playback.time;
  const clip: TextClip = {
    id: uid(),
    text: 'Your text',
    start,
    end: start + 3,
    x: 0.5,
    y: 0.5,
    size: 72,
    color: '#ffffff',
    font: 'Segoe UI',
    bold: true,
    box: false,
    boxColor: '#000000',
    opacity: 1,
    animation: 'none',
    animationDuration: 0.5,
    keyframes: [],
  };
  update((p) => ({ ...p, texts: [...p.texts, clip] }));
  setSelection({ kind: 'text', id: clip.id });
}

/** Wraps a caption into at most three lines so it fits the frame. */
function wrapCaption(value: string, max = 42) {
  const words = value.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= max) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3).join('\n');
}

/**
 * Transcribes the timeline's speech with local whisper.cpp and adds one text
 * layer per phrase. Runs entirely on this machine.
 */
export async function addAutoCaptions(editor: EditorApi) {
  const { project, update } = editor;
  if (!project.clips.length) throw new Error('Add a clip before captioning.');
  const layout = layoutVideo(project.clips);
  const clips = project.clips.map((clip, index) => ({
    mediaId: clip.mediaId,
    trimStart: clip.trimStart,
    trimEnd: clip.trimEnd,
    speed: clip.speed,
    start: layout.items[index]?.start ?? 0,
  }));
  const response = await fetch('/api/captions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Transcription failed');
  const segments = Array.isArray(data.segments) ? data.segments : [];
  if (!segments.length) throw new Error('No speech was found in the clip audio.');

  const size = Math.round(Math.max(26, Math.min(84, project.height * 0.05)));
  const created: TextClip[] = segments
    .map((segment: { start: number; end: number; text: string }) => ({
      id: uid(),
      text: wrapCaption(String(segment.text || '')),
      start: Math.max(0, Number(segment.start) || 0),
      end: Math.max((Number(segment.start) || 0) + 0.4, Number(segment.end) || 0),
      x: 0.5,
      y: 0.86,
      size,
      color: '#ffffff',
      font: 'Segoe UI',
      bold: true,
      box: true,
      boxColor: '#000000',
      opacity: 1,
      animation: 'fadeIn',
      animationDuration: 0.15,
      keyframes: [],
    }))
    .filter((text: TextClip) => text.text);

  update((p) => ({ ...p, texts: [...p.texts, ...created] }));
  return created.length;
}

/** Splits the selected (or playhead-active) video clip. */
export function splitAtPlayhead(editor: EditorApi) {
  const { project, playback, selection, update } = editor;
  const time = playback.time;
  let clipId = selection?.kind === 'clip' ? selection.id : null;
  if (!clipId) {
    const layout = layoutVideo(project.clips);
    const index = layout.items.findIndex((item) => time > item.start + 0.06 && time < item.end - 0.06);
    if (index >= 0) clipId = project.clips[index].id;
  }
  if (!clipId) return;
  const id = clipId;
  update((p) => splitVideoClip(p, id, time));
}

export function deleteSelection(editor: EditorApi) {
  const { selection, update, setSelection } = editor;
  if (!selection) return;
  const sel = selection;
  update((p) => ({
    ...p,
    clips: sel.kind === 'clip' ? p.clips.filter((c) => c.id !== sel.id) : p.clips,
    texts: sel.kind === 'text' ? p.texts.filter((t) => t.id !== sel.id) : p.texts,
    audio: sel.kind === 'audio' ? p.audio.filter((a) => a.id !== sel.id) : p.audio,
  }));
  setSelection(null);
}
