import { useEffect } from 'react';

const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Playback',
    rows: [
      ['Space', 'Play / pause'],
      ['Home', 'Go to the start'],
      ['End', 'Go to the end'],
    ],
  },
  {
    title: 'Editing',
    rows: [
      ['S', 'Split the clip at the playhead'],
      ['T', 'Add a text layer at the playhead'],
      ['Del / Backspace', 'Delete the selected clip, text or audio'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Shift + Z', 'Redo'],
    ],
  },
  {
    title: 'Files',
    rows: [
      ['Ctrl + N', 'New project'],
      ['Ctrl + O', 'Import media'],
      ['Ctrl + E', 'Export video'],
      ['Ctrl + ,', 'Preferences'],
    ],
  },
  {
    title: 'Window',
    rows: [
      ['F1', 'This list'],
      ['Esc', 'Close a menu or dialog'],
    ],
  },
];

export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'F1') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="modal-head">
          <h2>Keyboard shortcuts</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body shortcut-groups">
          {GROUPS.map((group) => (
            <div className="shortcut-group" key={group.title}>
              <h3>{group.title}</h3>
              {group.rows.map(([keys, label]) => (
                <div className="shortcut-row" key={keys}>
                  <span className="shortcut-keys">
                    {keys.split(' + ').map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="modal-foot">
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
