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
      className={`relative flex h-[clamp(28px,4.6vh,40px)] w-10 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        isActive
          ? 'border-blue-300 bg-blue-100 text-blue-700'
          : 'border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900'
      }`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={(e) => show(e.currentTarget)}
      onMouseLeave={() => onTip(null)}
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
          className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] leading-none text-gray-400"
        >
          {shortcut}
        </span>
      )}
    </button>
  );
}
