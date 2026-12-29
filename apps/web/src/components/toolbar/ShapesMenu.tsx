import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ToolButton, { type ToolTip } from './ToolButton';
import { TOOLS } from './tools';
import { ShapeGlyph, moveInGrid } from './ShapeChooser';
import { useToolStore, type Tool } from '../../stores/toolStore';
import { useUIStore } from '../../stores/uiStore';
import { stencilById } from '@mavisdraw/export/library';
import {
  GENERAL_SHAPES,
  PLAIN_SHAPES,
  sameShape,
  shapeName,
  type ShapeChoice,
} from '../../editor/shapeChoice';
import { LIBRARY_DRAG_TYPE, libraryDragData } from '../../editor/insertFromLibrary';

const COLUMNS = 7;
const ALL = [...PLAIN_SHAPES, ...GENERAL_SHAPES];

/** Every shape to draw: picking one takes it up. `big`: for a finger. */
export function ShapeGrid({ onPick, big = false }: { onPick: () => void; big?: boolean }) {
  const active = useToolStore((s) => s.activeTool === 'shape');
  const shape = useToolStore((s) => s.shape);

  const pick = (choice: ShapeChoice) => {
    useToolStore.getState().setShape(choice);
    onPick();
    // The keyboard goes back to the canvas: Escape puts the tool away
    (document.activeElement as HTMLElement | null)?.blur();
  };

  return (
    <div className={`grid gap-0.5 ${big ? 'grid-cols-6' : 'grid-cols-7'}`}>
      {ALL.map((s) => {
        const picked = active && sameShape(shape, s.choice);
        return (
          <button
            key={s.key}
            type="button"
            aria-label={s.label}
            title={stencilById(s.choice.stencil)?.description ?? s.label}
            aria-pressed={picked}
            onClick={() => pick(s.choice)}
            // (A finger held on one would pick it up rather than scroll)
            draggable={!big}
            onDragStart={(e) => {
              e.dataTransfer.setData(
                LIBRARY_DRAG_TYPE,
                libraryDragData({ kind: 'shape', id: s.choice.stencil ?? s.choice.type }),
              );
              e.dataTransfer.effectAllowed = 'copy';
            }}
            className={`flex items-center justify-center rounded-md text-ui-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent ${
              big ? 'h-12' : 'h-9'
            } ${picked ? 'bg-ui-accent-soft' : 'hover:bg-ui-hover'}`}
          >
            <ShapeGlyph
              choice={s.choice}
              width={big ? 36 : 32}
              height={big ? 25 : 22}
              color="currentColor"
              fillOpacity={0.05}
            />
          </button>
        );
      })}
    </div>
  );
}

/**
 * The shapes tool: every shape to draw in one flyout (Miro, FigJam). Pick
 * one and draw it at any size, or click for its usual size; or drag it from
 * here to where it should go. The button keeps the last one picked, which S
 * draws again.
 */
export default function ShapesMenu({
  onTip,
  current = null,
}: {
  onTip: (tip: ToolTip | null) => void;
  /** The plain shape being drawn, when it has no button of its own here. */
  current?: Tool | null;
}) {
  const shapeTool = useToolStore((s) => s.activeTool === 'shape');
  const active = shapeTool || !!current;
  const shape = useToolStore((s) => s.shape);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [top, setTop] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLElement | null>(null);
  const open = anchor !== null;
  const plain = current ? TOOLS.find((t) => t.tool === current) : undefined;

  // Beside the button, kept on screen
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const room = window.innerHeight - menu.offsetHeight - 8;
    setTop(Math.max(8, Math.min(anchor.top - 8, room)));
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    const close = () => setAnchor(null);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <>
      <ToolButton
        testId="shapes-button"
        icon={
          <span className="relative flex">
            {/* (An outline, as the other tools' icons are) */}
            {plain?.icon ?? (
              <ShapeGlyph
                choice={shape}
                width={18}
                height={16}
                color="currentColor"
                fillOpacity={0}
              />
            )}
            <svg
              viewBox="0 0 6 6"
              width={5}
              height={5}
              aria-hidden="true"
              className="absolute -right-1.5 -top-1.5"
            >
              <path d="M6 0v6L0 0z" fill="currentColor" />
            </svg>
          </span>
        }
        label={active ? `Shapes: ${plain?.label ?? shapeName(shape)}` : 'More shapes'}
        shortcut="S"
        showKey
        isActive={active || open}
        onClick={(e) => {
          buttonRef.current = e.currentTarget;
          onTip(null);
          setAnchor((a) => (a ? null : buttonRef.current!.getBoundingClientRect()));
        }}
        onTip={(tip) => {
          if (!open) onTip(tip);
        }}
      />
      {anchor && (
        <div
          ref={menuRef}
          data-testid="shapes-menu"
          role="group"
          aria-label="Shapes to draw"
          className="ui-popover fixed z-50 w-[308px] p-2"
          style={{ top, left: anchor.right + 10 }}
          onKeyDown={(e) => moveInGrid(e, COLUMNS)}
        >
          <ShapeGrid onPick={() => setAnchor(null)} />
          <button
            type="button"
            className="ui-btn ui-btn-ghost ui-btn-sm mt-1.5 w-full justify-center"
            onClick={() => {
              setAnchor(null);
              useUIStore.getState().setShowLibrary(true);
            }}
          >
            Patterns and cloud services…
          </button>
        </div>
      )}
    </>
  );
}
