import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useElementsStore, type AlignmentType, type DistributeDirection } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useUIStore } from '../../stores/uiStore';
import { useToolStore, type Tool } from '../../stores/toolStore';
import { useStylePrefs } from '../../stores/stylePrefsStore';
import { useThemeStore } from '../../stores/themeStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { styleColor } from '../../editor/canvasStyle';
import * as actions from '../../editor/actions';
import IconPicker from './IconPicker';
import PatternPicker, { type PatternChoice } from './PatternPicker';
import { recolourFor } from '../../editor/patternStyle';
import { stencilById } from '@mavisdraw/export/library';
import type {
  MavisElement,
  FillStyle,
  StrokeStyle,
  FontFamily,
  TextAlign,
  TextElement,
  LinearElement,
  RoutingMode,
  Arrowhead,
  VerticalAlign,
  ElementType,
  RectangleElement,
} from '@mavisdraw/types';
import Select from '../ui/Select';
import { parseColour, parseFontSize } from '../../utils/styleInput';
import { labelledShapeMinHeight, sizeToFitLabel } from '../../stores/elementBindings';
import { SectionTitle } from '../ui/Panel';
import { useNarrow } from '../../hooks/useNarrow';

type Swatch = { value: string; name: string };

const STROKE_COLORS: Swatch[] = [
  { value: '#1e1e1e', name: 'Black' },
  { value: '#e03131', name: 'Red' },
  { value: '#2f9e44', name: 'Green' },
  { value: '#1971c2', name: 'Blue' },
  { value: '#f08c00', name: 'Orange' },
  { value: '#7048e8', name: 'Violet' },
  { value: '#0c8599', name: 'Teal' },
  { value: '#e64980', name: 'Pink' },
  { value: '#868e96', name: 'Grey' },
  { value: '#ffffff', name: 'White' },
];

/** Fills are lighter tints, so outlines and labels stay readable (Excalidraw). */
const BACKGROUND_COLORS: Swatch[] = [
  { value: '#ffc9c9', name: 'Light red' },
  { value: '#b2f2bb', name: 'Light green' },
  { value: '#a5d8ff', name: 'Light blue' },
  { value: '#ffec99', name: 'Light yellow' },
  { value: '#ffd8a8', name: 'Light orange' },
  { value: '#d0bfff', name: 'Light violet' },
  { value: '#99e9f2', name: 'Light teal' },
  { value: '#fcc2d7', name: 'Light pink' },
  { value: '#e9ecef', name: 'Light grey' },
  { value: '#ffffff', name: 'White' },
];

/** The fill a shape gets when a fill style is picked while it has no colour. */
const DEFAULT_FILL = '#a5d8ff';

/** Shapes that can be filled (not connectors, text or images). */
const FILLABLE = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
]);

/**
 * Shapes that can be drawn as another (a box, an ellipse, a diamond, a
 * triangle, a database, a queue, a pattern), keeping their label and links.
 */
const PATTERN_SHAPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
]);
/** A rounded box's corner radius (Excalidraw's "round" edges). */
const ROUND_CORNERS = 12;

/** What the selection is drawn as, if it's all the same. */
function patternOf(targets: MavisElement[]): { type: string; stencil: string | null } | null {
  const first = targets[0];
  if (!first) return null;
  const key = (el: MavisElement) => ({
    type: el.type,
    stencil: el.type === 'rectangle' ? ((el as RectangleElement).stencil ?? null) : null,
  });
  const a = key(first);
  return targets.every((el) => {
    const b = key(el);
    return b.type === a.type && b.stencil === a.stencil;
  })
    ? a
    : null;
}

/** What each drawing tool makes: with one active and nothing selected, the panel sets its style. */
const DRAWING_TYPES: Partial<Record<Tool, ElementType>> = {
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  cylinder: 'cylinder',
  queue: 'queue',
  line: 'line',
  arrow: 'arrow',
  freedraw: 'freedraw',
  text: 'text',
  portal: 'portal',
};

const FILL_STYLES: { value: FillStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'solid', label: 'Solid' },
  { value: 'hachure', label: 'Hachure' },
  { value: 'cross-hatch', label: 'Cross' },
];

const STROKE_STYLES: { value: StrokeStyle; label: string }[] = [
  { value: 'solid', label: '\u2500\u2500\u2500' },
  { value: 'dashed', label: '- - -' },
  { value: 'dotted', label: '...' },
];

const STROKE_WIDTHS: { value: number; label: string }[] = [
  { value: 1, label: 'Thin' },
  { value: 2, label: 'Normal' },
  { value: 4, label: 'Bold' },
  { value: 6, label: 'Extra bold' },
];

const FONT_FAMILIES: { value: FontFamily; label: string }[] = [
  { value: 'hand-drawn', label: 'Hand-drawn' },
  { value: 'sans-serif', label: 'Sans-serif' },
  { value: 'monospace', label: 'Monospace' },
];

const TEXT_ALIGNS: { value: TextAlign; label: string }[] = [
  { value: 'left', label: 'Align text left' },
  { value: 'center', label: 'Centre text' },
  { value: 'right', label: 'Align text right' },
];

const VERTICAL_ALIGNS: { value: VerticalAlign; label: string }[] = [
  { value: 'top', label: 'Text at the top' },
  { value: 'middle', label: 'Text in the middle' },
  { value: 'bottom', label: 'Text at the bottom' },
];

/** Small drawings for buttons that a word or a glyph says badly (16×16, stroked). */
const ICON_PATHS: Record<string, string> = {
  // Text, horizontally: lines of text against one side, or centred
  'text-left': 'M2 4h12M2 8h8M2 12h10',
  'text-center': 'M2 4h12M4 8h8M3 12h10',
  'text-right': 'M2 4h12M6 8h8M4 12h10',
  // Text, vertically: where in the shape it sits
  'text-top': 'M2 2h12v12H2zM5 5h6',
  'text-middle': 'M2 2h12v12H2zM5 8h6',
  'text-bottom': 'M2 2h12v12H2zM5 11h6',
  // Lining shapes up: an edge, and two shapes against it
  left: 'M2 1v14M4 4h9M4 11h5',
  'center-horizontal': 'M8 1v14M3 4h10M5 11h6',
  right: 'M14 1v14M3 4h9M7 11h5',
  top: 'M1 2h14M4 4v9M11 4v5',
  'center-vertical': 'M1 8h14M4 3v10M11 5v6',
  bottom: 'M1 14h14M4 3v9M11 7v5',
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <path
        d={ICON_PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={name.startsWith('text-') ? 1.5 : 2}
        strokeLinecap="round"
      />
    </svg>
  );
}

const ROUTING_MODES: { value: RoutingMode | 'auto'; label: string; title: string }[] = [
  { value: 'straight', label: 'Straight', title: 'A straight line' },
  { value: 'curved', label: 'Curved', title: 'A curve (through its bends, if bent)' },
  { value: 'elbow', label: 'Elbow', title: 'Square corners, around shapes in the way' },
  {
    value: 'auto',
    label: 'Auto',
    title: 'Straight when the way is clear, around shapes when it isn’t',
  },
];

const ARROWHEAD_OPTIONS: { value: Arrowhead; label: string; icon: string }[] = [
  { value: 'none', label: 'None', icon: '—' },
  { value: 'arrow', label: 'Arrow', icon: '→' },
  { value: 'triangle', label: 'Triangle', icon: '▶' },
  { value: 'dot', label: 'Dot', icon: '●' },
  { value: 'bar', label: 'Bar', icon: '|' },
];

/**
 * `header`: shown above the style controls (the component the selected shape
 * shows), so one column describes the selection.
 */
/** Shapes that can show an icon. */
const ICON_SHAPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue', 'portal']);

/** Fields that change while shapes move or resize: nothing in the panel shows them. */
const GEOMETRY = new Set(['x', 'y', 'width', 'height', 'points', 'angle', 'version', 'updatedAt']);

const omitGeometry = (key: string, value: unknown) => (GEOMETRY.has(key) ? undefined : value);

/** Same object, or the same in everything but geometry (fields compared by reference). */
function sameButGeometry(a: MavisElement, b: MavisElement): boolean {
  if (a === b) return true;
  const ak = Object.keys(a);
  if (ak.length !== Object.keys(b).length) return false;
  const ar = a as unknown as Record<string, unknown>;
  const br = b as unknown as Record<string, unknown>;
  for (const k of ak) if (!GEOMETRY.has(k) && ar[k] !== br[k]) return false;
  return true;
}

/** Each element's style string, kept while only its geometry changes (a drag). */
const styleStrings = new Map<string, { el: MavisElement; key: string }>();

function styleString(el: MavisElement | undefined): string {
  if (!el) return 'null';
  const cached = styleStrings.get(el.id);
  if (cached && sameButGeometry(cached.el, el)) {
    cached.el = el;
    return cached.key;
  }
  if (styleStrings.size > 20_000) styleStrings.clear();
  const key = JSON.stringify(el, omitGeometry);
  styleStrings.set(el.id, { el, key });
  return key;
}

let lastParts: string[] = [];
let lastKey = '';

/**
 * What the panel shows of the selection (and the labels inside it), as one
 * string: everything but geometry. A selector that returns it changes only
 * when the panel has something new to show. Dragging a big selection costs
 * a reference comparison per shape, not a JSON pass over all of them.
 */
export function selectionStyleKey(
  elements: Map<string, MavisElement>,
  selectedIds: Set<string>,
): string {
  const parts: string[] = [];
  for (const id of selectedIds) {
    const el = elements.get(id);
    if (!el) continue;
    parts.push(styleString(el));
    for (const b of el.boundElements) {
      if (b.type === 'text') parts.push(styleString(elements.get(b.id)));
    }
  }
  if (parts.length === lastParts.length && parts.every((p, i) => p === lastParts[i])) {
    return lastKey;
  }
  lastParts = parts;
  lastKey = parts.join('\n');
  return lastKey;
}

export default function StylePanel({
  details,
}: {
  /** What the selected shape stands for (its component): below its style. */
  details?: React.ReactNode;
} = {}) {
  const showStylePanel = useUIStore((s) => s.showStylePanel);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const settledSelectedIds = useSelectionStore((s) => s.settledSelectedIds);
  // Not the whole elements map: a drag changes it every frame, and the panel
  // shows nothing of where shapes are, only how they look
  const styleKey = useElementsStore((s) => selectionStyleKey(s.elements, selectedIds));
  const alignElements = useElementsStore((s) => s.alignElements);
  const distributeElements = useElementsStore((s) => s.distributeElements);
  const activeTool = useToolStore((s) => s.activeTool);
  const renderMode = useUIStore((s) => s.renderMode);
  const prefs = useStylePrefs((s) => s.prefs);

  // Get selected elements (read again whenever what the panel shows changes)
  const selectedElements = useMemo(() => {
    const elements = useElementsStore.getState().elements;
    const result: MavisElement[] = [];
    for (const id of selectedIds) {
      const el = elements.get(id);
      if (el && !el.isDeleted) {
        result.push(el);
      }
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- styleKey: what the panel shows changed
  }, [selectedIds, styleKey]);

  // Nothing selected and a drawing tool in hand: the panel sets the style
  // the next shape gets: a preview of it, from the remembered style
  // (not on a phone, where it would cover the canvas about to be drawn on).
  const narrow = useNarrow();
  const drawingType =
    selectedElements.length === 0 && !narrow ? DRAWING_TYPES[activeTool] : undefined;
  const preview = useMemo(
    () =>
      drawingType
        ? useElementsStore.getState().createElement(drawingType, 'preview', 0, 0, 100, 60)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prefs/renderMode: the preview's style
    [drawingType, prefs, renderMode],
  );
  /** What the panel shows and changes: the selection, or the next shape. */
  const targets = useMemo(
    () => (preview ? [preview] : selectedElements),
    [preview, selectedElements],
  );

  // What the selection has in common: null when it differs (shown as mixed,
  // no option picked, rather than a default that isn't true of any of them)
  const getCommonValue = useCallback(
    <K extends keyof MavisElement>(key: K): MavisElement[K] | null => {
      if (targets.length === 0) return null;
      const first = targets[0][key];
      const allSame = targets.every((el) => el[key] === first);
      return allSame ? first : null;
    },
    [targets],
  );
  const isMixed = useCallback(
    (key: keyof MavisElement) => targets.some((el) => el[key] !== targets[0][key]),
    [targets],
  );

  // One undo step per change; continuous edits (sliders, colour drags)
  // with the same key merge into a single step.
  const selectionKey = useMemo(() => Array.from(selectedIds).sort().join(','), [selectedIds]);


  /**
   * Apply a change, element by element (`changesFor`), in one store update
   * and one undo step. It's remembered for new shapes too; with nothing
   * selected (a drawing tool in hand) it only sets the next shape's style.
   */
  const applyEach = useCallback(
    (
      elements: MavisElement[],
      changesFor: (el: MavisElement) => Partial<MavisElement>,
      remembered: Record<string, unknown>,
      coalesce?: string,
    ) => {
      useStylePrefs.getState().remember(remembered);
      if (preview) return;
      const store = useElementsStore.getState();
      // Locked shapes (and their labels) keep their look
      const open = elements.filter((el) => !isLockedIn(store.elements, el));
      if (open.length === 0) return;
      store.pushHistory(coalesce ? `${coalesce}:${selectionKey}` : `panel:${selectionKey}`);
      store.updateElementsSilent(open.map((el) => ({ id: el.id, changes: changesFor(el) })));
    },
    [preview, selectionKey],
  );

  const applyToAll = useCallback(
    (updates: Partial<MavisElement>, coalesce?: string) =>
      applyEach(targets, () => updates, updates as Record<string, unknown>, coalesce),
    [applyEach, targets],
  );

  // A colour shows at once: picking one fills shapes that had no fill
  const setBackground = useCallback(
    (color: string) =>
      applyEach(
        targets,
        (el) =>
          color !== 'transparent' && el.fillStyle === 'none'
            ? { backgroundColor: color, fillStyle: 'solid' }
            : { backgroundColor: color },
        color === 'transparent'
          ? { backgroundColor: color }
          : { backgroundColor: color, fillStyle: 'solid' },
        'backgroundColor',
      ),
    [applyEach, targets],
  );

  // ...and a fill style on a shape with no colour gives it one
  const setFill = useCallback(
    (fill: FillStyle) =>
      applyEach(
        targets,
        (el) =>
          fill !== 'none' && el.backgroundColor === 'transparent'
            ? { fillStyle: fill, backgroundColor: DEFAULT_FILL }
            : { fillStyle: fill },
        { fillStyle: fill },
      ),
    [applyEach, targets],
  );

  // Drawn as another shape: a pattern is never smaller than its own size
  // (its glyph and its label both fit), growing about the shape's centre
  const setPattern = useCallback(
    (choice: PatternChoice) => {
      const def = stencilById(choice.stencil);
      applyEach(
        targets,
        (el) => {
          // Plain or toned shapes take the new one's colours; picked ones stay
          const changes: Record<string, unknown> = {
            type: choice.type,
            ...recolourFor(el, choice),
          };
          if (choice.stencil || (el as RectangleElement).stencil) changes.stencil = choice.stencil;
          if (choice.type === 'rectangle' && (el as RectangleElement).roundness === undefined) {
            changes.roundness = 8;
          }
          let width = el.width;
          let height = el.height;
          if (def) {
            width = Math.max(width, def.size.width);
            height = Math.max(height, def.size.height);
          }
          // Its label still fits inside the new outline (a diamond holds less)
          const label = labelOfShape(el);
          if (label) {
            const as = { ...el, type: choice.type, stencil: choice.stencil } as MavisElement;
            height = Math.max(height, labelledShapeMinHeight(as, width, label));
          }
          if (width !== el.width || height !== el.height) {
            Object.assign(changes, {
              width,
              height,
              x: el.x - (width - el.width) / 2,
              y: el.y - (height - el.height) / 2,
            });
          }
          return changes as Partial<MavisElement>;
        },
        // Not remembered for the next shape drawn
        {},
        // Each switch is an undo step of its own
        `pattern:${choice.type}:${choice.stencil ?? ''}`,
      );
    },
    [applyEach, targets],
  );

  // Text styling applies to selected text and to labels inside selected shapes
  const textTargets = useMemo(() => {
    const elements = useElementsStore.getState().elements;
    const result: TextElement[] = [];
    const seen = new Set<string>();
    for (const el of targets) {
      const candidates: (MavisElement | undefined)[] =
        el.type === 'text'
          ? [el]
          : el.boundElements.filter((b) => b.type === 'text').map((b) => elements.get(b.id));
      for (const c of candidates) {
        if (c && c.type === 'text' && !c.isDeleted && !seen.has(c.id)) {
          seen.add(c.id);
          result.push(c);
        }
      }
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- styleKey covers the labels too
  }, [targets, styleKey]);

  const applyToText = useCallback(
    (updates: Partial<TextElement>, coalesce?: string) =>
      applyEach(
        textTargets,
        () => updates as Partial<MavisElement>,
        updates as Record<string, unknown>,
        coalesce,
      ),
    [applyEach, textTargets],
  );

  // Connector-only settings (routing, arrowheads) for the selected lines and
  // arrows, or the next one drawn: remembered for new ones (Excalidraw)
  const linearTargets = useMemo(
    () => targets.filter((el): el is LinearElement => el.type === 'arrow' || el.type === 'line'),
    [targets],
  );
  const applyToLinear = useCallback(
    (updates: Partial<LinearElement>) =>
      applyEach(
        linearTargets,
        () => updates as Partial<MavisElement>,
        updates as Record<string, unknown>,
      ),
    [applyEach, linearTargets],
  );
  /**
   * An icon for the selected shapes: a labelled one grows (about its
   * middle) when its label has to go below the icon to stay clear of it.
   */
  const setIcon = useCallback(
    (icon: string) => {
      const elements = useElementsStore.getState().elements;
      applyEach(
        targets,
        (el) => {
          const labelId = el.boundElements.find((b) => b.type === 'text')?.id;
          const label = labelId ? (elements.get(labelId) as TextElement | undefined) : undefined;
          const linear = el.type === 'arrow' || el.type === 'line';
          if (!label || label.isDeleted || !label.text || linear) {
            return { icon } as Partial<MavisElement>;
          }
          const { width, height } = sizeToFitLabel({ ...el, icon } as MavisElement, label);
          if (width <= el.width + 0.5 && height <= el.height + 0.5) {
            return { icon } as Partial<MavisElement>;
          }
          return {
            icon,
            width,
            height,
            x: el.x - (width - el.width) / 2,
            y: el.y - (height - el.height) / 2,
          } as Partial<MavisElement>;
        },
        { icon },
      );
    },
    [applyEach, targets],
  );

  /**
   * How the connectors run. Auto hands them to the app: any bends of their
   * own go, and they're straight while the way is clear, around shapes
   * when it isn't. The others take them back.
   */
  const setRouting = useCallback(
    (choice: RoutingMode | 'auto') =>
      choice === 'auto'
        ? applyEach(
            linearTargets,
            (el) => {
              const pts = (el as LinearElement).points;
              const ends = pts.length > 2 ? { points: [pts[0], pts[pts.length - 1]] } : {};
              return { autoRoute: true, ...ends } as Partial<MavisElement>;
            },
            { autoRoute: true, routingMode: 'straight' },
          )
        : applyEach(
            linearTargets,
            () => ({ routingMode: choice, autoRoute: false }) as Partial<MavisElement>,
            { routingMode: choice, autoRoute: false },
          ),
    [applyEach, linearTargets],
  );
  /** What the connectors share (null when they differ). */
  const commonLinear = <K extends 'routingMode' | 'startArrowhead' | 'endArrowhead'>(
    key: K,
  ): LinearElement[K] | null => {
    const first = linearTargets[0]?.[key];
    return first !== undefined && linearTargets.every((el) => el[key] === first) ? first : null;
  };
  /** What the text shares (null when it differs). */
  const commonText = <K extends 'fontFamily' | 'fontSize' | 'textAlign' | 'verticalAlign'>(
    key: K,
  ): TextElement[K] | null => {
    const first = textTargets[0]?.[key];
    return first !== undefined && textTargets.every((el) => el[key] === first) ? first : null;
  };

  const hasTextSelected = textTargets.length > 0;
  const hasShapeSelected = targets.some((el) => ICON_SHAPES.has(el.type));
  const hasLinearSelected = targets.some((el) => el.type === 'arrow' || el.type === 'line');
  // Only the controls that apply: fill for shapes, outline width and style
  // for what has an outline, roughness when hand-drawn
  const canFill = targets.some((el) => FILLABLE.has(el.type));
  const hasOutline = targets.some((el) => el.type !== 'text' && el.type !== 'image');
  const onlyText = targets.every((el) => el.type === 'text');
  const showRoughness = renderMode === 'sketchy' && hasOutline;
  const canPattern =
    !preview && targets.length > 0 && targets.every((el) => PATTERN_SHAPES.has(el.type));

  if (!showStylePanel) return null;
  if (!preview && (selectedElements.length === 0 || settledSelectedIds.size === 0)) return null;

  // Everything selected is locked: say so, rather than controls that do nothing
  const lockedCount = preview ? 0 : targets.filter((el) => el.isLocked).length;
  if (lockedCount > 0 && lockedCount === targets.length) {
    return (
      <aside
        data-testid="style-panel"
        aria-label="Style"
        className="ui-island pointer-events-auto flex min-h-0 w-60 animate-slide-in-right flex-col gap-3 overflow-y-auto p-3 [scrollbar-width:thin]"
      >
        <SectionTitle>Style</SectionTitle>
        <p data-testid="locked-note" className="text-xs text-ui-muted">
          {lockedCount === 1 ? 'This is locked' : 'These are locked'}: unlock to change how{' '}
          {lockedCount === 1 ? 'it looks or what it says' : 'they look or what they say'}.
        </p>
        <button
          type="button"
          className="ui-btn ui-btn-secondary ui-btn-sm self-start"
          onClick={() => actions.toggleLock()}
        >
          Unlock
        </button>
        {details}
      </aside>
    );
  }

  // null: the selection differs (mixed)
  const valueOf = <K extends keyof MavisElement>(key: K, fallback: NonNullable<MavisElement[K]>) =>
    isMixed(key) ? null : (getCommonValue(key) ?? fallback);
  const strokeColor = valueOf('strokeColor', '#1e1e1e');
  const backgroundColor = valueOf('backgroundColor', 'transparent');
  const fillStyle = valueOf('fillStyle', 'none');
  const strokeWidth = valueOf('strokeWidth', 2);
  const strokeStyle = valueOf('strokeStyle', 'solid');
  const opacity = valueOf('opacity', 100);
  const roughness = valueOf('roughness', 1);
  const icon = getCommonValue('icon') ?? '';
  // Auto: the app routes them (straight, or around shapes in the way)
  const autoRouted = linearTargets.filter((el) => el.autoRoute).length;
  const routing =
    autoRouted === 0
      ? commonLinear('routingMode')
      : autoRouted === linearTargets.length
        ? 'auto'
        : null;
  const startHead = commonLinear('startArrowhead');
  const endHead = commonLinear('endArrowhead');

  return (
    <aside
      data-testid="style-panel"
      aria-label="Style"
      className="ui-island pointer-events-auto flex min-h-0 w-60 animate-slide-in-right flex-col gap-3.5 overflow-y-auto p-3 [scrollbar-width:thin]"
    >
      <SectionTitle>Style</SectionTitle>
      {preview && (
        <p data-testid="next-shape-style" className="-mt-2 text-xs text-ui-subtle">
          For the next {preview.type === 'freedraw' ? 'drawing' : preview.type} you draw
        </p>
      )}

      {/* Line up / space out: first when several things are selected */}
      {selectedElements.length >= 2 && (
        <Section label="Arrange">
          <div className="grid grid-cols-3 gap-1">
            {actions.ALIGN_SHORTCUTS.map((a) => (
              <AlignButton
                key={a.alignment}
                label={`${a.label} (${a.keys})`}
                icon={<Icon name={a.alignment} />}
                onClick={() => alignElements(Array.from(selectedIds), a.alignment)}
              />
            ))}
          </div>
          {selectedElements.length >= 3 && (
            <div className="flex gap-1 mt-1">
              <button
                className="ui-btn ui-btn-secondary ui-btn-sm flex-1"
                title="Equal gaps across (Shift+Alt+H)"
                onClick={() => distributeElements(Array.from(selectedIds), 'horizontal')}
              >
                Space across
              </button>
              <button
                className="ui-btn ui-btn-secondary ui-btn-sm flex-1"
                title="Equal gaps down (Shift+Alt+V)"
                onClick={() => distributeElements(Array.from(selectedIds), 'vertical')}
              >
                Space down
              </button>
            </div>
          )}
        </Section>
      )}

      {/* What it is: a box, a database, a queue, a topic, a cache… */}
      {canPattern && (
        <Section label="Drawn as">
          <PatternPicker value={patternOf(targets)} onChange={setPattern} />
        </Section>
      )}

      {/* Square or rounded corners, for boxes (Excalidraw's edges) */}
      {targets.length > 0 && targets.every((el) => el.type === 'rectangle') && (
        <Section label="Corners">
          <div className="flex gap-1">
            {(
              [
                ['Square', 0],
                ['Rounded', ROUND_CORNERS],
              ] as const
            ).map(([name, radius]) => {
              const rounded = (el: MavisElement) => ((el as RectangleElement).roundness ?? 0) > 0;
              const picked = targets.every((el) => rounded(el) === radius > 0);
              return (
                <button
                  key={name}
                  className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                    picked
                      ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                      : 'border-ui-border text-ui-muted hover:bg-ui-hover'
                  }`}
                  onClick={() =>
                    applyEach(
                      targets,
                      () => ({ roundness: radius }) as Partial<MavisElement>,
                      {},
                      'roundness',
                    )
                  }
                  aria-pressed={picked}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </Section>
      )}

      {/* Stroke Color */}
      <Section label={onlyText ? 'Text colour' : 'Stroke'}>
        <ColorPicker
          label={onlyText ? 'Text colour' : 'Stroke colour'}
          colors={STROKE_COLORS}
          role="stroke"
          value={strokeColor}
          onChange={(color) => applyToAll({ strokeColor: color }, 'strokeColor')}
        />
      </Section>

      {canFill && (
        <>
      {/* Background Color */}
      <Section label="Background">
        <ColorPicker
          label="Background colour"
          colors={BACKGROUND_COLORS}
          role="fill"
          value={backgroundColor}
          onChange={setBackground}
        />
      </Section>

      {/* Fill Style */}
      <Section label="Fill Style">
        <div className="flex flex-wrap gap-1">
          {FILL_STYLES.map((fs) => (
            <button
              key={fs.value}
              className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                fillStyle === fs.value
                  ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                  : 'border-ui-border text-ui-muted hover:bg-ui-hover'
              }`}
              onClick={() => setFill(fs.value)}
              aria-pressed={fillStyle === fs.value}
            >
              {fs.label}
            </button>
          ))}
        </div>
      </Section>
        </>
      )}

      {hasOutline && (
        <>
      {/* Stroke Width */}
      <Section label="Stroke Width">
        <div className="flex flex-wrap gap-1">
          {STROKE_WIDTHS.map((sw) => (
            <button
              key={sw.value}
              className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                strokeWidth === sw.value
                  ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                  : 'border-ui-border text-ui-muted hover:bg-ui-hover'
              }`}
              onClick={() => applyToAll({ strokeWidth: sw.value })}
              aria-pressed={strokeWidth === sw.value}
              aria-label={sw.label}
              title={sw.label}
            >
              {/* The line itself, at that width */}
              <svg viewBox="0 0 24 12" width={24} height={12} aria-hidden="true">
                <line
                  x1="2"
                  y1="6"
                  x2="22"
                  y2="6"
                  stroke="currentColor"
                  strokeWidth={Math.min(sw.value, 6)}
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ))}
        </div>
      </Section>

      {/* Stroke Style */}
      <Section label="Stroke Style">
        <div className="flex flex-wrap gap-1">
          {STROKE_STYLES.map((ss) => (
            <button
              key={ss.value}
              className={`h-7 rounded-md border px-2.5 font-mono text-xs transition-colors ${
                strokeStyle === ss.value
                  ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                  : 'border-ui-border text-ui-muted hover:bg-ui-hover'
              }`}
              onClick={() => applyToAll({ strokeStyle: ss.value })}
              aria-pressed={strokeStyle === ss.value}
            >
              {ss.label}
            </button>
          ))}
        </div>
      </Section>
        </>
      )}

      {/* Opacity */}
      <Section label={opacity === null ? 'Opacity: mixed' : `Opacity: ${opacity}%`}>
        <input
          type="range"
          min="0"
          max="100"
          value={opacity ?? targets[0]?.opacity ?? 100}
          onChange={(e) => applyToAll({ opacity: parseInt(e.target.value, 10) }, 'opacity')}
          aria-label="Opacity"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ui-border accent-[rgb(var(--ui-accent))]"
        />
      </Section>

      {/* Roughness (only drawn by hand) */}
      {showRoughness && (
      <Section label={roughness === null ? 'Roughness: mixed' : `Roughness: ${roughness}`}>
        <input
          type="range"
          min="0"
          max="3"
          step="0.5"
          value={roughness ?? targets[0]?.roughness ?? 1}
          onChange={(e) => applyToAll({ roughness: parseFloat(e.target.value) }, 'roughness')}
          aria-label="Roughness"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ui-border accent-[rgb(var(--ui-accent))]"
        />
      </Section>
      )}

      {/* Icon (shapes only): a datastore's, a service's, a cloud product's */}
      {hasShapeSelected && (
        <Section label="Icon">
          <IconPicker
            value={icon}
            onChange={(next) => setIcon(next)}
          />
        </Section>
      )}

      {hasLinearSelected && (
        <>
          <Section label="Arrow Routing">
            <div className="grid grid-cols-2 gap-1">
              {ROUTING_MODES.map((rm) => (
                <button
                  key={rm.value}
                  className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                    routing === rm.value
                      ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                      : 'border-ui-border text-ui-muted hover:bg-ui-hover'
                  }`}
                  onClick={() => setRouting(rm.value)}
                  aria-pressed={routing === rm.value}
                  title={rm.title}
                >
                  {rm.label}
                </button>
              ))}
            </div>
          </Section>

          {(
            [
              ['Start Arrowhead', 'startArrowhead', startHead],
              ['End Arrowhead', 'endArrowhead', endHead],
            ] as const
          ).map(([title, key, current]) => (
            <Section key={key} label={title}>
              <div className="flex gap-1">
                {ARROWHEAD_OPTIONS.map((ah) => (
                  <button
                    key={ah.value}
                    className={`flex h-7 w-7 items-center justify-center rounded-md border text-xs transition-colors ${
                      current === ah.value
                        ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                        : 'border-ui-border text-ui-muted hover:bg-ui-hover'
                    }`}
                    onClick={() => applyToLinear({ [key]: ah.value })}
                    title={ah.label}
                    aria-label={`${title}: ${ah.label}`}
                    aria-pressed={current === ah.value}
                  >
                    <span aria-hidden="true">{ah.icon}</span>
                  </button>
                ))}
              </div>
            </Section>
          ))}
        </>
      )}

      {/* Font Controls */}
      {hasTextSelected && (
        <>
          <div className="w-full h-px bg-ui-border" />
          <h3 className="ui-label">Text</h3>

          {/* A shape's label in its own colour: white on a dark box (Miro, Lucidchart) */}
          {!onlyText && (
            <Section label="Text colour">
              <ColorPicker
                label="Text colour"
                colors={STROKE_COLORS}
                role="stroke"
                value={
                  textTargets.every((t) => t.strokeColor === textTargets[0].strokeColor)
                    ? textTargets[0].strokeColor
                    : null
                }
                // Not the next shape's outline: only these labels change
                onChange={(color) =>
                  applyEach(textTargets, () => ({ strokeColor: color }), {}, 'labelColour')
                }
              />
            </Section>
          )}

          {/* Font Family */}
          <Section label="Font">
            <Select
              label="Font"
              size="sm"
              value={commonText('fontFamily') ?? textTargets[0]?.fontFamily ?? 'hand-drawn'}
              options={FONT_FAMILIES}
              onChange={(fontFamily: FontFamily) => applyToText({ fontFamily })}
            />
          </Section>

          {/* Font Size */}
          <Section label="Size">
            <CommitField
              inputMode="numeric"
              className="ui-input h-7 rounded-md px-2 text-xs"
              aria-label="Font size"
              value={(() => {
                const size = commonText('fontSize');
                return size === null ? '' : String(Math.round(size));
              })()}
              placeholder="Mixed"
              parse={parseFontSize}
              onCommit={(size) => applyToText({ fontSize: Number(size) }, 'fontSize')}
            />
          </Section>

          {/* Text Alignment */}
          <Section label="Alignment">
            <div className="text-xs text-ui-subtle mb-0.5">Horizontal</div>
            <div className="flex gap-1 mb-2">
              {TEXT_ALIGNS.map((ta) => {
                // Selected text, or the labels inside selected shapes
                const currentAlign = commonText('textAlign');
                return (
                  <button
                    key={ta.value}
                    className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                      currentAlign === ta.value
                        ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                        : 'border-ui-border text-ui-muted hover:bg-ui-hover'
                    }`}
                    onClick={() => applyToText({ textAlign: ta.value })}
                    aria-label={ta.label}
                    title={ta.label}
                    aria-pressed={currentAlign === ta.value}
                  >
                    <Icon name={`text-${ta.value}`} />
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-ui-subtle mb-0.5">Vertical</div>
            <div className="flex gap-1">
              {VERTICAL_ALIGNS.map((va) => {
                const currentVertical = commonText('verticalAlign');
                return (
                  <button
                    key={va.value}
                    className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                      currentVertical === va.value
                        ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
                        : 'border-ui-border text-ui-muted hover:bg-ui-hover'
                    }`}
                    onClick={() => applyToText({ verticalAlign: va.value })}
                    aria-label={va.label}
                    title={va.label}
                    aria-pressed={currentVertical === va.value}
                  >
                    <Icon name={`text-${va.value}`} />
                  </button>
                );
              })}
            </div>
          </Section>
        </>
      )}

      {/* Style first, where it's reached without scrolling (Figma,
          Excalidraw); what the shape stands for after it */}
      {details}
    </aside>
  );
}

/** Locked, or the label of a locked shape or connector. */
function isLockedIn(elements: Map<string, MavisElement>, el: MavisElement): boolean {
  if (el.isLocked) return true;
  const containerId = el.type === 'text' ? (el as TextElement).containerId : null;
  return !!containerId && !!elements.get(containerId)?.isLocked;
}

/** A shape's label, if it has one. */
function labelOfShape(el: MavisElement): TextElement | undefined {
  const elements = useElementsStore.getState().elements;
  for (const b of el.boundElements ?? []) {
    const t = b.type === 'text' ? elements.get(b.id) : undefined;
    if (t && !t.isDeleted && t.type === 'text') return t as TextElement;
  }
  return undefined;
}

// ─── Sub-components ────────────────────────────────────────────

/**
 * A field that applies what's typed on Enter or when it's left, not on every
 * keystroke (Figma, Miro): checked first (`parse`), and anything that isn't
 * a value goes back to what it was. Enter and Escape give the keyboard back
 * to the canvas, so Delete or Ctrl+Z act on the drawing again.
 */
function CommitField({
  value,
  parse,
  onCommit,
  ...input
}: {
  value: string;
  parse: (raw: string) => string | null;
  onCommit: (value: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState<string | null>(null);
  // What's typed, for the handlers in the same event (Enter, then blur)
  const typed = useRef<string | null>(null);
  const commit = () => {
    const raw = typed.current;
    typed.current = null;
    setDraft(null);
    if (raw === null) return;
    const parsed = parse(raw);
    if (parsed !== null && parsed !== value) onCommit(parsed);
  };
  return (
    <input
      type="text"
      {...input}
      value={draft ?? value}
      onChange={(e) => {
        typed.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          typed.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <span className="text-[11px] font-medium text-ui-subtle">{label}</span>
      {children}
    </div>
  );
}

function ColorPicker({
  label,
  colors,
  role,
  value,
  onChange,
}: {
  label: string;
  colors: Swatch[];
  /** What the colour is for: the board look shows each palette colour its own way. */
  role: 'stroke' | 'fill';
  /** null: the selection's colours differ */
  value: string | null;
  onChange: (color: string) => void;
}) {
  const dark = useThemeStore((s) => s.theme === 'dark');
  const canvasStyle = useCanvasStyleStore((s) => s.style);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {colors.map(({ value: color, name }) => (
          <button
            key={color}
            className={`mavis-color h-6 w-6 rounded-md border transition-transform duration-100 hover:scale-110 ${
              value === color ? 'border-ui-accent ring-2 ring-ui-accent/30' : 'border-black/10'
            }`}
            // As the canvas draws it for you; what's stored is the palette's colour
            style={{ backgroundColor: styleColor(color, role, canvasStyle) }}
            onClick={() => onChange(color)}
            title={name}
            aria-label={`${label}: ${name}`}
            aria-pressed={value === color}
          />
        ))}
        <button
          className={`h-6 w-6 rounded-md border transition-transform duration-100 hover:scale-110 ${
            value === 'transparent'
              ? 'border-ui-accent ring-2 ring-ui-accent/30'
              : 'border-ui-border'
          }`}
          style={{
            background:
              'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%)',
            backgroundSize: '6px 6px',
            backgroundPosition: '0 0, 3px 3px',
          }}
          onClick={() => onChange('transparent')}
          title="Transparent"
          aria-label={`${label}: transparent`}
          aria-pressed={value === 'transparent'}
        />
      </div>
      <div className="flex gap-1 items-center">
        {/* The colour as stored, beside its code: the swatches above show
            colours as the board does (inverted on the dark one) */}
        <input
          type="color"
          value={value === null || value === 'transparent' ? '#ffffff' : value}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-6 cursor-pointer border-0 p-0"
          aria-label={`${label}: pick any`}
          title={
            dark ? 'The colour as stored; the dark board shows it inverted' : 'Pick any colour'
          }
        />
        <CommitField
          value={value ?? ''}
          parse={parseColour}
          onCommit={onChange}
          className="min-w-0 flex-1 text-xs border border-ui-border rounded px-1 py-0.5"
          placeholder={value === null ? 'Mixed' : '#hex'}
          aria-label={`${label} (hex)`}
          spellCheck={false}
        />
      </div>
    </div>
  );
}

function AlignButton({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className="ui-btn ui-btn-secondary ui-btn-sm flex items-center justify-center"
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      {icon}
    </button>
  );
}
