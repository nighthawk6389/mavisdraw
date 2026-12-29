import React from 'react';

/** The toolbar's one tooltip: what it says and where (beside the button, on screen). */
export interface ToolTip {
  label: string;
  shortcut?: string;
  top: number;
  left: number;
}

interface ToolButtonProps {
  icon: React.ReactNode;
  label: string;
  /** The current tool, or a panel or mode that's on. */
  isActive: boolean;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDoubleClick?: () => void;
  /** Opens a menu: announced as such (expanded while `isActive`), not as a toggle. */
  popup?: boolean;
  shortcut?: string;
  /** Show the shortcut key in the button's corner (the drawing tools). */
  showKey?: boolean;
  /** Roving focus: only the current tool is in the Tab order (arrows move between tools). */
  tabIndex?: number;
  testId?: string;
  onTip: (tip: ToolTip | null) => void;
}

function focusVisible(el: HTMLElement): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

/**
 * A toolbar button. Its tooltip is drawn by the toolbar, fixed on screen, so
 * it shows above the diagrams sidebar and isn't cut off when the toolbar
 * scrolls (short screens). No native title as well: that made two tooltips.
 */
export default function ToolButton({
  icon,
  label,
  isActive,
  onClick,
  onDoubleClick,
  shortcut,
  showKey,
  tabIndex = -1,
  testId,
  onTip,
  popup,
}: ToolButtonProps) {
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    onTip({ label, shortcut, top: r.top + r.height / 2, left: r.right + 8 });
  };
  return (
    <button
      type="button"
      // Shorter on short screens, so every tool fits without scrolling
      className={`relative flex h-[clamp(24px,3.6vh,36px)] w-9 shrink-0 coarse:h-[clamp(32px,4.5vh,44px)] coarse:w-11 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent active:scale-95 ${
        isActive
          ? 'bg-ui-accent-soft text-ui-accent'
          : 'text-ui-muted hover:bg-ui-hover hover:text-ui-fg'
      }`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      // Not after a tap: nothing would take it away. "Over", as React has no
      // "enter" when what the mouse was on has gone (a card just clicked)
      onPointerOver={(e) => e.pointerType === 'mouse' && show(e.currentTarget)}
      onPointerLeave={() => onTip(null)}
      onPointerDown={() => onTip(null)}
      onFocus={(e) => {
        if (focusVisible(e.currentTarget)) show(e.currentTarget);
      }}
      onBlur={() => onTip(null)}
      aria-label={label}
      aria-pressed={popup ? undefined : isActive}
      aria-haspopup={popup ? 'menu' : undefined}
      aria-expanded={popup ? isActive : undefined}
      aria-keyshortcuts={shortcut}
      tabIndex={tabIndex}
      data-tool-button
      data-testid={testId}
    >
      {icon}
      {showKey && shortcut && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 right-0.5 text-[9px] font-medium leading-none text-ui-subtle coarse:hidden"
        >
          {shortcut}
        </span>
      )}
    </button>
  );
}
