import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MenuItem } from './Menu';

/**
 * A menu opened at a point (a right-click, a row's "⋯"), over everything and
 * kept on screen. Escape or a press elsewhere closes it, arrow keys move
 * between items, focus returns to where it was.
 */
export default function PointMenu({
  at,
  label,
  items,
  onClose,
}: {
  at: { x: number; y: number };
  /** Its accessible name */
  label: string;
  items: MenuItem[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    setPlace({
      left: Math.max(8, Math.min(at.x, window.innerWidth - menu.offsetWidth - 8)),
      top: Math.max(8, Math.min(at.y, window.innerHeight - menu.offsetHeight - 8)),
    });
  }, [at.x, at.y, items.length]);

  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const menu = menuRef.current;
    menu?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      if (!menu?.contains(e.target as Node)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    const onBlur = () => closeRef.current();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
      // (Unless what was picked has taken the focus: a name being typed)
      if (menu?.contains(document.activeElement) || document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className="ui-popover fixed z-[70] min-w-[190px] p-1"
      style={place}
    >
      {items.map((item) => (
        <div key={item.id}>
          {item.separated && <div className="ui-menu-separator" role="separator" />}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              item.run();
            }}
            className={`ui-menu-item coarse:h-11 ${item.danger ? 'text-ui-danger' : ''}`}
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
    </div>,
    document.body,
  );
}
