import { create } from 'zustand';
import type {
  Arrowhead,
  ElementType,
  FillStyle,
  FontFamily,
  RoutingMode,
  StrokeStyle,
} from '@mavisdraw/types';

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
  /** Connectors: straight, curved or elbow, and their arrowheads. */
  routingMode?: RoutingMode;
  /** Connectors the app routes: straight when the way is clear, around shapes when not. */
  autoRoute?: boolean;
  /** A new sticky note's paper (shapes keep a fill of their own). */
  noteColor?: string;
  startArrowhead?: Arrowhead;
  endArrowhead?: Arrowhead;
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
  'routingMode',
  'autoRoute',
  'noteColor',
  'startArrowhead',
  'endArrowhead',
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

/**
 * The part of a style that applies to a kind of element: connectors and
 * drawings take no fill, text no outline width or dash (its colour is its
 * stroke colour), and only text takes a font.
 */
export function styleFor(type: ElementType, style: StylePrefs): StylePrefs {
  const linear = type === 'arrow' || type === 'line' || type === 'freedraw';
  const out: StylePrefs = {};
  if (style.strokeColor) out.strokeColor = style.strokeColor;
  if (style.opacity !== undefined) out.opacity = style.opacity;
  if (style.roughness !== undefined) out.roughness = style.roughness;
  if (type === 'text') {
    if (style.fontFamily) out.fontFamily = style.fontFamily;
    if (style.fontSize !== undefined) out.fontSize = style.fontSize;
    return out;
  }
  if (style.strokeWidth !== undefined) out.strokeWidth = style.strokeWidth;
  if (style.strokeStyle) out.strokeStyle = style.strokeStyle;
  // How connectors run, and an arrow's heads (a line has none unless picked on it)
  if ((type === 'arrow' || type === 'line') && style.routingMode) {
    out.routingMode = style.routingMode;
  }
  if ((type === 'arrow' || type === 'line') && style.autoRoute !== undefined) {
    out.autoRoute = style.autoRoute;
  }
  if (type === 'arrow') {
    if (style.startArrowhead) out.startArrowhead = style.startArrowhead;
    if (style.endArrowhead) out.endArrowhead = style.endArrowhead;
  }
  if (!linear && type !== 'image') {
    if (style.backgroundColor) out.backgroundColor = style.backgroundColor;
    if (style.fillStyle) out.fillStyle = style.fillStyle;
  }
  return out;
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
