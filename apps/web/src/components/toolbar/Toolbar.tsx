import React, { Fragment, useState } from 'react';
import ToolButton, { type ToolTip } from './ToolButton';
import ViewMenu from './ViewMenu';
import ShapesMenu from './ShapesMenu';
import { useToolStore } from '../../stores/toolStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useUIStore } from '../../stores/uiStore';
import { useCompact, useShortTouch } from '../../hooks/useNarrow';
import { shortcut } from '../../utils/platform';
import { LibraryShapesIcon, TreeIcon } from './icons';
import { IN_SHAPES_MENU, TOOLS, VIEWER_TOOLS } from './tools';
import PhoneToolbar from './PhoneToolbar';

/**
 * Arrow keys move between the toolbar's buttons (Home/End: first/last), as
 * in any toolbar; Tab leaves it. Enter or Space picks.
 */
function moveFocusWithArrows(event: React.KeyboardEvent<HTMLElement>) {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (at === -1) return;
  event.preventDefault();
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (at + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next].focus({ preventScroll: true });
}

const Divider = () => <div className="my-1 h-px w-6 shrink-0 bg-ui-border" aria-hidden="true" />;

/** The tools: down the left side, or along the bottom of a phone. */
export default function Toolbar() {
  return useCompact() ? <PhoneToolbar /> : <SideToolbar />;
}

function SideToolbar() {
  // One field each: the whole stores change for things the toolbar doesn't show
  const activeTool = useToolStore((s) => s.activeTool);
  const isToolLocked = useToolStore((s) => s.isToolLocked);
  const setTool = useToolStore((s) => s.setTool);
  const toggleToolLock = useToolStore((s) => s.toggleToolLock);
  const canEdit = usePermissionStore((s) => s.canEdit);
  // Viewers navigate and comment; they don't get drawing tools
  // On a tablet, only the box beside the shapes: the menu has the others too
  const fewer = useShortTouch();
  const inMenu = fewer && IN_SHAPES_MENU.includes(activeTool);
  const tools = !canEdit
    ? VIEWER_TOOLS
    : fewer
      ? TOOLS.filter((t) => !IN_SHAPES_MENU.includes(t.tool))
      : TOOLS;
  const showDiagramTree = useUIStore((s) => s.showDiagramTree);
  const toggleDiagramTree = useUIStore((s) => s.toggleDiagramTree);
  const showLibrary = useUIStore((s) => s.showLibrary);
  const setShowLibrary = useUIStore((s) => s.setShowLibrary);
  const [tip, setTip] = useState<ToolTip | null>(null);

  return (
    <aside
      data-testid="toolbar"
      role="toolbar"
      aria-label="Tools"
      aria-orientation="vertical"
      onKeyDown={moveFocusWithArrows}
      onScroll={() => setTip(null)}
      // A floating island; scrolls on short screens rather than cutting off its last buttons
      className="ui-island ui-chrome pointer-events-auto flex max-h-full w-11 shrink-0 coarse:w-[52px] animate-pop-in flex-col items-center gap-[clamp(2px,0.4vh,4px)] overflow-y-auto overflow-x-hidden p-1 [scrollbar-width:none]"
    >
      {tools.map((config) => (
        <Fragment key={config.tool}>
          <ToolButton
            icon={config.icon}
            label={config.label}
            shortcut={config.shortcut}
            // (Only a letter fits in the corner)
            showKey={config.shortcut.length === 1}
            isActive={activeTool === config.tool}
            tabIndex={activeTool === config.tool ? 0 : -1}
            onClick={() => setTool(config.tool)}
            onDoubleClick={() => {
              setTool(config.tool);
              toggleToolLock();
            }}
            onTip={setTip}
          />
          {/* Every other shape, after the ones with a button of their own */}
          {config.tool === (fewer ? 'rectangle' : 'queue') && canEdit && (
            <ShapesMenu onTip={setTip} current={inMenu ? activeTool : null} />
          )}
        </Fragment>
      ))}

      {/* Shape library: datastores, queues, cloud services, Kubernetes */}
      {canEdit && (
        <ToolButton
          testId="library-button"
          icon={<LibraryShapesIcon />}
          label="Library: patterns and cloud services"
          isActive={showLibrary}
          onClick={() => setShowLibrary(!showLibrary)}
          onTip={setTip}
        />
      )}

      <Divider />

      <ToolButton
        icon={<TreeIcon />}
        label="Diagram tree"
        shortcut={shortcut('Alt+1')}
        isActive={showDiagramTree}
        onClick={toggleDiagramTree}
        onTip={setTip}
      />
      {/* Panels, grid, snapping, hand-drawn look, dark mode */}
      <ViewMenu onTip={setTip} />

      {/* Tool lock indicator */}
      {isToolLocked && (
        <div className="flex h-4 shrink-0 items-center justify-center rounded bg-ui-accent-soft px-1 text-[9px] font-semibold uppercase tracking-wide text-ui-accent">
          Locked
        </div>
      )}

      {tip && (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 animate-fade-in whitespace-nowrap rounded-md bg-[rgb(17_19_24)] px-2 py-1 text-[12px] font-medium text-white shadow-pop dark:bg-[rgb(236_236_240)] dark:text-[rgb(17_19_24)]"
          style={{ top: tip.top, left: tip.left + 4 }}
        >
          {tip.label}
          {tip.shortcut && <span className="ml-2 opacity-60">{tip.shortcut}</span>}
        </span>
      )}
    </aside>
  );
}
