import { create } from 'zustand';
import type { FillStyle, FontFamily, StrokeStyle } from '@mavisdraw/types';

/**
 * The style new shapes get: the last one chosen (Excalidraw, tldraw), not
 * always black on transparent. Kept per browser.
 */
export interface StylePrefs {
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: FillStyle;
  strokeWidth?: number;
  strokeStyle?: StrokeStyle;
  opacity?: number;
  roughness?: number;
  fontFamily?: FontFamily;
  fontSize?: number;
}

const KEYS: (keyof StylePrefs)[] = [
  'strokeColor',
  'backgroundColor',
  'fillStyle',
  'strokeWidth',
  'strokeStyle',
  'opacity',
  'roughness',
  'fontFamily',
  'fontSize',
];

const STORAGE_KEY = 'mavisdraw:style';

function load(): StylePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? pick(JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Only the style fields (a change can carry others, like text or position). */
export function pick(changes: Record<string, unknown>): StylePrefs {
  const prefs: Record<string, unknown> = {};
  for (const key of KEYS) if (changes[key] !== undefined) prefs[key] = changes[key];
  return prefs as StylePrefs;
}

interface StylePrefsState {
  prefs: StylePrefs;
  /** A style was just chosen: new shapes get it too. */
  remember: (changes: Record<string, unknown>) => void;
  reset: () => void;
}

export const useStylePrefs = create<StylePrefsState>((set) => ({
  prefs: load(),
  remember: (changes) =>
    set((state) => {
      const chosen = pick(changes);
      if (Object.keys(chosen).length === 0) return state;
      const prefs = { ...state.prefs, ...chosen };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        // This visit only
      }
      return { prefs };
    }),
  reset: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // nothing stored
    }
    set({ prefs: {} });
  },
}));
