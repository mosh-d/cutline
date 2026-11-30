import { useEditor } from '../lib/editor';
import { DEFAULT_PREFERENCES } from '../lib/preferences';
import { RESOLUTIONS } from '../lib/resolutions';

const PREVIEW_CAPS = [
  { value: 1280, label: 'Sharp — 1280 px' },
  { value: 960, label: 'Balanced — 960 px' },
  { value: 720, label: 'Fast — 720 px' },
];

export default function PreferencesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { preferences, setPreferences } = useEditor();

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Preferences">
        <div className="modal-head">
          <h2>Preferences</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="section tight">
            <h3>New projects</h3>
            <label className="field">
              <span>Canvas size</span>
              <select
                value={`${preferences.defaultWidth}x${preferences.defaultHeight}`}
                onChange={(event) => {
                  const [width, height] = event.target.value.split('x').map(Number);
                  setPreferences({ defaultWidth: width, defaultHeight: height });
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
              <select
                value={preferences.defaultFps}
                onChange={(event) => setPreferences({ defaultFps: Number(event.target.value) })}
              >
                {[24, 30, 60].map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="section tight">
            <h3>Preview</h3>
            <label className="field">
              <span>Preview quality</span>
              <select
                value={preferences.previewCap}
                onChange={(event) => setPreferences({ previewCap: Number(event.target.value) })}
              >
                {PREVIEW_CAPS.map((cap) => (
                  <option key={cap.value} value={cap.value}>
                    {cap.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              Only the editing preview is capped. Exports always render at the project resolution.
            </p>
          </div>

          <p className="hint">Preferences are saved in this browser and apply to this machine.</p>
        </div>

        <div className="modal-foot">
          <button className="ghost" onClick={() => setPreferences(DEFAULT_PREFERENCES)}>
            Reset
          </button>
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
