import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import ToolButton, { type ToolTip } from './ToolButton';
import { useUIStore } from '../../stores/uiStore';
import { useThemeStore } from '../../stores/themeStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { shortcut } from '../../utils/platform';
import { SlidersIcon } from './icons';

export interface Toggle {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  toggle: () => void;
  testId?: string;
}

/** What can be shown or not, and how the canvas behaves: each with its state and its switch. */
export function useViewToggles(): Toggle[] {
  const ui = {
    showStylePanel: useUIStore((s) => s.showStylePanel),
    showLayerPanel: useUIStore((s) => s.showLayerPanel),
    showMinimap: useUIStore((s) => s.showMinimap),
    showGrid: useUIStore((s) => s.showGrid),
    snapToGrid: useUIStore((s) => s.snapToGrid),
    snapToObjects: useUIStore((s) => s.snapToObjects),
    renderMode: useUIStore((s) => s.renderMode),
  };
  const theme = useThemeStore((s) => s.theme);
  const canvasStyle = useCanvasStyleStore((s) => s.style);

  return [
    {
      id: 'style',
      label: 'Style panel',
      checked: ui.showStylePanel,
      toggle: () => useUIStore.getState().toggleStylePanel(),
    },
    {
      id: 'layers',
      label: 'Layer panel',
      checked: ui.showLayerPanel,
      toggle: () => useUIStore.getState().toggleLayerPanel(),
    },
    {
      id: 'minimap',
      label: 'Overview map',
      hint: 'M',
      checked: ui.showMinimap,
      toggle: () => useUIStore.getState().toggleMinimap(),
    },
    {
      id: 'grid',
      label: 'Grid',
      checked: ui.showGrid,
      toggle: () => useUIStore.getState().toggleGrid(),
    },
    {
      id: 'snap-grid',
      label: 'Snap to grid',
      checked: ui.snapToGrid,
      toggle: () => useUIStore.getState().toggleSnapToGrid(),
    },
    {
      id: 'snap-objects',
      label: 'Snap to shapes',
      checked: ui.snapToObjects,
      toggle: () => useUIStore.getState().toggleSnapToObjects(),
    },
    {
      id: 'sketchy',
      label: 'Hand-drawn style',
      checked: ui.renderMode === 'sketchy',
      toggle: () => {
        const state = useUIStore.getState();
        state.setRenderMode(state.renderMode === 'sketchy' ? 'clean' : 'sketchy');
      },
    },
    {
      id: 'board',
      label: 'Board look',
      checked: canvasStyle === 'board',
      toggle: () =>
        useCanvasStyleStore.getState().setStyle(canvasStyle === 'board' ? 'paper' : 'board'),
      testId: 'board-look-toggle',
    },
    {
      id: 'dark',
      label: 'Dark mode',
      hint: shortcut('Shift+Alt+D'),
      checked: theme === 'dark',
      toggle: () => useThemeStore.getState().toggle(),
      testId: 'theme-toggle',
    },
  ];
}

/**
 * The toolbar's view switches in one menu (panels, grid and snapping, the
 * hand-drawn look, dark mode), so the toolbar fits short screens. It stays
 * open while you flip several; Escape or a click elsewhere closes it.
 */
export default function ViewMenu({ onTip }: { onTip: (tip: ToolTip | null) => void }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [top, setTop] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLElement | null>(null);
  const open = anchor !== null;

  const toggles = useViewToggles();

  // Beside the button, its bottom level with the button's, kept on screen
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const height = menu.offsetHeight;
    setTop(Math.max(8, Math.min(anchor.bottom - height, window.innerHeight - height - 8)));
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setAnchor(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setAnchor(null);
      buttonRef.current?.focus({ preventScroll: true });
    };
    const onBlur = () => setAnchor(null);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]') ?? [],
    );
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus({ preventScroll: true });
  };

  return (
    <>
      <ToolButton
        testId="view-menu-button"
        icon={<SlidersIcon />}
        label="View options"
        isActive={open}
        popup
        onClick={(e) => {
          buttonRef.current = e.currentTarget;
          setAnchor(open ? null : e.currentTarget.getBoundingClientRect());
        }}
        onTip={onTip}
      />
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="View options"
          data-testid="view-menu"
          onKeyDown={onMenuKeyDown}
          className="ui-popover fixed z-50 min-w-[230px] p-1"
          style={{ left: anchor.right + 8, top }}
        >
          {toggles.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={t.checked}
              data-testid={t.testId}
              className="ui-menu-item"
              onClick={t.toggle}
            >
              <span className="flex w-4 justify-center text-ui-accent" aria-hidden="true">
                {t.checked ? <Check size={14} strokeWidth={2.25} /> : null}
              </span>
              <span className="flex-1">{t.label}</span>
              {t.hint && <span className="text-xs text-ui-subtle">{t.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
