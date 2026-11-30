import { keyframeState, uid } from '../lib/model';
import type { Keyframe } from '../types';

const CHANNELS = {
  x: { label: 'X %', factor: 100 },
  y: { label: 'Y %', factor: 100 },
  scale: { label: 'Zoom %', factor: 100 },
  opacity: { label: 'Opacity %', factor: 100 },
} as const;

export type KeyframeChannel = keyof typeof CHANNELS;

const defaultValue = (channel: KeyframeChannel) => (channel === 'x' || channel === 'y' ? 0 : 1);

function readChannel(keyframe: Keyframe, channel: KeyframeChannel) {
  const value = keyframe[channel];
  return Number.isFinite(value) ? value : defaultValue(channel);
}

function writeChannel(keyframe: Keyframe, channel: KeyframeChannel, value: number): Keyframe {
  if (channel === 'x') return { ...keyframe, x: value };
  if (channel === 'y') return { ...keyframe, y: value };
  if (channel === 'scale') return { ...keyframe, scale: value };
  return { ...keyframe, opacity: value };
}

interface Props {
  keyframes: Keyframe[];
  /** Seconds from the start of this clip or layer, where a new keyframe is added. */
  localTime: number;
  channels: KeyframeChannel[];
  onChange: (keyframes: Keyframe[]) => void;
  hint?: string;
}

export default function KeyframeEditor({ keyframes, localTime, channels, onChange, hint }: Props) {
  const list = [...keyframes].sort((a, b) => a.time - b.time);

  const addAtPlayhead = () => {
    const state = keyframeState(list, localTime);
    const next = [
      ...list,
      {
        id: uid(),
        time: Math.max(0, Math.round(localTime * 100) / 100),
        x: state.x,
        y: state.y,
        scale: state.scale,
        opacity: state.opacity,
      },
    ].sort((a, b) => a.time - b.time);
    onChange(next);
  };

  const patch = (id: string, channel: KeyframeChannel | 'time', value: number) => {
    const next = list.map((keyframe) => {
      if (keyframe.id !== id) return keyframe;
      if (channel === 'time') return { ...keyframe, time: Math.max(0, value) };
      return writeChannel(keyframe, channel, value);
    });
    onChange(next.sort((a, b) => a.time - b.time));
  };

  return (
    <div className="kf">
      <button className="mini" onClick={addAtPlayhead} title="Capture the current values as a keyframe">
        + Add at playhead
      </button>
      {hint && <p className="hint">{hint}</p>}

      {list.length > 0 && (
        <div className="kf-list">
          <div className="kf-row kf-header" style={{ gridTemplateColumns: `54px repeat(${channels.length}, minmax(0, 1fr)) 24px` }}>
            <span>Time</span>
            {channels.map((channel) => (
              <span key={channel}>{CHANNELS[channel].label}</span>
            ))}
            <span />
          </div>
          {list.map((keyframe) => (
            <div
              className="kf-row"
              key={keyframe.id}
              style={{ gridTemplateColumns: `54px repeat(${channels.length}, minmax(0, 1fr)) 24px` }}
            >
              <input
                type="number"
                min={0}
                step={0.1}
                value={Math.round(keyframe.time * 100) / 100}
                onChange={(event) => patch(keyframe.id, 'time', Number(event.target.value) || 0)}
                aria-label="Keyframe time in seconds"
              />
              {channels.map((channel) => (
                <input
                  key={channel}
                  type="number"
                  step={1}
                  value={Math.round(readChannel(keyframe, channel) * CHANNELS[channel].factor)}
                  onChange={(event) =>
                    patch(keyframe.id, channel, (Number(event.target.value) || 0) / CHANNELS[channel].factor)
                  }
                  aria-label={`Keyframe ${CHANNELS[channel].label}`}
                />
              ))}
              <button
                className="mini danger kf-del"
                onClick={() => onChange(list.filter((item) => item.id !== keyframe.id))}
                title="Delete this keyframe"
                aria-label="Delete keyframe"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
