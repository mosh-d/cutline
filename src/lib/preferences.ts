// Editor preferences, kept in localStorage next to the project itself.
export interface Preferences {
  defaultWidth: number;
  defaultHeight: number;
  defaultFps: number;
  /** Longest side of the canvas preview, in pixels. Exports ignore this. */
  previewCap: number;
}

const STORAGE_KEY = 'cutline.preferences.v1';

export const DEFAULT_PREFERENCES: Preferences = {
  defaultWidth: 1920,
  defaultHeight: 1080,
  defaultFps: 30,
  previewCap: 1280,
};

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
    return {
      defaultWidth: number(parsed.defaultWidth, DEFAULT_PREFERENCES.defaultWidth),
      defaultHeight: number(parsed.defaultHeight, DEFAULT_PREFERENCES.defaultHeight),
      defaultFps: number(parsed.defaultFps, DEFAULT_PREFERENCES.defaultFps),
      previewCap: number(parsed.previewCap, DEFAULT_PREFERENCES.previewCap),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    /* storage disabled: preferences last for this session only */
  }
}
