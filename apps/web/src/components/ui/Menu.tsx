import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface MenuItem {
  id: string;
  label: string;
  /** A shortcut or a note, on the right */
  hint?: string;
  icon?: LucideIcon;
  run: () => void;
  danger?: boolean;
  /** A line above it */
  separated?: boolean;
}

/**
 * A dropdown menu: a trigger, and items that pop in under it. Escape or a
 * click elsewhere closes it, arrow keys move between items, focus returns
 * to the trigger.
 */
export default function Menu({
  label,
  items,
  trigger,
  triggerClassName = 'ui-icon-btn',
  tip,
  header,
  align = 'end',
  className = '',
  width = 'min-w-[200px]',
}: {
  /** The trigger's and the menu's accessible name */
  label: string;
  items: MenuItem[];
  trigger: ReactNode;
  triggerClassName?: string;
  tip?: string;
  /** Above the items (who's signed in…) */
  header?: ReactNode;
  align?: 'start' | 'end';
  className?: string;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    rootRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-tip={tip}
        data-tip-align={align === 'end' ? 'end' : undefined}
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={`ui-popover absolute top-full z-50 mt-2 p-1 ${width} ${
            align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
          }`}
        >
          {header}
          {items.map((item) => (
            <div key={item.id}>
              {item.separated && <div className="ui-menu-separator" role="separator" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.run();
                }}
                className={`ui-menu-item ${item.danger ? 'text-ui-danger' : ''}`}
              >
                {item.icon && (
                  <item.icon
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={item.danger ? '' : 'text-ui-subtle'}
                  />
                )}
                <span className="flex-1">{item.label}</span>
                {item.hint && <span className="text-xs text-ui-subtle">{item.hint}</span>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
