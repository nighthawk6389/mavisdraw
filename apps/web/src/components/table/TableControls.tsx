import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { GripVertical, Plus } from 'lucide-react';
import type { TableElement } from '@mavisdraw/types';
import {
  fromCorner,
  isTable,
  onCanvas,
  tableLayout,
  type Axis,
  type PlacedTrack,
} from '@mavisdraw/math';
import { openTable, pickedCells, pickedIn, pickTracks, unpickCells } from '../../editor/cells';
import { addTrack, canAddTrack, placeTracks } from '../../editor/tableEdits';
import { useCellStore } from '../../stores/cellStore';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useToolStore } from '../../stores/toolStore';
import { useViewportStore } from '../../stores/viewportStore';
import { getCanvasController } from '../canvas/canvasController';
import { dropIndex } from './dropIndex';

/** Below this zoom there's no room for a handle on each row. */
const MIN_ZOOM = 0.35;
/** A press that moves less than this picks; further, it carries. */
const DRAG_PX = 4;

/** The keyboard stays with the canvas (Delete, arrows); a cell being written in is finished. */
const keepFocus = (e: React.MouseEvent) => {
  e.preventDefault();
  const active = document.activeElement as HTMLElement | null;
  if (active?.isContentEditable) active.blur();
};

/**
 * Around the selected table: a handle on each row and column (click picks
 * it, a drag carries it elsewhere, a right-click has the rest), a + between
 * them and past the last ones, and one on the corner to move it all by.
 */
export default function TableControls({
  canvasRef,
  onMenu,
}: {
  canvasRef: RefObject<HTMLElement | null>;
  /** Opens the selection's menu, at a point relative to the canvas. */
  onMenu: (x: number, y: number) => void;
}) {
  const onlyId = useSelectionStore((s) =>
    s.selectedIds.size === 1 ? Array.from(s.selectedIds)[0] : null,
  );
  const selecting = useToolStore((s) => s.activeTool === 'select');
  const table = useElementsStore((s) => {
    const el = onlyId ? s.elements.get(onlyId) : undefined;
    return isTable(el) && !el.isDeleted && !el.isLocked ? el : null;
  });
  if (!table || !selecting) return null;
  return <Controls key={table.id} table={table} canvasRef={canvasRef} onMenu={onMenu} />;
}

function Controls({
  table,
  canvasRef,
  onMenu,
}: {
  table: TableElement;
  canvasRef: RefObject<HTMLElement | null>;
  onMenu: (x: number, y: number) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const picked = useCellStore((s) => s.picked);
  const cells = pickedIn(table, picked);
  /** Where what's being carried would go: before the row or column at `index`. */
  const [drop, setDrop] = useState<{ axis: Axis; index: number } | null>(null);
  const layout = tableLayout(table);
  // They're placed from its corner, wherever turning it took that
  const { x, y } = onCanvas(table, { x: 0, y: 0 });
  const { angle } = table;

  // Follow the view without rendering
  useLayoutEffect(() => {
    const place = () => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      const { zoom, scrollX, scrollY } = useViewportStore.getState();
      const at = `translate(${x * zoom + scrollX}px, ${y * zoom + scrollY}px)`;
      wrapper.style.transform = angle ? `${at} rotate(${angle}rad)` : at;
      wrapper.style.setProperty('--zoom', String(zoom));
      wrapper.style.display = zoom < MIN_ZOOM ? 'none' : '';
    };
    place();
    return useViewportStore.subscribe(place);
  }, [x, y, angle]);

  // Scrolling and pinching over them move the map, as beside them
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const canvases = canvasRef.current?.querySelectorAll('canvas') ?? [];
      canvases[canvases.length - 1]?.dispatchEvent(new WheelEvent('wheel', e));
    };
    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', onWheel);
  }, [canvasRef]);

  const hold = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, axis: Axis, id: string) => {
      if (e.button !== 0) return;
      const before = openTable();
      if (!before) return;
      const now = pickedCells();
      const among = now?.whole === axis && (axis === 'row' ? now.rows : now.columns).includes(id);
      if (e.shiftKey && now) pickTracks(before, axis, now.from[axis], id);
      else if (!among) pickTracks(before, axis, id);
      const from = { x: e.clientX, y: e.clientY };
      let index: number | null = null;
      let carried = false;
      const button = e.currentTarget;
      button.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        if (!carried && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_PX) return;
        carried = true;
        const live = openTable();
        const canvas = canvasRef.current?.getBoundingClientRect();
        if (!live || !canvas) return;
        const { zoom, scrollX, scrollY } = useViewportStore.getState();
        const at = fromCorner(live, {
          x: (ev.clientX - canvas.left - scrollX) / zoom,
          y: (ev.clientY - canvas.top - scrollY) / zoom,
        });
        const { rows, columns } = tableLayout(live);
        index = axis === 'row' ? dropIndex(rows, at.y) : dropIndex(columns, at.x);
        setDrop({ axis, index });
      };
      const done = (ev: Event) => {
        button.removeEventListener('pointermove', move);
        button.removeEventListener('pointerup', done);
        button.removeEventListener('pointercancel', done);
        window.removeEventListener('keydown', key, true);
        setDrop(null);
        const live = pickedCells();
        if (!live) return;
        if (!carried) {
          // A click among several picked: just that one
          if (among && !e.shiftKey) pickTracks(live.table, axis, id);
        } else if (ev.type === 'pointerup' && index !== null) {
          placeTracks(live.table, axis, axis === 'row' ? live.rows : live.columns, index);
        }
      };
      const key = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        done(ev);
      };
      button.addEventListener('pointermove', move);
      button.addEventListener('pointerup', done);
      button.addEventListener('pointercancel', done);
      window.addEventListener('keydown', key, true);
    },
    [canvasRef],
  );

  const menu = useCallback(
    (e: React.MouseEvent, axis: Axis, id: string) => {
      e.preventDefault();
      const live = openTable();
      const canvas = canvasRef.current?.getBoundingClientRect();
      if (!live || !canvas) return;
      const now = pickedCells();
      const among = now?.whole === axis && (axis === 'row' ? now.rows : now.columns).includes(id);
      if (!among) pickTracks(live, axis, id);
      onMenu(e.clientX - canvas.left, e.clientY - canvas.top);
    },
    [canvasRef, onMenu],
  );

  const end = drop && (drop.axis === 'row' ? layout.rows : layout.columns);
  const dropAt =
    end && (end[drop.index]?.start ?? (drop.axis === 'row' ? layout.height : layout.width));

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <div
        ref={wrapperRef}
        data-testid="table-controls"
        className="absolute left-0 top-0"
        onMouseDown={keepFocus}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label="Move the table"
          data-tip={cells ? 'Move the table · click to select all of it' : 'Move the table'}
          data-tip-side="top"
          className="ui-table-corner"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            unpickCells();
            getCanvasController()?.grab?.(table.id, e.nativeEvent);
          }}
        >
          <GripVertical size={12} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <Tracks
          axis="column"
          tracks={layout.columns}
          picked={cells?.columns ?? null}
          whole={cells?.whole === 'column'}
          onHold={hold}
          onMenu={menu}
        />
        <Tracks
          axis="row"
          tracks={layout.rows}
          picked={cells?.rows ?? null}
          whole={cells?.whole === 'row'}
          onHold={hold}
          onMenu={menu}
        />
        {canAddTrack(table, 'column') && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Add a column at the end"
            data-tip="Add a column"
            data-tip-side="top"
            className="ui-table-add"
            style={{
              left: `calc(var(--zoom) * ${layout.width}px + 10px)`,
              top: 0,
              width: 16,
              height: `calc(var(--zoom) * ${layout.height}px)`,
            }}
            onClick={() => addTrack(openTable() ?? table, 'column', layout.columns.length)}
          >
            <Plus size={12} strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
        {canAddTrack(table, 'row') && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Add a row at the end"
            data-tip="Add a row"
            data-tip-side="bottom"
            className="ui-table-add"
            style={{
              top: `calc(var(--zoom) * ${layout.height}px + 10px)`,
              left: 0,
              height: 16,
              width: `calc(var(--zoom) * ${layout.width}px)`,
            }}
            onClick={() => addTrack(openTable() ?? table, 'row', layout.rows.length)}
          >
            <Plus size={12} strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
        {drop && dropAt !== null && (
          <div
            data-testid="table-drop"
            className="absolute rounded-full bg-ui-accent"
            style={
              drop.axis === 'row'
                ? {
                    left: 0,
                    top: `calc(var(--zoom) * ${dropAt}px - 1.5px)`,
                    width: `calc(var(--zoom) * ${layout.width}px)`,
                    height: 3,
                  }
                : {
                    top: 0,
                    left: `calc(var(--zoom) * ${dropAt}px - 1.5px)`,
                    height: `calc(var(--zoom) * ${layout.height}px)`,
                    width: 3,
                  }
            }
          />
        )}
      </div>
    </div>
  );
}

/** The handles of every row, or every column, and what adds one between two of them. */
const Tracks = memo(function Tracks({
  axis,
  tracks,
  picked,
  whole,
  onHold,
  onMenu,
}: {
  axis: Axis;
  tracks: PlacedTrack[];
  picked: string[] | null;
  /** They're picked as whole rows or columns, not for a few of their cells. */
  whole: boolean;
  onHold: (e: React.PointerEvent<HTMLButtonElement>, axis: Axis, id: string) => void;
  onMenu: (e: React.MouseEvent, axis: Axis, id: string) => void;
}) {
  const column = axis === 'column';
  const isPicked = new Set(picked);
  const along = (start: number, size: number) =>
    column
      ? { left: `calc(var(--zoom) * ${start}px)`, width: `calc(var(--zoom) * ${size}px)` }
      : { top: `calc(var(--zoom) * ${start}px)`, height: `calc(var(--zoom) * ${size}px)` };
  return (
    <>
      {tracks.map((track, i) => (
        <button
          key={track.id}
          type="button"
          tabIndex={-1}
          aria-label={`${column ? 'Column' : 'Row'} ${i + 1}`}
          aria-pressed={whole && isPicked.has(track.id)}
          data-axis={axis}
          data-in={isPicked.has(track.id) || undefined}
          className="ui-table-grip"
          style={along(track.start, track.size)}
          onPointerDown={(e) => onHold(e, axis, track.id)}
          onContextMenu={(e) => onMenu(e, axis, track.id)}
        />
      ))}
      {tracks.slice(1).map((track, i) => (
        <button
          key={track.id}
          type="button"
          tabIndex={-1}
          aria-label={`Add a ${axis} after ${axis} ${i + 1}`}
          data-axis={axis}
          className="ui-table-between"
          style={
            column
              ? { left: `calc(var(--zoom) * ${track.start}px - 8px)` }
              : { top: `calc(var(--zoom) * ${track.start}px - 8px)` }
          }
          onClick={() => {
            const table = openTable();
            if (table) addTrack(table, axis, i + 1);
          }}
        >
          <Plus size={11} strokeWidth={2.75} aria-hidden="true" />
        </button>
      ))}
    </>
  );
});
