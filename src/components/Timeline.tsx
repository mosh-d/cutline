import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import { addAutoCaptions } from '../lib/actions';
import { clamp, formatClock, layoutVideo, projectDuration } from '../lib/model';
import type { AudioClip, TextClip, VideoClip } from '../types';
import TRANSITIONS from '../../shared/transitions.json';

interface Props {
  onSplit: () => void;
  onDelete: () => void;
  onAddText: () => void;
}

export default function Timeline({ onSplit, onDelete, onAddText }: Props) {
  const editor = useEditor();
  const { project, mediaMap, playback, selection, setSelection, update, pushHistory, zoom, setZoom } = editor;
  const innerRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionNote, setCaptionNote] = useState('');
  const pps = zoom;

  const runCaptions = async () => {
    setCaptionBusy(true);
    setCaptionNote('');
    try {
      const count = await addAutoCaptions(editor);
      setCaptionNote(`${count} caption${count === 1 ? '' : 's'} added`);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setCaptionBusy(false);
    }
  };

  const layout = layoutVideo(project.clips);
  const total = Math.max(projectDuration(project), 10);
  const width = Math.max(total * pps + 240, 900);

  useEffect(() => {
    const unsub = playback.subscribe(() => {
      if (playheadRef.current) playheadRef.current.style.transform = `translateX(${playback.time * pps}px)`;
    });
    return () => {
      unsub();
    };
  }, [playback, pps]);

  const seekAt = (clientX: number) => {
    const rect = innerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const time = clamp((clientX - rect.left) / pps, 0, projectDuration(project));
    playback.seek(time);
    playback.setPlaying(false);
  };

  const beginPointer = (
    event: React.PointerEvent,
    onMove: (event: PointerEvent) => void,
    onEnd?: () => void
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const move = (ev: PointerEvent) => onMove(ev);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onEnd?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const startScrub = (event: React.PointerEvent) => {
    if ((event.target as HTMLElement).closest('.clip')) return;
    seekAt(event.clientX);
    beginPointer(event, (ev) => seekAt(ev.clientX));
  };

  const trimVideo = (event: React.PointerEvent, clip: VideoClip, side: 'left' | 'right') => {
    const media = mediaMap.get(clip.mediaId);
    const sourceLimit = media?.kind === 'image' ? 600 : media?.duration ?? 600;
    const speed = clip.speed || 1;
    const original = { trimStart: clip.trimStart, trimEnd: clip.trimEnd };
    const startX = event.clientX;
    pushHistory();
    beginPointer(event, (ev) => {
      const dx = ev.clientX - startX;
      update(
        (p) => ({
          ...p,
          clips: p.clips.map((c) => {
            if (c.id !== clip.id) return c;
            if (side === 'left') {
              return { ...c, trimStart: clamp(original.trimStart + (dx / pps) * speed, 0, c.trimEnd - 0.2) };
            }
            return { ...c, trimEnd: clamp(original.trimEnd + (dx / pps) * speed, c.trimStart + 0.2, sourceLimit) };
          }),
        }),
        false
      );
    });
  };

  const dragVideoBody = (event: React.PointerEvent, clip: VideoClip) => {
    if ((event.target as HTMLElement).dataset.handle) return;
    setSelection({ kind: 'clip', id: clip.id });
    pushHistory();
    const rect = innerRef.current?.getBoundingClientRect();
    if (!rect) return;
    beginPointer(event, (ev) => {
      const time = (ev.clientX - rect.left) / pps;
      update(
        (p) => {
          const lay = layoutVideo(p.clips);
          const from = p.clips.findIndex((c) => c.id === clip.id);
          if (from < 0) return p;
          let target = 0;
          p.clips.forEach((c, index) => {
            if (c.id === clip.id) return;
            const item = lay.items[index];
            if (item.start + item.duration / 2 < time) target += 1;
          });
          if (target === from) return p;
          const clips = [...p.clips];
          const [moved] = clips.splice(from, 1);
          clips.splice(clamp(target, 0, clips.length), 0, moved);
          return { ...p, clips };
        },
        false
      );
    });
  };

  const trimText = (event: React.PointerEvent, text: TextClip, side: 'left' | 'right') => {
    const original = { start: text.start, end: text.end };
    const startX = event.clientX;
    pushHistory();
    beginPointer(event, (ev) => {
      const dx = ev.clientX - startX;
      update(
        (p) => ({
          ...p,
          texts: p.texts.map((t) => {
            if (t.id !== text.id) return t;
            if (side === 'left') return { ...t, start: clamp(original.start + dx / pps, 0, t.end - 0.2) };
            return { ...t, end: Math.max(t.start + 0.2, original.end + dx / pps) };
          }),
        }),
        false
      );
    });
  };

  const dragTextBody = (event: React.PointerEvent, text: TextClip) => {
    if ((event.target as HTMLElement).dataset.handle) return;
    setSelection({ kind: 'text', id: text.id });
    pushHistory();
    const original = { start: text.start, end: text.end };
    const startX = event.clientX;
    beginPointer(event, (ev) => {
      const shift = (ev.clientX - startX) / pps;
      update(
        (p) => ({
          ...p,
          texts: p.texts.map((t) =>
            t.id === text.id
              ? { ...t, start: Math.max(0, original.start + shift), end: Math.max(0.2, original.end + shift) }
              : t
          ),
        }),
        false
      );
    });
  };

  const trimAudio = (event: React.PointerEvent, clip: AudioClip, side: 'left' | 'right') => {
    const media = mediaMap.get(clip.mediaId);
    const limit = media?.duration ?? 600;
    const original = { trimStart: clip.trimStart, trimEnd: clip.trimEnd };
    const startX = event.clientX;
    pushHistory();
    beginPointer(event, (ev) => {
      const dx = ev.clientX - startX;
      update(
        (p) => ({
          ...p,
          audio: p.audio.map((a) => {
            if (a.id !== clip.id) return a;
            if (side === 'left') return { ...a, trimStart: clamp(original.trimStart + dx / pps, 0, a.trimEnd - 0.2) };
            return { ...a, trimEnd: clamp(original.trimEnd + dx / pps, a.trimStart + 0.2, limit) };
          }),
        }),
        false
      );
    });
  };

  const dragAudioBody = (event: React.PointerEvent, clip: AudioClip) => {
    if ((event.target as HTMLElement).dataset.handle) return;
    setSelection({ kind: 'audio', id: clip.id });
    pushHistory();
    const original = clip.start;
    const startX = event.clientX;
    beginPointer(event, (ev) => {
      update(
        (p) => ({
          ...p,
          audio: p.audio.map((a) =>
            a.id === clip.id ? { ...a, start: Math.max(0, original + (ev.clientX - startX) / pps) } : a
          ),
        }),
        false
      );
    });
  };

  const step = pps >= 120 ? 1 : pps >= 60 ? 2 : pps >= 30 ? 5 : 10;
  const ticks: number[] = [];
  for (let second = 0; second <= total + step; second += step) ticks.push(second);

  return (
    <section className="timeline">
      <div className="tl-toolbar">
        <button className="mini" onClick={onSplit} title="Split at playhead (S)">
          Split
        </button>
        <button className="mini" onClick={onAddText} title="Add a text overlay">
          + Text
        </button>
        <button
          className="mini"
          onClick={runCaptions}
          disabled={captionBusy || !project.clips.length}
          title="Transcribe the clip audio into text layers with local Whisper (offline)"
        >
          {captionBusy ? 'Transcribing…' : 'Captions'}
        </button>
        <button className="mini danger" onClick={onDelete} disabled={!selection} title="Delete selection (Del)">
          Delete
        </button>
        <span className="hint">Space play · S split · Del remove</span>
        {captionNote && <span className="hint">{captionNote}</span>}
        <div className="spacer" />
        <span className="muted small">{formatClock(projectDuration(project))}</span>
        <label className="zoom">
          <span className="muted small">Zoom</span>
          <input
            type="range"
            min={20}
            max={240}
            step={10}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
      </div>

      <div className="tl-scroll">
        <div className="tl-inner" ref={innerRef} style={{ width }} onPointerDown={startScrub}>
          <div className="tl-ruler">
            {ticks.map((second) => (
              <div key={second} className="tick" style={{ left: second * pps }}>
                {second % (step * 2) === 0 && <span>{formatClock(second)}</span>}
              </div>
            ))}
          </div>

          <div className="tl-track video-track">
            {project.clips.map((clip, index) => {
              const item = layout.items[index];
              const media = mediaMap.get(clip.mediaId);
              const selected = selection?.kind === 'clip' && selection.id === clip.id;
              return (
                <div
                  key={clip.id}
                  className={`clip video ${selected ? 'selected' : ''}`}
                  style={{ left: item.start * pps, width: Math.max(10, item.duration * pps) }}
                  onPointerDown={(event) => dragVideoBody(event, clip)}
                  title={media?.name || 'Clip'}
                >
                  <div
                    className="clip-thumb"
                    style={media?.thumb ? { backgroundImage: `url(/${media.thumb})` } : undefined}
                  />
                  <span className="clip-label">{media?.name || 'Clip'}</span>
                  <div className="handle left" data-handle="1" onPointerDown={(event) => trimVideo(event, clip, 'left')} />
                  <div className="handle right" data-handle="1" onPointerDown={(event) => trimVideo(event, clip, 'right')} />
                  {clip.transition.kind !== 'none' && (
                    <span
                      className="transition-badge"
                      title={TRANSITIONS.find((t) => t.id === clip.transition.kind)?.label || 'Transition'}
                    >
                      ⇄
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="tl-track text-track">
            {project.texts.map((text) => {
              const selected = selection?.kind === 'text' && selection.id === text.id;
              return (
                <div
                  key={text.id}
                  className={`clip text ${selected ? 'selected' : ''}`}
                  style={{ left: text.start * pps, width: Math.max(18, (text.end - text.start) * pps) }}
                  onPointerDown={(event) => dragTextBody(event, text)}
                >
                  <span className="clip-label">{text.text.split('\n')[0] || 'Text'}</span>
                  <div className="handle left" data-handle="1" onPointerDown={(event) => trimText(event, text, 'left')} />
                  <div className="handle right" data-handle="1" onPointerDown={(event) => trimText(event, text, 'right')} />
                </div>
              );
            })}
          </div>

          <div className="tl-track audio-track">
            {project.audio.map((clip) => {
              const media = mediaMap.get(clip.mediaId);
              const selected = selection?.kind === 'audio' && selection.id === clip.id;
              return (
                <div
                  key={clip.id}
                  className={`clip audio ${selected ? 'selected' : ''}`}
                  style={{ left: clip.start * pps, width: Math.max(14, (clip.trimEnd - clip.trimStart) * pps) }}
                  onPointerDown={(event) => dragAudioBody(event, clip)}
                >
                  <span className="clip-label">♪ {media?.name || 'Audio'}</span>
                  <div className="handle left" data-handle="1" onPointerDown={(event) => trimAudio(event, clip, 'left')} />
                  <div className="handle right" data-handle="1" onPointerDown={(event) => trimAudio(event, clip, 'right')} />
                </div>
              );
            })}
          </div>

          <div className="tl-playhead" ref={playheadRef} />
        </div>
      </div>
    </section>
  );
}
