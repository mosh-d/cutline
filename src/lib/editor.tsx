import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { MediaItem, Project, Selection } from '../types';
import { listMedia } from './api';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from './preferences';
import type { Preferences } from './preferences';

export class Playback {
  time = 0;
  playing = false;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  emit() {
    this.listeners.forEach((fn) => fn());
  }

  seek(time: number) {
    this.time = Math.max(0, time);
    this.emit();
  }

  setPlaying(playing: boolean) {
    this.playing = playing;
    this.emit();
  }
}

export function emptyProject(): Project {
  return {
    name: 'Untitled project',
    width: 1920,
    height: 1080,
    fps: 30,
    clips: [],
    texts: [],
    audio: [],
  };
}

// One session document holds the project *and* its undo/redo stacks, so closing
// the window does not throw the history away.
const SESSION_KEY = 'cutline.editor.v1';
const LEGACY_KEY = 'cutline.project.v1';
const HISTORY_LIMIT = 50;

function normalizeProject(value: unknown): Project {
  const parsed = value as Partial<Project> | null;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.clips)) return emptyProject();
  return {
    ...emptyProject(),
    ...parsed,
    clips: parsed.clips.map((c) => ({
      ...c,
      speed: typeof c.speed === 'number' ? c.speed : 1,
      volume: typeof c.volume === 'number' ? c.volume : 1,
      filter: c.filter || 'none',
      filterIntensity: typeof c.filterIntensity === 'number' ? c.filterIntensity : 1,
      transition: c.transition || { kind: 'none', duration: 0.5 },
      animation: c.animation || 'none',
      animationDuration: typeof c.animationDuration === 'number' ? c.animationDuration : 0.6,
      keyframes: Array.isArray(c.keyframes) ? c.keyframes : [],
    })),
    texts: (Array.isArray(parsed.texts) ? parsed.texts : []).map((text) => ({
      ...text,
      animation: text.animation || 'none',
      animationDuration: typeof text.animationDuration === 'number' ? text.animationDuration : 0.5,
      keyframes: Array.isArray(text.keyframes) ? text.keyframes : [],
    })),
    audio: Array.isArray(parsed.audio) ? parsed.audio : [],
  };
}

function readHistory(value: unknown): Project[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-HISTORY_LIMIT).map(normalizeProject);
}

interface Session {
  project: Project;
  past: Project[];
  future: Project[];
  savedAt: number | null;
}

function loadSession(): Session {
  const fallback: Session = { project: emptyProject(), past: [], future: [], savedAt: null };
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Session> | null;
      if (parsed?.project) {
        return {
          project: normalizeProject(parsed.project),
          past: readHistory(parsed.past),
          future: readHistory(parsed.future),
          savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : null,
        };
      }
    }
    // Projects saved before history was persisted still open normally.
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      return { ...fallback, project: normalizeProject(JSON.parse(legacy)) };
    }
  } catch {
    return fallback;
  }
  return fallback;
}

/** Writes the project plus both history stacks; returns the save time, or null if storage refused. */
function persistSession(project: Project, past: Project[], future: Project[]): number | null {
  const write = (pastList: Project[], futureList: Project[]) => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ version: 1, savedAt: Date.now(), project, past: pastList, future: futureList })
    );
    return Date.now();
  };
  try {
    return write(past.slice(-HISTORY_LIMIT), future.slice(0, HISTORY_LIMIT));
  } catch {
    // Usually the 5 MB origin quota: keep the project, drop the history rather than lose both.
    try {
      return write([], []);
    } catch {
      return null;
    }
  }
}

interface EditorValue {
  project: Project;
  media: MediaItem[];
  mediaMap: Map<string, MediaItem>;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  update: (fn: (project: Project) => Project, history?: boolean) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  playback: Playback;
  zoom: number;
  setZoom: (zoom: number) => void;
  preferences: Preferences;
  setPreferences: (patch: Partial<Preferences>) => void;
  newProject: () => void;
  saving: boolean;
  savedAt: number | null;
  refreshMedia: () => Promise<void>;
}

const EditorContext = createContext<EditorValue | null>(null);

export function EditorProvider({ children }: { children: React.ReactNode }) {
  const [session] = useState<Session>(loadSession);
  const [project, setProject] = useState<Project>(session.project);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [zoom, setZoom] = useState(60);
  const [preferences, setPreferencesState] = useState<Preferences>(() => loadPreferences());
  const [historyTick, setHistoryTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(session.savedAt);

  const projectRef = useRef(project);
  projectRef.current = project;

  const past = useRef<Project[]>(session.past);
  const future = useRef<Project[]>(session.future);

  const playbackRef = useRef<Playback | null>(null);
  if (!playbackRef.current) playbackRef.current = new Playback();
  const playback = playbackRef.current;

  const commit = useCallback((next: Project) => {
    projectRef.current = next;
    setProject(next);
  }, []);

  const update = useCallback(
    (fn: (project: Project) => Project, history = true) => {
      const previous = projectRef.current;
      const next = fn(previous);
      if (!next || next === previous) return;
      if (history) {
        past.current = [...past.current.slice(-49), previous];
        future.current = [];
        setHistoryTick((t) => t + 1);
      }
      commit(next);
    },
    [commit]
  );

  const pushHistory = useCallback(() => {
    past.current = [...past.current.slice(-49), projectRef.current];
    future.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (!previous) return;
    future.current = [projectRef.current, ...future.current].slice(0, 50);
    commit(previous);
    setHistoryTick((t) => t + 1);
  }, [commit]);

  const redo = useCallback(() => {
    const next = future.current.shift();
    if (!next) return;
    past.current = [...past.current.slice(-49), projectRef.current];
    commit(next);
    setHistoryTick((t) => t + 1);
  }, [commit]);

  const setPreferences = useCallback((patch: Partial<Preferences>) => {
    setPreferencesState((previous) => {
      const next = { ...previous, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  /** Replaces the timeline with a blank project using the preferred defaults. */
  const newProject = useCallback(() => {
    commit({
      ...emptyProject(),
      width: preferences.defaultWidth,
      height: preferences.defaultHeight,
      fps: preferences.defaultFps,
    });
    past.current = [];
    future.current = [];
    setHistoryTick((tick) => tick + 1);
    setSelection(null);
    playback.time = 0;
    playback.playing = false;
    playback.emit();
  }, [commit, playback, preferences]);

  const refreshMedia = useCallback(async () => {
    const items = await listMedia();
    setMedia(items);
    const ids = new Set(items.map((m) => m.id));
    update(
      (p) => {
        const clips = p.clips.filter((c) => ids.has(c.mediaId));
        const audio = p.audio.filter((a) => ids.has(a.mediaId));
        if (clips.length === p.clips.length && audio.length === p.audio.length) return p;
        return { ...p, clips, audio };
      },
      false
    );
  }, [update]);

  useEffect(() => {
    refreshMedia().catch(() => {});
  }, [refreshMedia]);

  // Debounced auto-save: the project and both history stacks go out together.
  useEffect(() => {
    setSaving(true);
    const timer = setTimeout(() => {
      const at = persistSession(project, past.current, future.current);
      setSaving(false);
      if (at) setSavedAt(at);
    }, 400);
    return () => clearTimeout(timer);
  }, [project, historyTick]);

  // Never lose the last edit to a closed tab: flush synchronously when the page goes away.
  useEffect(() => {
    const flush = () => {
      persistSession(projectRef.current, past.current, future.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const mediaMap = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  const value: EditorValue = {
    project,
    media,
    mediaMap,
    selection,
    setSelection,
    update,
    pushHistory,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    playback,
    zoom,
    setZoom,
    preferences,
    setPreferences,
    newProject,
    saving,
    savedAt,
    refreshMedia,
  };

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditor() {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditor must be used inside EditorProvider');
  return value;
}
