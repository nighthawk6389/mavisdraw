import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronUp, MoreHorizontal } from 'lucide-react';
import { shapeName } from '../../editor/shapeChoice';
import { usePermissionStore } from '../../stores/permissionStore';
import { useToolStore, type Tool } from '../../stores/toolStore';
import { useUIStore } from '../../stores/uiStore';
import { LibraryShapesIcon, RectangleIcon, TreeIcon } from './icons';
import { ShapeGlyph } from './ShapeChooser';
import { ShapeGrid } from './ShapesMenu';
import { IN_SHAPES_MENU, TOOLS, VIEWER_TOOLS, type ToolConfig } from './tools';
import { useViewToggles } from './ViewMenu';

/** The tools reached for most; the shapes go between the hand and the arrow. */
const MOVING: Tool[] = ['select', 'hand'];
const DRAWING: Tool[] = ['arrow', 'text', 'note', 'freedraw'];
/** These are in the sheet of shapes. */
const SHAPES: Tool[] = ['rectangle', ...IN_SHAPES_MENU];

const pick = (tools: Tool[]) => tools.map((tool) => TOOLS.find((t) => t.tool === tool)!);
const REST = TOOLS.filter((t) => ![...MOVING, ...DRAWING, ...SHAPES].includes(t.tool));

/** What it's called on a button, without how a mouse uses it. */
const nameOf = ({ tool, label }: ToolConfig) =>
  tool === 'select' ? 'Select' : tool === 'portal' ? 'Nested diagram' : label;

/**
 * The tools on a phone: along the bottom, by the thumbs, each as large as a
 * finger. The ones reached for most have a button; the shapes, and all the
 * rest with their names, are in sheets above it.
 */
export default function PhoneToolbar() {
  const activeTool = useToolStore((s) => s.activeTool);
  const shape = useToolStore((s) => s.shape);
  const canEdit = usePermissionStore((s) => s.canEdit);
  const [sheet, setSheet] = useState<'shapes' | 'more' | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // A tap anywhere else, or Escape, closes the sheet
  useEffect(() => {
    if (!sheet) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setSheet(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setSheet(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [sheet]);

  const take = (tool: Tool) => {
    useToolStore.getState().setTool(tool);
    setSheet(null);
  };
  const button = (config: ToolConfig) => (
    <BarButton
      key={config.tool}
      label={nameOf(config)}
      active={activeTool === config.tool && !sheet}
      onClick={() => take(config.tool)}
    >
      {config.icon}
    </BarButton>
  );

  // The one in use shows, wherever its button is
  const plain = SHAPES.includes(activeTool) ? TOOLS.find((t) => t.tool === activeTool) : undefined;
  const drawsShape = activeTool === 'shape' || !!plain;
  const other = canEdit ? REST.find((t) => t.tool === activeTool) : undefined;

  return (
    <div ref={ref} className="pointer-events-auto relative w-full max-w-[420px]">
      {sheet === 'shapes' && (
        <Sheet label="Shapes to draw" testId="shapes-menu">
          <ShapeGrid big onPick={() => setSheet(null)} />
          <button
            type="button"
            className="ui-btn ui-btn-ghost mt-1 h-11 w-full"
            onClick={() => {
              setSheet(null);
              useUIStore.getState().setShowLibrary(true);
            }}
          >
            Patterns and cloud services…
          </button>
        </Sheet>
      )}
      {sheet === 'more' && (
        <MoreSheet
          tools={canEdit ? REST : []}
          activeTool={activeTool}
          onTool={take}
          onClose={() => setSheet(null)}
        />
      )}
      <div
        data-testid="toolbar"
        role="toolbar"
        aria-label="Tools"
        className="ui-island ui-chrome flex animate-pop-in items-center justify-between p-1"
      >
        {(canEdit ? pick(MOVING) : VIEWER_TOOLS).map(button)}
        {canEdit && (
          <>
            <BarButton
              testId="shapes-button"
              label={drawsShape ? `Shapes: ${plain?.label ?? shapeName(shape)}` : 'Shapes'}
              active={drawsShape || sheet === 'shapes'}
              expanded={sheet === 'shapes'}
              onClick={() => setSheet((s) => (s === 'shapes' ? null : 'shapes'))}
            >
              {activeTool === 'shape' ? (
                <ShapeGlyph
                  choice={shape}
                  width={20}
                  height={18}
                  color="currentColor"
                  fillOpacity={0}
                />
              ) : (
                (plain?.icon ?? <RectangleIcon />)
              )}
              <ChevronUp size={10} aria-hidden="true" className="-mr-1 opacity-60" />
            </BarButton>
            {pick(DRAWING).map(button)}
          </>
        )}
        <BarButton
          testId="more-tools"
          label={other ? `More tools: ${nameOf(other)}` : 'More tools'}
          active={!!other || sheet === 'more'}
          expanded={sheet === 'more'}
          onClick={() => setSheet((s) => (s === 'more' ? null : 'more'))}
        >
          {other?.icon ?? <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden="true" />}
        </BarButton>
      </div>
    </div>
  );
}

function BarButton({
  label,
  active,
  expanded,
  testId,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  /** It opens a sheet, and that's open or not. */
  expanded?: boolean;
  testId?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      data-tool-button
      data-testid={testId}
      onClick={onClick}
      className={`flex h-11 min-w-0 max-w-12 flex-1 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent active:scale-95 ${
        active ? 'bg-ui-accent-soft text-ui-accent' : 'text-ui-muted'
      }`}
    >
      {children}
    </button>
  );
}

/** What opens above the tools: as wide as they are, and no taller than half the screen. */
function Sheet({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={testId}
      className="ui-popover absolute inset-x-0 bottom-full mb-2 max-h-[min(60dvh,420px)] overflow-y-auto overscroll-contain p-2"
    >
      {children}
    </div>
  );
}

function MoreSheet({
  tools,
  activeTool,
  onTool,
  onClose,
}: {
  tools: ToolConfig[];
  activeTool: Tool;
  onTool: (tool: Tool) => void;
  onClose: () => void;
}) {
  const canEdit = usePermissionStore((s) => s.canEdit);
  const toggles = useViewToggles();
  const locked = useToolStore((s) => s.isToolLocked);
  const panel = (open: () => void) => () => {
    onClose();
    open();
  };
  return (
    <Sheet label="More tools" testId="more-tools-sheet">
      <div className="grid grid-cols-4 gap-1">
        {tools.map((t) => (
          <Tile
            key={t.tool}
            label={nameOf(t)}
            active={activeTool === t.tool}
            onClick={() => onTool(t.tool)}
          >
            {t.icon}
          </Tile>
        ))}
        {canEdit && (
          <Tile
            label="Library"
            testId="library-button"
            onClick={panel(() => useUIStore.getState().setShowLibrary(true))}
          >
            <LibraryShapesIcon />
          </Tile>
        )}
        <Tile label="Diagrams" onClick={panel(() => useUIStore.getState().toggleDiagramTree())}>
          <TreeIcon />
        </Tile>
      </div>
      <div className="mt-2 border-t border-ui-border pt-1">
        {canEdit && (
          <Switch
            label="Keep the tool after drawing"
            checked={locked}
            toggle={() => useToolStore.getState().toggleToolLock()}
          />
        )}
        {toggles.map((t) => (
          <Switch key={t.id} {...t} />
        ))}
      </div>
    </Sheet>
  );
}

function Tile({
  label,
  active = false,
  testId,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  testId?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-testid={testId}
      onClick={onClick}
      className={`flex h-16 flex-col items-center justify-center gap-1.5 rounded-lg px-1 text-center text-[11px] font-medium leading-tight active:scale-95 ${
        active ? 'bg-ui-accent-soft text-ui-accent' : 'text-ui-muted hover:bg-ui-hover'
      }`}
    >
      {children}
      {label}
    </button>
  );
}

function Switch({
  label,
  checked,
  toggle,
  testId,
}: {
  label: string;
  checked: boolean;
  toggle: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      data-testid={testId}
      onClick={toggle}
      className="flex h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm text-ui-fg hover:bg-ui-hover"
    >
      <span className="flex-1">{label}</span>
      {checked && <Check size={16} strokeWidth={2.25} className="text-ui-accent" aria-hidden />}
    </button>
  );
}
