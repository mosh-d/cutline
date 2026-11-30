import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../lib/editor';
import { addTextClip, deleteSelection, splitAtPlayhead } from '../lib/actions';
import { clamp, projectDuration } from '../lib/model';

interface Props {
  onNewProject: () => void;
  onExport: () => void;
  onShortcuts: () => void;
  onPreferences: () => void;
}

type MenuItem = { label: string; keys?: string; run: () => void; disabled?: boolean };
type Menu = { label: string; items: (MenuItem | 'sep')[] };

export default function MenuBar({ onNewProject, onExport, onShortcuts, onPreferences }: Props) {
  const editor = useEditor();
  const { project, selection, playback, undo, redo, canUndo, canRedo, zoom, setZoom } = editor;
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const zoomBy = (delta: number) => {
    setZoom(clamp(Math.round((zoom + delta) / 10) * 10, 20, 240));
  };

  const fitZoom = () => {
    const scroller = document.querySelector('.tl-scroll');
    const available = Math.max(320, (scroller?.clientWidth ?? 900) - 260);
    const total = Math.max(1, projectDuration(project));
    setZoom(clamp(Math.floor(available / total / 10) * 10, 20, 240));
  };

  const menus: Menu[] = [
    {
      label: 'File',
      items: [
        { label: 'New project', keys: 'Ctrl+N', run: onNewProject },
        { label: 'Import media…', keys: 'Ctrl+O', run: () => window.dispatchEvent(new CustomEvent('cutline:import')) },
        'sep',
        { label: 'Export video…', keys: 'Ctrl+E', run: onExport, disabled: !project.clips.length },
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', keys: 'Ctrl+Z', run: undo, disabled: !canUndo },
        { label: 'Redo', keys: 'Ctrl+Shift+Z', run: redo, disabled: !canRedo },
        'sep',
        { label: 'Split at playhead', keys: 'S', run: () => splitAtPlayhead(editor) },
        { label: 'Delete selection', keys: 'Del', run: () => deleteSelection(editor), disabled: !selection },
        { label: 'Add text', keys: 'T', run: () => addTextClip(editor) },
        'sep',
        { label: 'Preferences…', keys: 'Ctrl+,', run: onPreferences },
      ],
    },
    {
      label: 'View',
      items: [
        { label: 'Zoom in', keys: '+', run: () => zoomBy(10) },
        { label: 'Zoom out', keys: '−', run: () => zoomBy(-10) },
        { label: 'Fit timeline to window', run: fitZoom },
      ],
    },
    {
      label: 'Playback',
      items: [
        {
          label: playback.playing ? 'Pause' : 'Play',
          keys: 'Space',
          run: () => window.dispatchEvent(new CustomEvent('cutline:toggle-play')),
        },
        'sep',
        { label: 'Go to start', keys: 'Home', run: () => playback.seek(0) },
        { label: 'Go to end', keys: 'End', run: () => playback.seek(projectDuration(project)) },
      ],
    },
    {
      label: 'Help',
      items: [{ label: 'Keyboard shortcuts', keys: 'F1', run: onShortcuts }],
    },
  ];

  return (
    <div className="menubar" ref={barRef} role="menubar" aria-label="Main menu">
      {menus.map((menu) => (
        <div className="menu" key={menu.label}>
          <button
            type="button"
            className={`menu-button ${open === menu.label ? 'open' : ''}`}
            aria-haspopup="menu"
            aria-expanded={open === menu.label}
            onClick={() => setOpen(open === menu.label ? null : menu.label)}
            onPointerEnter={() => {
              if (open) setOpen(menu.label);
            }}
          >
            {menu.label}
          </button>

          {open === menu.label && (
            <div className="menu-popup" role="menu">
              {menu.items.map((item, index) =>
                item === 'sep' ? (
                  <div className="menu-sep" role="separator" key={`sep-${index}`} />
                ) : (
                  <button
                    type="button"
                    className="menu-item"
                    role="menuitem"
                    key={item.label}
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(null);
                      item.run();
                    }}
                  >
                    <span>{item.label}</span>
                    {item.keys && <span className="menu-keys">{item.keys}</span>}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
