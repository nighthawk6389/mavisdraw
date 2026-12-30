import React, { useCallback, useMemo } from 'react';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useUIStore } from '../../stores/uiStore';
import { useToolStore, type Tool } from '../../stores/toolStore';
import { useStylePrefs } from '../../stores/stylePrefsStore';
import * as actions from '../../editor/actions';
import {
  applyStyle,
  BACKGROUND_COLORS,
  DEFAULT_FILL,
  FILLABLE,
  fillChange,
  STROKE_COLORS,
} from '../../editor/styleChanges';
import ColorPicker from './ColorPicker';
import CommitField from './CommitField';
import IconPicker from './IconPicker';
import PatternPicker from './PatternPicker';
import TableLook from './TableLook';
import { drawAs, PATTERN_SHAPES } from '../../editor/drawnAs';
import { canLabelBeside, commonLabelSide, setLabelSide } from '../../editor/labelSide';
import { commonShape } from '../../editor/shapeChoice';
import { cellTargets, pickedIn, pickedTexts } from '../../editor/cells';
import { titlesOffered, toggleHeader } from '../../editor/tableEdits';
import { useCellStore } from '../../stores/cellStore';
import { BOX_CORNER, hasName, isTable, titleCount } from '@mavisdraw/math';
import { Choice } from './styleControls';
import { isNote } from '../../editor/notes';
import {
  applyFont,
  commonFormat,
  formatTexts,
  inkChange,
  textsOf,
} from '../../editor/textFormat';
import { FormatButtons } from './TextFormatBar';
import {
  ArrangeButtons,
  Arrowheads,
  FONT_FAMILIES,
  LabelSides,
  ROUTING_MODES,
  StrokeStyles,
  StrokeWidths,
  TextAligns,
  VerticalAligns,
} from './styleControls';
import type {
  MavisElement,
  FillStyle,
  FontFamily,
  TextElement,
  LinearElement,
  RoutingMode,
  ElementType,
  RectangleElement,
} from '@mavisdraw/types';
import Select from '../ui/Select';
import { parseFontSize } from '../../utils/styleInput';
import { sizeToFitLabel } from '../../stores/elementBindings';
import { CloseButton, SectionTitle } from '../ui/Panel';
import { useNarrow } from '../../hooks/useNarrow';


/** What each drawing tool makes: with one active and nothing selected, the panel sets its style. */
const DRAWING_TYPES: Partial<Record<Tool, ElementType>> = {
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  cylinder: 'cylinder',
  queue: 'queue',
  shape: 'rectangle',
  line: 'line',
  arrow: 'arrow',
  freedraw: 'freedraw',
  text: 'text',
  portal: 'portal',
  frame: 'frame',
};

const FILL_STYLES: { value: FillStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'solid', label: 'Solid' },
  { value: 'hachure', label: 'Hachure' },
  { value: 'cross-hatch', label: 'Cross' },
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
  const activeTool = useToolStore((s) => s.activeTool);
  const renderMode = useUIStore((s) => s.renderMode);
  const prefs = useStylePrefs((s) => s.prefs);
  const pickedInTable = useCellStore((s) => s.picked);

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

  const table = targets.length === 1 && isTable(targets[0]) ? targets[0] : null;
  // Cells picked in a table: colours and text are theirs
  const cells = useMemo(() => table && pickedIn(table, pickedInTable), [table, pickedInTable]);
  const tables = useMemo(() => (targets.every(isTable) ? targets.filter(isTable) : []), [targets]);
  const fillTargets = useMemo(
    (): MavisElement[] => (cells ? pickedTexts(cells) : targets),
    [cells, targets],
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
  const selectionKey = useMemo(
    () =>
      [
        Array.from(selectedIds).sort().join(','),
        ...(cells ? [cells.rows.join(), cells.columns.join()] : []),
      ].join(':'),
    [selectedIds, cells],
  );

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
      if (preview) {
        useStylePrefs.getState().remember(remembered);
        return;
      }
      applyStyle(
        elements,
        changesFor,
        remembered,
        coalesce ? `${coalesce}:${selectionKey}` : `panel:${selectionKey}`,
      );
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
    (color: string) => {
      const { changesFor, remembered } = fillChange(color);
      applyEach(fillTargets, changesFor, remembered, 'backgroundColor');
    },
    [applyEach, fillTargets],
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

  // Text styling applies to selected text and to labels inside selected shapes
  const textTargets = useMemo(() => {
    const elements = useElementsStore.getState().elements;
    const result: TextElement[] = [];
    const seen = new Set<string>();
    for (const el of targets) {
      const candidates: (MavisElement | undefined)[] = isTable(el)
        ? cellTargets(el)
        : el.type === 'text'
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- styleKey covers the labels too, `cells` a table's
  }, [targets, styleKey, cells]);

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

  /** A font, or a size of it, with the room it takes. */
  const setFont = (font: Parameters<typeof applyFont>[1], coalesce?: string) =>
    preview
      ? useStylePrefs.getState().remember(font)
      : applyFont(textTargets, font, `${coalesce ?? 'panel'}:${selectionKey}`);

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
  // What nested systems and frames are called: as large as they're drawn, in
  // their own place, so only formats and a colour are for them
  const names = preview ? [] : textsOf(targets.filter(hasName));
  const inkedTexts = [...textTargets, ...names];
  const writtenTexts = inkedTexts.filter((t) => t.text?.trim());
  const hasShapeSelected = targets.some((el) => ICON_SHAPES.has(el.type));
  const hasLinearSelected = targets.some((el) => el.type === 'arrow' || el.type === 'line');
  // Only the controls that apply: fill for shapes, outline width and style
  // for what has an outline, roughness when hand-drawn
  const canFill = targets.some((el) => FILLABLE.has(el.type));
  const hasOutline = targets.some(
    (el) => el.type !== 'text' && el.type !== 'image' && !isNote(el),
  );
  const onlyNotes = targets.length > 0 && targets.every(isNote);
  // Shapes whose labels can go beside them (their labels are targets too)
  const labelled =
    preview || targets.some((el) => el.type !== 'text' && !canLabelBeside(el))
      ? []
      : targets.filter(canLabelBeside);
  const labelSide = commonLabelSide(labelled);
  // A sticky note's words are as large as they fit
  const sizesItself = onlyNotes;
  const onlyText = targets.every((el) => el.type === 'text');
  // (Frames are never sketched)
  const showRoughness =
    renderMode === 'sketchy' && hasOutline && !targets.every((el) => el.type === 'frame');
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
        className="ui-island pointer-events-auto flex min-h-0 w-60 animate-slide-in-right flex-col gap-3 max-sm:w-full overflow-y-auto p-3 [scrollbar-width:thin]"
      >
        <SectionTitle
        actions={
          <CloseButton
            label="Close style panel"
            onClick={() => useUIStore.getState().toggleStylePanel()}
          />
        }
      >
        Style
      </SectionTitle>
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
  const [firstFill] = fillTargets;
  const backgroundColor = fillTargets.some((el) => el.backgroundColor !== firstFill.backgroundColor)
    ? null
    : (firstFill?.backgroundColor ?? 'transparent');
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
      className="ui-island pointer-events-auto flex min-h-0 w-60 animate-slide-in-right flex-col gap-3.5 max-sm:w-full overflow-y-auto p-3 [scrollbar-width:thin]"
    >
      <SectionTitle
        actions={
          <CloseButton
            label="Close style panel"
            onClick={() => useUIStore.getState().toggleStylePanel()}
          />
        }
      >
        Style
      </SectionTitle>
      {preview && (
        <p data-testid="next-shape-style" className="-mt-2 text-xs text-ui-subtle">
          For the next {preview.type === 'freedraw' ? 'drawing' : preview.type} you draw
        </p>
      )}

      {/* Line up / space out: first when several things are selected */}
      {selectedElements.length >= 2 && (
        <Section label="Arrange">
          <ArrangeButtons count={selectedElements.length} />
        </Section>
      )}

      {/* What it is: a box, a database, a queue, a topic, a cache… */}
      {canPattern && (
        <Section label="Drawn as">
          <PatternPicker value={commonShape(targets)} onChange={(choice) => drawAs(targets, choice)} />
        </Section>
      )}

      {table && (
        <Section label="Titles">
          <div className="flex gap-1">
            {(['row', 'column'] as const).map((axis) => {
              const count = titlesOffered(table, axis, cells);
              const has = titleCount(table, axis);
              return (
                <Choice
                  key={axis}
                  label={count > 1 ? `First ${count} ${axis}s are titles` : `First ${axis} is titles`}
                  pressed={count > 1 ? has === count : has > 0}
                  onClick={() => toggleHeader(table, axis, count)}
                >
                  First {count > 1 ? `${count} ${axis}s` : axis}
                </Choice>
              );
            })}
          </div>
        </Section>
      )}

      {tables.length > 0 && (
        <Section label="Lines">
          <TableLook tables={tables} />
        </Section>
      )}

      {/* Square or rounded corners, for plain boxes (a pattern has its own outline) */}
      {targets.length > 0 &&
        targets.every((el) => el.type === 'rectangle' && !(el as RectangleElement).stencil) && (
        <Section label="Corners">
          <div className="flex gap-1">
            {(
              [
                ['Square', 0],
                ['Rounded', BOX_CORNER],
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
      {!onlyNotes && (
      <Section label={onlyText ? 'Text colour' : 'Stroke'}>
        <ColorPicker
          label={onlyText ? 'Text colour' : 'Stroke colour'}
          colors={STROKE_COLORS}
          role="stroke"
          value={strokeColor}
          onChange={(color) =>
            applyEach(
              targets,
              (el) => inkChange(el, color),
              { strokeColor: color },
              'strokeColor',
            )
          }
        />
      </Section>
      )}

      {canFill && (
        <>
      {/* Background Color */}
      <Section label={cells ? 'Cell background' : 'Background'}>
        <ColorPicker
          label="Background colour"
          colors={BACKGROUND_COLORS}
          role="fill"
          value={backgroundColor}
          onPaper={onlyNotes}
          onChange={setBackground}
        />
      </Section>

      {/* Fill Style (a table's cells are always filled flat) */}
      {!targets.every(isTable) && (
      <Section label="Fill style">
        <div className="grid grid-cols-4 gap-1">
          {FILL_STYLES.map((fs) => (
            <button
              key={fs.value}
              className={`h-7 rounded-md border px-0 text-xs font-medium transition-colors ${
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
      )}
        </>
      )}

      {hasOutline && (
        <>
      {/* Stroke Width */}
      <Section label="Stroke width">
        <StrokeWidths
          value={strokeWidth}
          onPick={(width) => applyToAll({ strokeWidth: width })}
        />
      </Section>

      {/* Stroke Style */}
      <Section label="Stroke style">
        <StrokeStyles
          value={strokeStyle}
          onPick={(style) => applyToAll({ strokeStyle: style })}
        />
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
          <Section label="Routing">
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
              ['Start arrowhead', 'startArrowhead', startHead],
              ['End arrowhead', 'endArrowhead', endHead],
            ] as const
          ).map(([title, key, current]) => (
            <Section key={key} label={title}>
              <Arrowheads
                end={key === 'startArrowhead' ? 'start' : 'end'}
                value={current}
                onPick={(head) => applyToLinear({ [key]: head })}
              />
            </Section>
          ))}
        </>
      )}

      {/* Font Controls */}
      {inkedTexts.length > 0 && (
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
                onPaper={onlyNotes}
                value={
                  inkedTexts.every((t) => t.strokeColor === inkedTexts[0].strokeColor)
                    ? inkedTexts[0].strokeColor
                    : null
                }
                // Not the next shape's outline: only these labels change
                onChange={(color) =>
                  applyEach(inkedTexts, (el) => inkChange(el, color), {}, 'labelColour')
                }
              />
            </Section>
          )}

          {/* Font Family */}
          {hasTextSelected && (
          <Section label="Font">
            <Select
              label="Font"
              size="sm"
              value={commonText('fontFamily') ?? textTargets[0]?.fontFamily ?? 'hand-drawn'}
              options={FONT_FAMILIES}
              onChange={(fontFamily: FontFamily) => setFont({ fontFamily })}
            />
          </Section>
          )}

          {/* Font Size */}
          {hasTextSelected && !sizesItself && (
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
              onCommit={(size) => setFont({ fontSize: Number(size) }, 'fontSize')}
            />
          </Section>
          )}

          {/* Bold, italic, lists: of words there are, not of the next text's */}
          {!preview && writtenTexts.length > 0 && (
            <Section label="Format">
              <FormatButtons
                inPanel
                oneLine={!hasTextSelected}
                value={commonFormat(writtenTexts)}
                onPick={(format) => formatTexts(format, writtenTexts)}
              />
            </Section>
          )}

          {/* Where a shape's label is. Beside it, that's how it's lined up too */}
          {labelled.length > 0 && (
            <Section label="Label">
              <LabelSides
                value={labelSide}
                onPick={(side) => setLabelSide(labelled, side, `label-side:${selectionKey}`)}
              />
            </Section>
          )}

          {/* Text Alignment */}
          {hasTextSelected && !labelSide && (
          <Section label="Alignment">
            <div className="text-xs text-ui-subtle mb-0.5">Horizontal</div>
            <TextAligns
              value={commonText('textAlign')}
              onPick={(textAlign) => applyToText({ textAlign })}
            />
            <div className="mb-0.5 mt-1 text-xs text-ui-subtle">Vertical</div>
            <VerticalAligns
              value={commonText('verticalAlign')}
              onPick={(verticalAlign) => applyToText({ verticalAlign })}
            />
          </Section>
          )}
        </>
      )}

      {/* Style first, where it's reached without scrolling (Figma,
          Excalidraw); what the shape stands for after it */}
      {details}
    </aside>
  );
}

// ─── Sub-components ────────────────────────────────────────────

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
