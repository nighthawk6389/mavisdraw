import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Bold,
  ChevronDown,
  Ellipsis,
  Link2,
  LockOpen,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { LinearElement, MavisElement, RoutingMode, TextElement } from '@mavisdraw/types';
import { LINK_BADGE } from '@mavisdraw/math';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useToolStore } from '../../stores/toolStore';
import { useUIStore } from '../../stores/uiStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { styleColor } from '../../editor/canvasStyle';
import * as actions from '../../editor/actions';
import { isNote } from '../../editor/notes';
import { applyFont, commonFormat, formatTexts, textsOf } from '../../editor/textFormat';
import {
  applyStyle,
  BACKGROUND_COLORS,
  common,
  FILLABLE,
  fillChange,
  STROKE_COLORS,
} from '../../editor/styleChanges';
import LinkPicker from '../links/LinkPicker';
import { connectorSpot, setLink } from '../../editor/links';
import { shortcut } from '../../utils/platform';
import { unionVisualBounds } from '../canvas/HitTesting';
import IconButton from '../ui/IconButton';
import Select from '../ui/Select';
import ColorPicker from './ColorPicker';
import { selectionStyleKey } from './StylePanel';
import { placeToolbar } from './placeToolbar';
import { FormatButtons } from './TextFormatBar';

const isConnector = (el: MavisElement): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';

const ROUTES: { value: RoutingMode | 'auto'; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'curved', label: 'Curved' },
  { value: 'elbow', label: 'Elbow' },
  { value: 'auto', label: 'Auto' },
];

const SIZES = [
  { value: '14', label: 'Small' },
  { value: '20', label: 'Medium' },
  { value: '28', label: 'Large' },
  { value: '36', label: 'Extra large' },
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

/**
 * The few changes people make most, right by what's selected (Miro,
 * FigJam): colours, a connector's route, text size, delete. The rest is one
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
  const [picking, setPicking] = useState<'fill' | 'stroke' | 'text' | null>(null);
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
      const bounds = unionVisualBounds(live);
      const { zoom, scrollX, scrollY } = useViewportStore.getState();
      const box = bounds && {
        x: bounds.x * zoom + scrollX,
        y: bounds.y * zoom + scrollY,
        width: bounds.width * zoom,
        height: bounds.height * zoom,
      };
      const at =
        box &&
        placeToolbar(
          withBadges(box, live.filter(isConnector), elements),
          { width: bar.offsetWidth, height: bar.offsetHeight },
          { width: canvas.clientWidth, height: canvas.clientHeight },
          live.every(isConnector) ? 'near' : 'handles',
        );
      bar.style.visibility = at ? 'visible' : 'hidden';
      if (!at) return;
      bar.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
      bar.dataset.side = at.side;
      // What opens from it may be wider than it is: how far that can reach
      bar.style.setProperty('--room', `${canvas.clientWidth - 8 - Math.round(at.x)}px`);
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(place);
    };
    place();
    const stops = [
      useViewportStore.subscribe(schedule),
      useElementsStore.subscribe((s, prev) => {
        if (s.elements !== prev.elements) schedule();
      }),
    ];
    const observer = new ResizeObserver(schedule);
    if (canvasRef.current) observer.observe(canvasRef.current);
    if (ref.current) observer.observe(ref.current);
    return () => {
      stops.forEach((stop) => stop());
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [shown, selectedIds, canvasRef]);

  // Escape, or a press elsewhere, puts the palette (or the link box) away
  useEffect(() => {
    if (!picking && !linking) return;
    const close = () => {
      setPicking(null);
      if (linking) useUIStore.getState().setLinkEditorFor(null);
    };
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      // (In its text, Escape is the link box's: it leaves the link as it was)
      if (e.key !== 'Escape' || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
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

  const undoKey = (what: string) => `${what}:${Array.from(selectedIds).sort().join(',')}`;
  const locked = selected.every((el) => el.isLocked);
  const { elements } = useElementsStore.getState();
  const fillable = selected.filter((el) => FILLABLE.has(el.type));
  // A sticky note has no outline to colour, and sizes its words itself
  const inked = selected.filter((el) => el.type !== 'image' && !isNote(el));
  const connectors = selected.filter(isConnector);
  const texts = selected.flatMap((el): TextElement[] => {
    if (el.type === 'text') return [el];
    if (isNote(el)) return [];
    return el.boundElements
      .map((b) => elements.get(b.id))
      .filter((t): t is TextElement => t?.type === 'text' && !t.isDeleted);
  });
  const linkable = selected.length === 1 ? selected[0] : null;
  const onlyText = selected.every((el) => el.type === 'text');
  const fillName = selected.every(isNote) ? 'Note colour' : 'Fill colour';
  const strokeName = onlyText ? 'Text colour' : 'Line colour';
  const fill = common(fillable, (el) => (el.fillStyle === 'none' ? 'none' : el.backgroundColor));
  const stroke = common(inked, (el) => el.strokeColor);
  const route = common(connectors, (el) => (el.autoRoute ? 'auto' : el.routingMode));
  const size = common(texts, (t) => t.fontSize);
  // (A note's words too: their size is its own, not how they're written)
  const written = textsOf(selected);
  const look = commonFormat(written);

  const togglePalette = (which: 'fill' | 'stroke' | 'text') => {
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

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Selection"
      data-testid="selection-toolbar"
      className="ui-island group absolute left-0 top-0 z-20 flex items-center gap-0.5 p-1 will-change-transform"
      style={{ visibility: 'hidden' }}
      onMouseDown={keepFocus}
    >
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
          {fillable.length > 0 && (
            <SwatchButton
              label={fillName}
              open={picking === 'fill'}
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
          {connectors.length > 0 && connectors.length === selected.length && (
            <Select
              label="Route"
              size="sm"
              className="w-24 border-transparent shadow-none"
              value={route ?? ('' as RoutingMode)}
              placeholder="Mixed"
              options={ROUTES}
              onChange={setRoute}
            />
          )}
          {texts.length > 0 && (
            <Select
              label="Text size"
              size="sm"
              className="w-24 border-transparent shadow-none max-sm:hidden"
              value={size === null ? '' : String(Math.round(size))}
              placeholder={size === null ? 'Mixed' : `${Math.round(size)} px`}
              options={SIZES}
              onChange={(value) =>
                applyFont(texts, { fontSize: Number(value) }, undoKey('fontSize'))
              }
            />
          )}
        </>
      )}
      {!locked && written.length > 0 && (
        <IconButton
          label="Text format"
          icon={Bold}
          tipSide="top"
          aria-expanded={picking === 'text'}
          className={Object.values(look).some(Boolean) ? 'text-ui-accent' : ''}
          onClick={() => togglePalette('text')}
        />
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
          label="Delete"
          icon={Trash2}
          tipSide="top"
          onClick={() => actions.deleteSelection()}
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
        <div className="ui-popover absolute left-[min(0px,calc(var(--room)-18rem))] w-72 p-2 group-data-[side=above]:bottom-full group-data-[side=below]:top-full group-data-[side=above]:mb-1.5 group-data-[side=below]:mt-1.5">
          <LinkPicker
            key={linkable.id}
            link={link}
            on={linkable.id}
            onPick={(next) => setLink(linkable.id, next)}
            onClose={() => useUIStore.getState().setLinkEditorFor(null)}
          />
        </div>
      )}
      {picking === 'text' && written.length > 0 && !locked && (
        <div
          className="ui-popover absolute left-[min(0px,calc(var(--room)-13.5rem))] p-1 group-data-[side=above]:bottom-full group-data-[side=below]:top-full group-data-[side=above]:mb-1.5 group-data-[side=below]:mt-1.5"
          data-testid="text-format-popover"
        >
          <FormatButtons value={look} onPick={(format) => formatTexts(format, written)} />
        </div>
      )}
      {(picking === 'fill' || picking === 'stroke') && (
        <div
          className="ui-popover absolute left-[min(0px,calc(var(--room)-14rem))] w-56 p-2.5 group-data-[side=above]:bottom-full group-data-[side=below]:top-full group-data-[side=above]:mb-1.5 group-data-[side=below]:mt-1.5"
          data-testid="selection-palette"
        >
          {picking === 'fill' ? (
            <ColorPicker
              label={fillName}
              colors={BACKGROUND_COLORS}
              role="fill"
              value={common(fillable, (el) => el.backgroundColor)}
              onChange={(color) => {
                const { changesFor, remembered } = fillChange(color);
                applyStyle(fillable, changesFor, remembered, undoKey('backgroundColor'));
              }}
            />
          ) : (
            <ColorPicker
              label={strokeName}
              colors={STROKE_COLORS}
              role="stroke"
              value={stroke}
              onChange={(color) =>
                applyStyle(
                  inked,
                  () => ({ strokeColor: color }),
                  { strokeColor: color },
                  undoKey('strokeColor'),
                )
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

const CHECKER = 'repeating-conic-gradient(#c4c7cf 0% 25%, #fff 0% 50%) 50% / 8px 8px';
const MIXED = 'conic-gradient(#ffc9c9, #ffec99, #b2f2bb, #a5d8ff, #d0bfff, #ffc9c9)';

/** A colour as it is now, that opens its palette. Null: the selection differs. */
function SwatchButton({
  label,
  color,
  ring = false,
  open,
  onClick,
}: {
  label: string;
  color: string | null;
  /** An outline's colour: a ring rather than a dot */
  ring?: boolean;
  open: boolean;
  onClick: () => void;
}) {
  const background = color === null ? MIXED : color === 'transparent' ? CHECKER : color;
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
      <span
        aria-hidden="true"
        className="mavis-color flex size-[18px] items-center justify-center rounded-full ring-1 ring-inset ring-black/15"
        style={{ background }}
      >
        {ring && <span className="size-2 rounded-full bg-ui-surface" />}
      </span>
      <ChevronDown size={12} aria-hidden="true" />
    </button>
  );
}
