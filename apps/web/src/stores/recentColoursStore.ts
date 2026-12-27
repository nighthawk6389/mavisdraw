import { create } from 'zustand';

/**
 * The colours typed in or picked by eye lately, newest first, to use again
 * on something else (Figma, Miro). The palettes' own aren't kept: they're
 * already there. Per browser.
 */
const STORAGE_KEY = 'mavisdraw:recent-colours';
const MOST = 8;
/** Dragging in the browser's colour picker passes through many: only where it stops counts. */
const SETTLES_MS = 1000;

function load(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(kept)) return [];
    return kept.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c));
  } catch {
    return [];
  }
}

interface RecentColours {
  colours: string[];
  /** A colour was just used; `byEye`: maybe on the way to another. */
  used: (colour: string, byEye?: boolean) => void;
}

let passing: { colour: string; at: number } | null = null;

export const useRecentColours = create<RecentColours>((set) => ({
  colours: load(),
  used: (raw, byEye = false) =>
    set(({ colours }) => {
      const colour = raw.toLowerCase();
      const now = Date.now();
      const passed = byEye && passing && now - passing.at < SETTLES_MS ? passing.colour : null;
      passing = byEye ? { colour, at: now } : null;
      const next = [colour, ...colours.filter((c) => c !== colour && c !== passed)].slice(0, MOST);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private browsing: kept until the page closes
      }
      return { colours: next };
    }),
}));
