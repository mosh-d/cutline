import { useEditor } from '../lib/editor';
import { clamp, CLIP_ANIMATION_CATALOG, formatTime, layoutVideo, TEXT_ANIMATION_CATALOG } from '../lib/model';
import KeyframeEditor from './KeyframeEditor';
import { deleteSelection } from '../lib/actions';
import PRESETS from '../../shared/presets.json';
import TRANSITIONS from '../../shared/transitions.json';
import FONTS from '../../shared/fonts.json';
import { RESOLUTIONS } from '../lib/resolutions';
import type { AudioClip, TextClip, VideoClip } from '../types';

const round = (value: number) => Math.round(value * 100) / 100;

export default function Inspector() {
  const editor = useEditor();
  const { project, mediaMap, selection, update, setSelection, playback } = editor;

  const clip = selection?.kind === 'clip' ? project.clips.find((c) => c.id === selection.id) : undefined;
  const text = selection?.kind === 'text' ? project.texts.find((t) => t.id === selection.id) : undefined;
  const audio = selection?.kind === 'audio' ? project.audio.find((a) => a.id === selection.id) : undefined;

  const patchClip = (patch: Partial<VideoClip>, history = true) => {
    if (!clip) return;
    update(
      (p) => ({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) }),
      history
    );
  };

  const patchText = (patch: Partial<TextClip>, history = true) => {
    if (!text) return;
    update(
      (p) => ({ ...p, texts: p.texts.map((t) => (t.id === text.id ? { ...t, ...patch } : t)) }),
      history
    );
  };

  const clipIndex = clip ? project.clips.findIndex((c) => c.id === clip.id) : -1;
  const clipStart = clipIndex >= 0 ? layoutVideo(project.clips).items[clipIndex]?.start ?? 0 : 0;

  const patchAudio = (patch: Partial<AudioClip>, history = true) => {
    if (!audio) return;
    update(
      (p) => ({ ...p, audio: p.audio.map((a) => (a.id === audio.id ? { ...a, ...patch } : a)) }),
      history
    );
  };

  return (
    <aside className="panel right inspector">
      <div className="panel-head">
        <span>Inspector</span>
        {selection && (
          <button className="mini danger" onClick={() => deleteSelection(editor)}>
            Remove
          </button>
        )}
      </div>

      {clip && (
        <>
          <div className="section">
            <h3>Clip</h3>
            <div className="clip-summary">
              <strong>{mediaMap.get(clip.mediaId)?.name || 'Clip'}</strong>
              <span className="muted small">
                {formatTime(clip.trimStart)} → {formatTime(clip.trimEnd)} · {(clip.trimEnd - clip.trimStart).toFixed(1)}s source
              </span>
            </div>
            <div className="two-col">
              <label className="field">
                <span>In point</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  max={clip.trimEnd - 0.2}
                  value={round(clip.trimStart)}
                  onChange={(event) =>
                    patchClip({ trimStart: clamp(Number(event.target.value) || 0, 0, clip.trimEnd - 0.2) })
                  }
                />
              </label>
              <label className="field">
                <span>Out point</span>
                <input
                  type="number"
                  step={0.1}
                  min={clip.trimStart + 0.2}
                  value={round(clip.trimEnd)}
                  onChange={(event) =>
                    patchClip({ trimEnd: Math.max(clip.trimStart + 0.2, Number(event.target.value) || 0) })
                  }
                />
              </label>
            </div>
            <label className="field">
              <span>Speed</span>
              <select value={clip.speed} onChange={(event) => patchClip({ speed: Number(event.target.value) })}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => (
                  <option key={speed} value={speed}>
                    {speed}×
                  </option>
                ))}
              </select>
            </label>
            <div className="slider-row">
              <span>Volume</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={clip.muted ? 0 : clip.volume}
                onChange={(event) => patchClip({ volume: Number(event.target.value), muted: false }, false)}
              />
              <span className="val">{Math.round((clip.muted ? 0 : clip.volume) * 100)}%</span>
            </div>
            <label className="check">
              <input type="checkbox" checked={clip.muted} onChange={(event) => patchClip({ muted: event.target.checked })} />
              <span>Mute this clip</span>
            </label>
          </div>

          <div className="section">
            <h3>Filter</h3>
            <div className="filter-grid">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`filter-tile ${clip.filter === preset.id ? 'active' : ''}`}
                  onClick={() => patchClip({ filter: preset.id })}
                >
                  <span className="swatch" style={{ filter: preset.id === 'none' ? undefined : preset.css }} />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
            <div className="slider-row">
              <span>Strength</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={clip.filterIntensity}
                disabled={clip.filter === 'none'}
                onChange={(event) => patchClip({ filterIntensity: Number(event.target.value) }, false)}
              />
              <span className="val">{Math.round(clip.filterIntensity * 100)}%</span>
            </div>
          </div>

          <div className="section">
            <h3>Animation</h3>
            <div className="two-col">
              <label className="field">
                <span>Style</span>
                <select
                  value={clip.animation || 'none'}
                  onChange={(event) => patchClip({ animation: event.target.value })}
                >
                  {CLIP_ANIMATION_CATALOG.map((animation) => (
                    <option key={animation.id} value={animation.id}>
                      {animation.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Length</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={10}
                  value={round(clip.animationDuration ?? 0.6)}
                  disabled={(clip.animation || 'none') === 'none'}
                  onChange={(event) =>
                    patchClip({ animationDuration: clamp(Number(event.target.value) || 0.6, 0.1, 10) })
                  }
                />
              </label>
            </div>
            <p className="muted small">
              Fades, zooms, Ken Burns and shake. Keyframes below are added on top, so both can run together.
            </p>
          </div>

          <div className="section">
            <h3>Keyframes</h3>
            <KeyframeEditor
              keyframes={clip.keyframes || []}
              localTime={Math.max(0, playback.time - clipStart)}
              channels={['scale', 'x', 'y']}
              onChange={(keyframes) => patchClip({ keyframes })}
              hint="Zoom and pan over the clip. The last keyframe holds to the end."
            />
          </div>

          <div className="section">
            <h3>Transition to next clip</h3>
            <label className="field">
              <span>Style</span>
              <select
                value={clip.transition.kind}
                onChange={(event) =>
                  patchClip({
                    transition: {
                      kind: event.target.value,
                      duration: clip.transition.duration || 0.5,
                    },
                  })
                }
              >
                {TRANSITIONS.map((transition) => (
                  <option key={transition.id} value={transition.id}>
                    {transition.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="slider-row">
              <span>Duration</span>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.1}
                value={clip.transition.duration || 0.5}
                disabled={clip.transition.kind === 'none'}
                onChange={(event) =>
                  patchClip({ transition: { kind: clip.transition.kind, duration: Number(event.target.value) } }, false)
                }
              />
              <span className="val">{(clip.transition.duration || 0.5).toFixed(1)}s</span>
            </div>
          </div>
        </>
      )}

      {text && (
        <>
          <div className="section">
            <h3>Text</h3>
            <label className="field">
              <span>Content</span>
              <textarea
                rows={3}
                value={text.text}
                onChange={(event) => patchText({ text: event.target.value }, false)}
                placeholder="Type your text…"
              />
            </label>
            <div className="two-col">
              <label className="field">
                <span>Font</span>
                <select value={text.font} onChange={(event) => patchText({ font: event.target.value })}>
                  {FONTS.map((font) => (
                    <option key={font.family} value={font.family}>
                      {font.family}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Color</span>
                <input
                  type="color"
                  value={text.color}
                  onChange={(event) => patchText({ color: event.target.value })}
                />
              </label>
            </div>
            <div className="slider-row">
              <span>Size</span>
              <input
                type="range"
                min={16}
                max={240}
                step={1}
                value={text.size}
                onChange={(event) => patchText({ size: Number(event.target.value) }, false)}
              />
              <span className="val">{text.size}px</span>
            </div>
            <div className="slider-row">
              <span>Opacity</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={text.opacity}
                onChange={(event) => patchText({ opacity: Number(event.target.value) }, false)}
              />
              <span className="val">{Math.round(text.opacity * 100)}%</span>
            </div>
            <label className="check">
              <input type="checkbox" checked={text.bold} onChange={(event) => patchText({ bold: event.target.checked })} />
              <span>Bold</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={text.box} onChange={(event) => patchText({ box: event.target.checked })} />
              <span>Background box</span>
            </label>
            {text.box && (
              <label className="field">
                <span>Box color</span>
                <input
                  type="color"
                  value={text.boxColor}
                  onChange={(event) => patchText({ boxColor: event.target.value })}
                />
              </label>
            )}
            <div className="two-col">
              <label className="field">
                <span>Animation</span>
                <select
                  value={text.animation || 'none'}
                  onChange={(event) => patchText({ animation: event.target.value })}
                >
                  {TEXT_ANIMATION_CATALOG.map((animation) => (
                    <option key={animation.id} value={animation.id}>
                      {animation.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Animation length</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={3}
                  value={round(text.animationDuration ?? 0.5)}
                  disabled={(text.animation || 'none') === 'none'}
                  onChange={(event) =>
                    patchText({ animationDuration: clamp(Number(event.target.value) || 0.5, 0.1, 3) })
                  }
                />
              </label>
            </div>
            {(text.animation || 'none') === 'typewriter' && (
              <p className="muted small">Typewriter reveals from the left edge of the X position.</p>
            )}
            <div className="two-col">
              <label className="field">
                <span>Start</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={round(text.start)}
                  onChange={(event) =>
                    patchText({ start: Math.max(0, Number(event.target.value) || 0), end: text.end })
                  }
                />
              </label>
              <label className="field">
                <span>End</span>
                <input
                  type="number"
                  step={0.1}
                  min={text.start + 0.2}
                  value={round(text.end)}
                  onChange={(event) => patchText({ end: Math.max(text.start + 0.2, Number(event.target.value) || 0) })}
                />
              </label>
            </div>
            <p className="hint">Drag the text on the preview to position it.</p>
          </div>

          <div className="section">
            <h3>Keyframes</h3>
            <KeyframeEditor
              keyframes={text.keyframes || []}
              localTime={Math.max(0, playback.time - text.start)}
              channels={['x', 'y', 'opacity']}
              onChange={(keyframes) => patchText({ keyframes })}
              hint="Move and fade the layer over its own duration."
            />
          </div>
        </>
      )}

      {audio && (
        <>
          <div className="section">
            <h3>Audio</h3>
            <div className="clip-summary">
              <strong>{mediaMap.get(audio.mediaId)?.name || 'Audio'}</strong>
              <span className="muted small">
                {formatTime(audio.trimStart)} → {formatTime(audio.trimEnd)}
              </span>
            </div>
            <label className="field">
              <span>Starts at</span>
              <input
                type="number"
                step={0.1}
                min={0}
                value={round(audio.start)}
                onChange={(event) => patchAudio({ start: Math.max(0, Number(event.target.value) || 0) })}
              />
            </label>
            <div className="two-col">
              <label className="field">
                <span>In point</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  max={audio.trimEnd - 0.2}
                  value={round(audio.trimStart)}
                  onChange={(event) =>
                    patchAudio({ trimStart: clamp(Number(event.target.value) || 0, 0, audio.trimEnd - 0.2) })
                  }
                />
              </label>
              <label className="field">
                <span>Out point</span>
                <input
                  type="number"
                  step={0.1}
                  min={audio.trimStart + 0.2}
                  value={round(audio.trimEnd)}
                  onChange={(event) =>
                    patchAudio({ trimEnd: Math.max(audio.trimStart + 0.2, Number(event.target.value) || 0) })
                  }
                />
              </label>
            </div>
            <div className="slider-row">
              <span>Volume</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={audio.volume}
                onChange={(event) => patchAudio({ volume: Number(event.target.value) }, false)}
              />
              <span className="val">{Math.round(audio.volume * 100)}%</span>
            </div>
            <div className="slider-row">
              <span>Fade in</span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.1}
                value={audio.fadeIn}
                onChange={(event) => patchAudio({ fadeIn: Number(event.target.value) }, false)}
              />
              <span className="val">{audio.fadeIn.toFixed(1)}s</span>
            </div>
            <div className="slider-row">
              <span>Fade out</span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.1}
                value={audio.fadeOut}
                onChange={(event) => patchAudio({ fadeOut: Number(event.target.value) }, false)}
              />
              <span className="val">{audio.fadeOut.toFixed(1)}s</span>
            </div>
          </div>
        </>
      )}

      {!selection && (
        <>
          <div className="section">
            <h3>Project</h3>
            <label className="field">
              <span>Name</span>
              <input
                value={project.name}
                onChange={(event) => update((p) => ({ ...p, name: event.target.value }), false)}
              />
            </label>
            <label className="field">
              <span>Canvas size</span>
              <select
                value={`${project.width}x${project.height}`}
                onChange={(event) => {
                  const [width, height] = event.target.value.split('x').map(Number);
                  update((p) => ({ ...p, width, height }));
                }}
              >
                {RESOLUTIONS.map((resolution) => (
                  <option key={resolution.label} value={`${resolution.width}x${resolution.height}`}>
                    {resolution.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Frame rate</span>
              <select value={project.fps} onChange={(event) => update((p) => ({ ...p, fps: Number(event.target.value) }))}>
                {[24, 30, 60].map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="section">
            <h3>Shortcuts</h3>
            <ul className="shortcut-list">
              <li><kbd>Space</kbd> play / pause</li>
              <li><kbd>S</kbd> split at playhead</li>
              <li><kbd>Del</kbd> delete selection</li>
              <li><kbd>Ctrl</kbd> + <kbd>Z</kbd> undo</li>
            </ul>
          </div>
        </>
      )}
    </aside>
  );
}
