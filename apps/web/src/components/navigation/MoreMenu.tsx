import React, { useEffect, useRef, useState } from 'react';

export interface MoreMenuItem {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

/**
 * The top bar's overflow on narrower screens: the buttons that don't fit
 * (they show in the bar itself on wide ones). Escape or a click elsewhere
 * closes it; arrow keys move between its items.
 */
export default function MoreMenu({
  items,
  className = '',
}: {
  items: MoreMenuItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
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
    buttons[next]?.focus();
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="whitespace-nowrap rounded border border-gray-300 px-2 py-1 text-xs text-gray-500 hover:text-gray-700"
      >
        More ▾
      </button>
      {open && (
        <div
          role="menu"
          aria-label="More"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-full z-50 mt-1 min-w-[180px] rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-xl"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-3 px-3 py-1.5 text-left text-gray-800 outline-none hover:bg-blue-50 focus-visible:bg-blue-50"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              <span className="flex-1">{item.label}</span>
              {item.hint && <span className="text-xs text-gray-400">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
