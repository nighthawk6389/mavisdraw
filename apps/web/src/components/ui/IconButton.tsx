import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * A square button with an icon: its name for screen readers and as a
 * tooltip (with its shortcut), pressed state for toggles, an optional badge
 * (a count, a dot).
 */
const IconButton = forwardRef<
  HTMLButtonElement,
  {
    label: string;
    icon: LucideIcon;
    shortcut?: string;
    /** On toggles: whether it's on */
    pressed?: boolean;
    badge?: ReactNode;
    tipSide?: 'bottom' | 'right' | 'top';
  } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>
>(function IconButton(
  { label, icon: Icon, shortcut, pressed, badge, tipSide = 'bottom', className = '', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      data-tip={shortcut ? `${label}  ·  ${shortcut}` : label}
      data-tip-side={tipSide === 'bottom' ? undefined : tipSide}
      className={`ui-icon-btn ${className}`}
      {...rest}
    >
      <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
      {badge}
    </button>
  );
});

export default IconButton;

/** A small count on an icon button's corner. */
export function CountBadge({
  count,
  tone = 'accent',
}: {
  count: number;
  tone?: 'accent' | 'danger' | 'violet' | 'warning';
}) {
  if (count <= 0) return null;
  const color = {
    accent: 'bg-ui-accent text-ui-accent-fg',
    danger: 'bg-ui-danger text-white',
    violet: 'bg-violet-600 text-white',
    warning: 'bg-ui-warning text-white',
  }[tone];
  return (
    <span
      aria-hidden="true"
      className={`absolute -right-1 -top-1 flex h-4 min-w-4 animate-pop-in items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none ring-2 ring-ui-surface ${color}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
