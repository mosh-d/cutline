import { useEffect, useRef, useState } from 'react';
import MediaPanel from './components/MediaPanel';
import Preview from './components/Preview';
import Inspector from './components/Inspector';
import Timeline from './components/Timeline';
import ExportDialog from './components/ExportDialog';
import MenuBar from './components/MenuBar';
import PreferencesDialog from './components/PreferencesDialog';
import ShortcutsDialog from './components/ShortcutsDialog';
import { useEditor } from './lib/editor';
import { addTextClip, deleteSelection, splitAtPlayhead } from './lib/actions';
import { projectDuration, uid } from './lib/model';
import { useInstallPrompt } from './lib/pwa';
import type { MediaItem, VideoClip } from './types';

export default function App() {
  const editor = useEditor();
  const { project, media, update, undo, redo, canUndo, canRedo, saving, savedAt } = editor;
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const { canInstall, install } = useInstallPrompt();
  const editorRef = useRef(editor);
  editorRef.current = editor;

  function startNewProject() {
    const api = editorRef.current;
    if (
      api.project.clips.length &&
      !window.confirm('Start a new project? The current timeline is cleared. Imported media stays in the library.')
    ) {
      return;
    }
    api.newProject();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const api = editorRef.current;

      if (event.code === 'Space') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('cutline:toggle-play'));
        return;
      }
      if (event.key === 'F1') {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        setPreferencesOpen(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        if (api.project.clips.length) setExportOpen(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('cutline:import'));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        startNewProject();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) api.redo();
        else api.undo();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelection(api);
        return;
      }
      if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        splitAtPlayhead(api);
        return;
      }
      if (event.key.toLowerCase() === 't' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        addTextClip(api);
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        api.playback.seek(0);
      }
      if (event.key === 'End') {
        event.preventDefault();
        api.playback.seek(projectDuration(api.project));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function addToTimeline(item: MediaItem) {
    if (item.kind === 'audio') {
      update((p) => ({
        ...p,
        audio: [
          ...p.audio,
          {
            id: uid(),
            mediaId: item.id,
            start: 0,
            trimStart: 0,
            trimEnd: Math.min(item.duration, 600),
            volume: 0.8,
            fadeIn: 0,
            fadeOut: 0,
          },
        ],
      }));
      return;
    }
    const length = item.kind === 'image' ? 5 : Math.min(item.duration, 600);
    update((p) => ({
      ...p,
      clips: [
        ...p.clips,
        {
          id: uid(),
          mediaId: item.id,
          trimStart: 0,
          trimEnd: length,
          speed: 1,
          volume: 1,
          muted: false,
          filter: 'none',
          filterIntensity: 1,
          transition: { kind: 'none', duration: 0.5 },
          animation: 'none',
          animationDuration: 0.6,
          keyframes: [],
        } as VideoClip,
      ],
    }));
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M4 5h16v14H4z" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M9 5v14M4 10h5M4 15h5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12.5 9.5l5 2.5-5 2.5z" fill="currentColor" />
          </svg>
          <span>Cutline</span>
        </div>
        <MenuBar
          onNewProject={startNewProject}
          onExport={() => setExportOpen(true)}
          onShortcuts={() => setShortcutsOpen(true)}
          onPreferences={() => setPreferencesOpen(true)}
        />
        <input
          className="project-name"
          value={project.name}
          onChange={(event) => update((p) => ({ ...p, name: event.target.value }), false)}
          spellCheck={false}
        />
        <div className="spacer" />
        <span
          className={`chip subtle save-chip ${saving ? 'busy' : ''}`}
          title="Auto-save stores the project and its undo history in this browser"
        >
          {saving
            ? 'Saving…'
            : savedAt
              ? `Saved ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : 'Autosave on'}
        </span>
        <span className="chip subtle">{media.length} media</span>
        <button className="ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button className="ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
        {canInstall && (
          <button className="ghost" onClick={install} title="Install Cutline as an app window you can pin to the taskbar">
            Install app
          </button>
        )}
        <button className="primary" onClick={() => setExportOpen(true)} disabled={!project.clips.length}>
          Export
        </button>
      </header>

      <div className="workspace">
        <MediaPanel onAdd={addToTimeline} />
        <Preview />
        <Inspector />
      </div>

      <Timeline
        onSplit={() => splitAtPlayhead(editor)}
        onDelete={() => deleteSelection(editor)}
        onAddText={() => addTextClip(editor)}
      />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <PreferencesDialog open={preferencesOpen} onClose={() => setPreferencesOpen(false)} />
      {!project.clips.length && (
        <div className="first-run-note">Import a video on the left, then click it to add it to the timeline.</div>
      )}
    </div>
  );
}
