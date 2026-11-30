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
