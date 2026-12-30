import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Bold,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Eraser,
  Link2,
  LockOpen,
  SlidersHorizontal,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from 'lucide-react';
import type {
  FontFamily,
  LinearElement,
  MavisElement,
  RoutingMode,
  TextElement,
} from '@mavisdraw/types';
import { isTable, LINK_BADGE } from '@mavisdraw/math';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useToolStore } from '../../stores/toolStore';
import { useUIStore } from '../../stores/uiStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { styleColor } from '../../editor/canvasStyle';
import * as actions from '../../editor/actions';
import { isNote } from '../../editor/notes';
import {
  applyFont,
  commonFormat,
  formatTexts,
  highlightTexts,
  inkChange,
  isNameText,
  setAutoWidth,
  textsOf,
} from '../../editor/textFormat';
import {
  applyStyle,
  BACKGROUND_COLORS,
  common,
  FILLABLE,
  fillChange,
  HIGHLIGHT_COLORS,
  STROKE_COLORS,
} from '../../editor/styleChanges';
import {
  cellTargets,
  mergedAmong,
  pickedIn,
  pickedTexts,
  sharedFill,
  type PickedCells,
} from '../../editor/cells';
import { clearPicked, mergePicked, removePicked, splitPicked } from '../../editor/tableEdits';
import { useCellStore } from '../../stores/cellStore';
import LinkPicker from '../links/LinkPicker';
import { connectorSpot, setLink } from '../../editor/links';
import { shortcut } from '../../utils/platform';
import { getCanvasController } from '../canvas/canvasController';
import { getVisualBounds, labelsBeside, unionVisualBounds } from '../canvas/HitTesting';
import IconButton from '../ui/IconButton';
import Select from '../ui/Select';
import ColorPicker, { Swatches } from './ColorPicker';
import { selectionStyleKey } from './StylePanel';
import { placeBar, watchOverCanvas } from './placeToolbar';
import { FormatButtons } from './TextFormatBar';
import CommitField from './CommitField';
import ShapeChooser, { ShapeGlyph } from './ShapeChooser';
import {
  ArrangeButtons,
  ArrowheadIcon,
  Arrowheads,
  Choice,
  FONT_FAMILIES,
  LabelSides,
  ROUTING_MODES,
  StrokeStyles,
  StrokeWidths,
  StyleIcon,
  TextAligns,
  VerticalAligns,
} from './styleControls';
import { drawAs, PATTERN_SHAPES } from '../../editor/drawnAs';
import { canLabelBeside, commonLabelSide, setLabelSide } from '../../editor/labelSide';
import { commonShape } from '../../editor/shapeChoice';
import { parseFontSize } from '../../utils/styleInput';

const isConnector = (el: MavisElement): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';

/** What can be open from the toolbar. */
type Opens = 'arrange' | 'shape' | 'fill' | 'stroke' | 'heads' | 'size' | 'text';

const SIZES = [
  { value: 14, label: 'Small' },
  { value: 20, label: 'Medium' },
  { value: 28, label: 'Large' },
  { value: 36, label: 'Extra large' },
  { value: 48, label: 'Huge' },
  { value: 72, label: 'Title' },
];

/** Pressing a button here leaves the keyboard with the canvas (Delete, arrows). */
const keepFocus = (e: React.MouseEvent) => {
  if ((e.target as HTMLElement).closest('button')) e.preventDefault();
};

/** A selection's box on the screen with its connectors' link badges, which stand off the line. */
function withBadges(
  box: { x: number; y: number; width: number; height: number },
  connectors: LinearElement[],
  elements: ReadonlyMap<string, MavisElement>,
) {
  const { zoom, scrollX, scrollY } = useViewportStore.getState();
  let [left, top, right, bottom] = [box.x, box.y, box.x + box.width, box.y + box.height];
  for (const el of connectors) {
    if (!el.link) continue;
    const spot = connectorSpot(el, elements);
    const x = spot.x * zoom + scrollX + spot.dx;
    const y = spot.y * zoom + scrollY + spot.dy;
    const half = LINK_BADGE.size / 2;
    left = Math.min(left, x - half);
    top = Math.min(top, y - half);
    right = Math.max(right, x + half);
    bottom = Math.max(bottom, y + half);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** What the bin does while cells are picked: their row or column goes, or just their words. */
function clearing({ whole, rows, columns, cells }: PickedCells): string {
  if (!whole) return cells.length > 1 ? 'Clear cells' : 'Clear cell';
  const count = whole === 'row' ? rows.length : columns.length;
  return count > 1 ? `Delete ${count} ${whole}s` : `Delete ${whole}`;
}

/** One cell of those picked; or, for one that is merged, its cells apart again. */
function MergeButton({ cells }: { cells: PickedCells }) {
  const merge = cells.cells.length > 1;
  return (
    <IconButton
      label={merge ? 'Merge cells' : 'Split merged cells'}
      icon={merge ? TableCellsMerge : TableCellsSplit}
      tipSide="top"
      onClick={() => (merge ? mergePicked(cells) : splitPicked(cells))}
    />
  );
}

/**
 * The few changes people make most, right by what's selected (Miro,
 * FigJam): what it's drawn as, colours, lines, a connector's route and heads,
 * text, lining several up, delete. The rest is one
 * click away, in the style panel and the menu. It keeps clear of the
 * selection and its handles, and is gone while something is being dragged.
 */
export default function SelectionToolbar({
  canvasRef,
  onMore,
}: {
  canvasRef: RefObject<HTMLElement | null>;
  /** Opens the selection's menu, at a point relative to the canvas. */
  onMore: (x: number, y: number) => void;
}) {
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const settled = useSelectionStore((s) => s.settledSelectedIds);
  const tool = useToolStore((s) => s.activeTool);
  const styleKey = useElementsStore((s) => selectionStyleKey(s.elements, selectedIds));
  const panelOpen = useUIStore((s) => s.showStylePanel);
  const canvasStyle = useCanvasStyleStore((s) => s.style);
  const pickedInTable = useCellStore((s) => s.picked);
  const [picking, setPicking] = useState<Opens | null>(null);
  const [pressing, setPressing] = useState(false);
  const linkEditorFor = useUIStore((s) => s.linkEditorFor);
  const link = useElementsStore((s) =>
    selectedIds.size === 1 ? s.elements.get(Array.from(selectedIds)[0])?.link : undefined,
  );
  // The link box is for one shape: with another selected, it's done
  const linking =
    linkEditorFor !== null && selectedIds.size === 1 && selectedIds.has(linkEditorFor);
  useEffect(() => {
    if (linkEditorFor !== null && !linking) useUIStore.getState().setLinkEditorFor(null);
  }, [linkEditorFor, linking]);
  const ref = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => {
    const { elements } = useElementsStore.getState();
    return Array.from(selectedIds)
      .map((id) => elements.get(id))
      .filter((el): el is MavisElement => !!el && !el.isDeleted);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- styleKey: what it shows changed
  }, [selectedIds, styleKey]);

  // Another selection: whatever was being picked was for the last one
  const [pickingFor, setPickingFor] = useState(selectedIds);
  if (pickingFor !== selectedIds) {
    setPickingFor(selectedIds);
    setPicking(null);
  }

  // Out of the way while the pointer is down on the canvas (a drag, a resize)
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'CANVAS') {
        setPressing(true);
        setPicking(null);
      }
    };
    const up = () => setPressing(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const shown = selected.length > 0 && settled.size > 0 && tool === 'select' && !pressing;

  // Follows the selection and the view without rendering again
  useLayoutEffect(() => {
    if (!shown) return;
    let frame: number | null = null;
    const place = () => {
      frame = null;
      const bar = ref.current;
      const canvas = canvasRef.current;
      if (!bar || !canvas) return;
      const { elements } = useElementsStore.getState();
      const live = Array.from(useSelectionStore.getState().selectedIds)
        .map((id) => elements.get(id))
        .filter((el): el is MavisElement => !!el && !el.isDeleted);
      const bounds = unionVisualBounds([...live, ...labelsBeside(live, (id) => elements.get(id))]);
      const { zoom, scrollX, scrollY } = useViewportStore.getState();
      const onScreen = (b: { x: number; y: number; width: number; height: number }) => ({
        x: b.x * zoom + scrollX,
        y: b.y * zoom + scrollY,
        width: b.width * zoom,
        height: b.height * zoom,
      });
      const box = bounds && onScreen(bounds);
      if (!box) {
        bar.style.visibility = 'hidden';
        return;
      }
      placeBar(
        bar,
        canvas,
        withBadges(box, live.filter(isConnector), elements),
        live.every(isConnector) ? 'near' : 'handles',
        // On a short arrow, off the shapes it joins
        live.length === 1 && isConnector(live[0])
          ? [live[0].startBinding, live[0].endBinding].flatMap((end) => {
              const shape = end && elements.get(end.elementId);
              return shape && !shape.isDeleted ? [onScreen(getVisualBounds(shape))] : [];
            })
          : [],
      );
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(place);
    };
    place();
    const stops = [
      watchOverCanvas(schedule),
      useViewportStore.subscribe(schedule),
      useElementsStore.subscribe((s, prev) => {
        if (s.elements !== prev.elements) schedule();
      }),
    ];
    const observer = new ResizeObserver(schedule);
    if (canvasRef.current) observer.observe(canvasRef.current);
    if (ref.current) {
      observer.observe(ref.current);
      // What's open from it is placed as it opens, and as it changes size
      const popover = ref.current.querySelector('[data-popover]');
      if (popover) observer.observe(popover);
    }
    return () => {
      stops.forEach((stop) => stop());
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [shown, selectedIds, canvasRef, picking, linking]);

  // Escape, or a press elsewhere, puts the palette (or the link box) away
  useEffect(() => {
    if (!picking && !linking) return;
    const close = () => {
      setPicking(null);
      if (linking) useUIStore.getState().setLinkEditorFor(null);
    };
    const onDown = (e: PointerEvent) => {
      const bar = ref.current;
      // (A dropdown's list is drawn over everything, not in the bar it belongs to)
      const list = (e.target as Element).closest?.('[role="listbox"]')?.id;
      if (list && bar?.querySelector(`[aria-controls="${CSS.escape(list)}"]`)) return;
      if (!bar?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      // (In its text, Escape is the link box's: it leaves the link as it was)
      if (e.key !== 'Escape') return;
      if (linking && (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      // Nor while a dropdown is open in it: that closes first
      if (ref.current?.querySelector('[data-popover] [role="combobox"][aria-expanded="true"]')) {
        return;
      }
      e.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [picking, linking]);

  if (!shown) return null;

  // A table's cells are picked: what's changed is them, not the table
  const [only] = selected;
  const cells = selected.length === 1 && isTable(only) ? pickedIn(only, pickedInTable) : null;
  const undoKey = (what: string) =>
    [
      what,
      Array.from(selectedIds).sort().join(','),
      ...(cells ? [cells.rows.join(), cells.columns.join()] : []),
    ].join(':');
  const locked = selected.every((el) => el.isLocked);
  const { elements } = useElementsStore.getState();
  const fillable: MavisElement[] = cells
    ? pickedTexts(cells)
    : selected.filter((el) => FILLABLE.has(el.type));
  // A sticky note has no outline to colour, and sizes its words itself
  const inked = selected.filter((el) => el.type !== 'image' && !isNote(el));
  const connectors = selected.filter(isConnector);
  const texts = selected.flatMap((el): TextElement[] => {
    if (el.type === 'text') return [el];
    if (isNote(el)) return [];
    if (isTable(el)) return cellTargets(el);
    return el.boundElements
      .map((b) => elements.get(b.id))
      .filter((t): t is TextElement => t?.type === 'text' && !t.isDeleted);
  });
  const linkable = selected.length === 1 ? selected[0] : null;
  const onlyText = selected.every((el) => el.type === 'text');
  const onlyNotes = selected.every(isNote);
  const fillName = onlyNotes ? 'Note colour' : cells ? 'Cell colour' : 'Fill colour';
  const strokeName = onlyText ? 'Text colour' : 'Line colour';
  const fill = cells
    ? sharedFill(cells)
    : common(fillable, (el) => (el.fillStyle === 'none' ? 'none' : el.backgroundColor));
  const stroke = common(inked, (el) => el.strokeColor);
  const route = common(connectors, (el) => (el.autoRoute ? 'auto' : el.routingMode));
  const size = common(texts, (t) => t.fontSize);
  const shapeable = selected.every((el) => PATTERN_SHAPES.has(el.type) && !isNote(el));
  const labelSide = shapeable ? commonLabelSide(selected) : null;
  // Lines with a width and a style: outlines and connectors, not words
  const lined = inked.filter((el) => el.type !== 'text');
  const heads = connectors.filter((el) => el.type === 'arrow');
  const startHead = common(heads, (el) => el.startArrowhead);
  const endHead = common(heads, (el) => el.endArrowhead);
  const labels = texts.filter((t) => t.containerId);
  // (A note's words too: their size is its own, not how they're written)
  const written = textsOf(selected);
  const look = commonFormat(written);
  // A name's place, size and font are those of what it's the name of
  const placed = written.filter((t) => !isNameText(t));
  // (Cells can be lined up before anything's in them)
  const styled = cells ? texts : placed;
  const coloured = cells ? texts : written;

  const togglePalette = (which: Opens) => {
    useUIStore.getState().setLinkEditorFor(null);
    setPicking((p) => (p === which ? null : which));
  };

  const setRoute = (choice: RoutingMode | 'auto') =>
    applyStyle(
      connectors,
      (el) => {
        const { points } = el as LinearElement;
        // Auto routes them itself: any bends of their own go
        const change: Partial<LinearElement> =
          choice === 'auto'
            ? {
                autoRoute: true,
                ...(points.length > 2 ? { points: [points[0], points[points.length - 1]] } : {}),
              }
            : { routingMode: choice, autoRoute: false };
        return change as Partial<MavisElement>;
      },
      choice === 'auto'
        ? { autoRoute: true, routingMode: 'straight' }
        : { routingMode: choice, autoRoute: false },
      undoKey(`route-${choice}`),
    );

  const setHeads = (change: Partial<LinearElement>) =>
    applyStyle(
      heads,
      () => change as Partial<MavisElement>,
      change as Record<string, unknown>,
      undoKey(`heads-${Object.keys(change).join()}`),
    );
  const swapHeads = () =>
    applyStyle(
      heads,
      (el) => {
        const { startArrowhead, endArrowhead } = el as LinearElement;
        return {
          startArrowhead: endArrowhead,
          endArrowhead: startArrowhead,
        } as Partial<MavisElement>;
      },
      {},
      // Each swap is an undo step of its own
      undoKey(`swap-heads-${startHead}-${endHead}`),
    );
  const setSize = (fontSize: number) => applyFont(texts, { fontSize }, undoKey('fontSize'));
  const setText = (change: Partial<TextElement>, remembered: Record<string, unknown>) =>
    applyStyle(
      styled,
      () => change as Partial<MavisElement>,
      remembered,
      undoKey(`text-${Object.keys(change).join()}`),
    );

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Selection"
      data-testid="selection-toolbar"
      // (On a phone it wraps when it needs to)
      className="ui-island ui-chrome absolute left-0 top-0 z-20 flex items-center gap-0.5 p-1 will-change-transform max-sm:max-w-[calc(100vw-1rem)] max-sm:flex-wrap max-sm:gap-x-0"
      style={{ visibility: 'hidden' }}
      onMouseDown={keepFocus}
    >
      {selected.length === 1 && selected[0].type === 'portal' && (
        // (A double-click opens it too, which nobody can see)
        <button
          type="button"
          className="ui-btn ui-btn-ghost ui-btn-sm gap-1 text-ui-accent hover:text-ui-accent-hover"
          onClick={() => getCanvasController()?.openPortal?.(selected[0].id)}
        >
          Open
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      )}
      {locked ? (
        <button
          type="button"
          className="ui-btn ui-btn-ghost ui-btn-sm gap-1.5"
          onClick={() => actions.toggleLock()}
        >
          <LockOpen size={15} aria-hidden="true" />
          Unlock
        </button>
      ) : (
        <>
          {selected.length > 1 && (
            <MenuButton
              label="Arrange"
              open={picking === 'arrange'}
              onClick={() => togglePalette('arrange')}
            >
              <StyleIcon name="left" />
            </MenuButton>
          )}
          {shapeable && (
            <MenuButton
              label="Change shape"
              open={picking === 'shape'}
              onClick={() => togglePalette('shape')}
            >
              <ShapeGlyph
                choice={commonShape(selected)}
                width={24}
                height={18}
                color="currentColor"
              />
            </MenuButton>
          )}
          {fillable.length > 0 && (
            <SwatchButton
              label={fillName}
              open={picking === 'fill'}
              onPaper={onlyNotes}
              color={
                fill === null
                  ? null
                  : fill === 'none'
                    ? 'transparent'
                    : styleColor(fill, 'fill', canvasStyle)
              }
              onClick={() => togglePalette('fill')}
            />
          )}
          {inked.length > 0 && (
            <SwatchButton
              label={strokeName}
              open={picking === 'stroke'}
              ring={!onlyText}
              color={stroke === null ? null : styleColor(stroke, 'stroke', canvasStyle)}
              onClick={() => togglePalette('stroke')}
            />
          )}
          {heads.length > 0 && heads.length === selected.length && (
            <MenuButton
              label="Arrowheads"
              open={picking === 'heads'}
              onClick={() => togglePalette('heads')}
            >
              <span className="flex items-center">
                <ArrowheadIcon kind={startHead ?? 'none'} end="start" width={20} />
                <span className="-ml-0.5">
                  <ArrowheadIcon kind={endHead ?? 'none'} end="end" width={20} />
                </span>
              </span>
            </MenuButton>
          )}
          {connectors.length > 0 && connectors.length === selected.length && (
            <Select
              label="Route"
              size="sm"
              className="w-24 border-transparent shadow-none"
              value={route ?? ('' as RoutingMode)}
              placeholder="Mixed"
              options={ROUTING_MODES}
              onChange={setRoute}
            />
          )}
          {texts.length > 0 && (
            <MenuButton
              label="Text size"
              open={picking === 'size'}
              onClick={() => togglePalette('size')}
            >
              <span className="min-w-5 text-center text-[13px] font-medium tabular-nums">
                {size === null ? '–' : Math.round(size)}
              </span>
            </MenuButton>
          )}
        </>
      )}
      {!locked && coloured.length > 0 && (
        <IconButton
          label="Text format"
          icon={Bold}
          tipSide="top"
          aria-expanded={picking === 'text'}
          className={Object.values(look).some(Boolean) ? 'text-ui-accent' : ''}
          onClick={() => togglePalette('text')}
        />
      )}
      {!locked && cells && (cells.cells.length > 1 || mergedAmong(cells)) && (
        <MergeButton cells={cells} />
      )}
      {!locked && linkable && (
        <IconButton
          label={link ? 'Edit link' : 'Add link'}
          shortcut={shortcut('Mod+Alt+K')}
          icon={Link2}
          tipSide="top"
          aria-expanded={linking}
          className={link ? 'text-ui-accent' : ''}
          onClick={() => {
            setPicking(null);
            useUIStore.getState().setLinkEditorFor(linking ? null : linkable.id);
          }}
        />
      )}
      <span className="mx-0.5 h-5 w-px bg-ui-border" aria-hidden="true" />
      {!locked && (
        <IconButton
          label="All styles"
          icon={SlidersHorizontal}
          pressed={panelOpen}
          tipSide="top"
          onClick={() => useUIStore.getState().toggleStylePanel()}
        />
      )}
      {!locked && (
        <IconButton
          label={cells ? clearing(cells) : 'Delete'}
          icon={cells && !cells.whole ? Eraser : Trash2}
          tipSide="top"
          onClick={() => {
            if (!cells) actions.deleteSelection();
            else if (cells.whole) removePicked(cells, cells.whole);
            else clearPicked(cells);
          }}
        />
      )}
      <IconButton
        label="More actions"
        icon={Ellipsis}
        tipSide="top"
        aria-haspopup="menu"
        onClick={(e) => {
          const button = e.currentTarget.getBoundingClientRect();
          const canvas = canvasRef.current?.getBoundingClientRect();
          if (canvas) onMore(button.left - canvas.left, button.bottom - canvas.top + 6);
        }}
      />

      {linking && linkable && !locked && (
        <Popover className="w-72 p-2">
          <LinkPicker
            key={linkable.id}
            link={link}
            on={linkable.id}
            onPick={(next) => setLink(linkable.id, next)}
            onClose={() => useUIStore.getState().setLinkEditorFor(null)}
          />
        </Popover>
      )}
      {picking === 'arrange' && (
        <Popover className="w-40 p-2" testId="selection-arrange">
          <ArrangeButtons count={selected.length} />
        </Popover>
      )}
      {picking === 'shape' && (
        <Popover className="w-64 p-2" testId="selection-shape">
          <ShapeChooser
            value={commonShape(selected)}
            onChoose={(choice) => {
              drawAs(selected, choice);
              setPicking(null);
            }}
          />
        </Popover>
      )}
      {picking === 'heads' && (
        <Popover className="w-52 p-2.5" testId="selection-heads">
          <Field label="Start">
            <Arrowheads
              end="start"
              value={startHead}
              onPick={(head) => setHeads({ startArrowhead: head })}
            />
          </Field>
          <Field label="End">
            <Arrowheads
              end="end"
              value={endHead}
              onPick={(head) => setHeads({ endArrowhead: head })}
            />
          </Field>
          <button
            type="button"
            className="ui-btn ui-btn-ghost ui-btn-sm mt-1.5 w-full justify-center"
            onClick={swapHeads}
          >
            Swap ends
          </button>
        </Popover>
      )}
      {picking === 'size' && (
        <Popover className="w-36 p-1.5" testId="selection-size">
          <CommitField
            inputMode="numeric"
            className="ui-input mb-1 h-7 rounded-md px-2 text-xs"
            aria-label="Text size in pixels"
            value={size === null ? '' : String(Math.round(size))}
            placeholder="Mixed"
            parse={parseFontSize}
            onCommit={(value) => setSize(Number(value))}
          />
          {SIZES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={size === s.value}
              onClick={() => {
                setSize(s.value);
                setPicking(null);
              }}
              className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-xs ${
                size === s.value
                  ? 'bg-ui-accent-soft text-ui-accent'
                  : 'text-ui-fg hover:bg-ui-hover'
              }`}
            >
              {s.label}
              <span className="tabular-nums text-ui-subtle">{s.value}</span>
            </button>
          ))}
        </Popover>
      )}
      {picking === 'text' && coloured.length > 0 && !locked && (
        <Popover className="w-64 p-2" testId="text-format-popover">
          {written.length > 0 && (
            <FormatButtons
              value={look}
              oneLine={placed.length === 0}
              onPick={(format) => formatTexts(format, written)}
            />
          )}
          {shapeable && selected.every(canLabelBeside) && (
            <div className="mt-1.5">
              <LabelSides
                value={labelSide}
                onPick={(side) => setLabelSide(selected, side, undoKey('labelSide'))}
              />
            </div>
          )}
          {styled.length > 0 && !labelSide && (
            <div className="mt-1.5 flex flex-wrap gap-2">
              <TextAligns
                value={common(styled, (t) => t.textAlign)}
                onPick={(textAlign) => setText({ textAlign }, { textAlign })}
              />
              {labels.length > 0 && labels.length === texts.length && connectors.length === 0 && (
                <VerticalAligns
                  value={common(styled, (t) => t.verticalAlign)}
                  onPick={(verticalAlign) => setText({ verticalAlign }, { verticalAlign })}
                />
              )}
            </div>
          )}
          {onlyText && (
            <Field label="Width">
              <div className="flex gap-1">
                <Choice
                  label="As wide as its words"
                  pressed={written.every((t) => t.autoResize !== false)}
                  onClick={() => setAutoWidth(written, true)}
                >
                  Auto
                </Choice>
                <Choice
                  label="Wraps at its own width"
                  pressed={written.every((t) => t.autoResize === false)}
                  onClick={() => setAutoWidth(written, false)}
                >
                  Wrap
                </Choice>
              </div>
            </Field>
          )}
          {/* Text on its own is coloured from the toolbar itself */}
          {!onlyText && (
            <Field label="Text colour">
              <ColorPicker
                label="Text colour"
                colors={STROKE_COLORS}
                role="stroke"
                value={common(coloured, (t) => t.strokeColor)}
                onPaper={onlyNotes}
                // Not the next shape's outline: only these words change
                onChange={(color) =>
                  applyStyle(
                    coloured,
                    (el) => inkChange(el, color),
                    {},
                    undoKey('text-strokeColor'),
                  )
                }
              />
            </Field>
          )}
          {written.length > 0 && (
            <Field label="Highlight">
              <Swatches
                label="Highlight"
                colors={HIGHLIGHT_COLORS}
                role="fill"
                value={look.highlight}
                onPaper={onlyNotes}
                none={{
                  name: 'None',
                  current: !look.highlight,
                  onPick: () => highlightTexts(null, written),
                }}
                onPick={(color) => highlightTexts(color, written)}
              />
            </Field>
          )}
          {styled.length > 0 && (
            <Field label="Font">
              <Select
                label="Font"
                size="sm"
                value={common(styled, (t) => t.fontFamily) ?? ('' as FontFamily)}
                placeholder="Mixed"
                options={FONT_FAMILIES}
                onChange={(fontFamily: FontFamily) =>
                  applyFont(styled, { fontFamily }, undoKey('fontFamily'))
                }
              />
            </Field>
          )}
        </Popover>
      )}
      {picking === 'fill' && (
        <Popover className="w-56 p-2.5" testId="selection-palette">
          <ColorPicker
            label={fillName}
            colors={BACKGROUND_COLORS}
            role="fill"
            value={common(fillable, (el) => el.backgroundColor)}
            onPaper={onlyNotes}
            onChange={(color) => {
              const { changesFor, remembered } = fillChange(color);
              applyStyle(fillable, changesFor, remembered, undoKey('backgroundColor'));
            }}
          />
        </Popover>
      )}
      {picking === 'stroke' && (
        <Popover className="w-56 p-2.5" testId="selection-palette">
          <ColorPicker
            label={strokeName}
            colors={STROKE_COLORS}
            role="stroke"
            value={stroke}
            onChange={(color) =>
              applyStyle(
                inked,
                (el) => inkChange(el, color),
                { strokeColor: color },
                undoKey('strokeColor'),
              )
            }
          />
          {lined.length > 0 && (
            <>
              <Field label="Width">
                <StrokeWidths
                  value={common(lined, (el) => el.strokeWidth)}
                  onPick={(strokeWidth) =>
                    applyStyle(
                      lined,
                      () => ({ strokeWidth }),
                      { strokeWidth },
                      undoKey('strokeWidth'),
                    )
                  }
                />
              </Field>
              <Field label="Style">
                <StrokeStyles
                  value={common(lined, (el) => el.strokeStyle)}
                  onPick={(strokeStyle) =>
                    applyStyle(
                      lined,
                      () => ({ strokeStyle }),
                      { strokeStyle },
                      undoKey('strokeStyle'),
                    )
                  }
                />
              </Field>
            </>
          )}
        </Popover>
      )}
    </div>
  );
}

/** What opens from the toolbar: placed by it, once it's there to measure. */
function Popover({
  className,
  testId,
  children,
}: {
  className: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-popover
      data-testid={testId}
      className={`ui-popover absolute overflow-y-auto ${className}`}
    >
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="mt-2 flex flex-col gap-1 first:mt-0">
      <span className="text-[11px] font-medium text-ui-subtle">{label}</span>
      {children}
    </div>
  );
}

/** A toolbar button that opens something, showing what's chosen now. */
function MenuButton({
  label,
  open,
  onClick,
  children,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      data-tip={open ? undefined : label}
      data-tip-side="top"
      onClick={onClick}
      className="ui-icon-btn w-auto gap-0.5 px-1.5"
    >
      {children}
      <ChevronDown size={12} aria-hidden="true" />
    </button>
  );
}

const CHECKER = 'repeating-conic-gradient(#c4c7cf 0% 25%, #fff 0% 50%) 50% / 8px 8px';
const MIXED = 'conic-gradient(#ffc9c9, #ffec99, #b2f2bb, #a5d8ff, #d0bfff, #ffc9c9)';

/** A colour as it is now, that opens its palette. Null: the selection differs. */
function SwatchButton({
  label,
  color,
  onPaper = false,
  ring = false,
  open,
  onClick,
}: {
  label: string;
  color: string | null;
  onPaper?: boolean;
  /** An outline's colour: a ring rather than a dot */
  ring?: boolean;
  open: boolean;
  onClick: () => void;
}) {
  const background = color === null ? MIXED : color === 'transparent' ? CHECKER : color;
  return (
    <MenuButton label={label} open={open} onClick={onClick}>
      <span
        aria-hidden="true"
        className={`${onPaper ? '' : 'mavis-color'} flex size-[18px] items-center justify-center rounded-full ring-1 ring-inset ring-black/15`}
        style={{ background }}
      >
        {ring && <span className="size-2 rounded-full bg-ui-surface" />}
      </span>
    </MenuButton>
  );
}
