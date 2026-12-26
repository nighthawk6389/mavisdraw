import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Download, LogOut } from 'lucide-react';
import IconButton, { CountBadge } from '../IconButton';
import Menu from '../Menu';
import { Avatar } from '../Logo';

// React's act() environment for a plain root
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (node: React.ReactNode) => act(() => root.render(node));
const key = (k: string, target: EventTarget = document.activeElement ?? document.body) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  });

describe('an icon button', () => {
  it('is named for screen readers, and its tooltip says the same with its shortcut', () => {
    render(<IconButton icon={Download} label="Export" shortcut="Ctrl+Shift+E" />);
    const button = container.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Export');
    expect(button.dataset.tip).toBe('Export  ·  Ctrl+Shift+E');
    expect(button.hasAttribute('aria-pressed')).toBe(false);
  });

  it('says when a toggle is on, and shows a count', () => {
    render(
      <IconButton icon={Download} label="Comments" pressed badge={<CountBadge count={120} />} />,
    );
    const button = container.querySelector('button')!;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toBe('99+');
    render(<CountBadge count={0} />);
    expect(container.textContent).toBe('');
  });
});

describe('a menu', () => {
  const items = (run = vi.fn()) => [
    { id: 'a', label: 'First', run },
    { id: 'b', label: 'Sign out', icon: LogOut, run, separated: true },
  ];

  it('opens on its button with the first item focused; arrows move; Escape closes to the button', () => {
    render(<Menu label="Account" trigger="me" items={items()} />);
    const trigger = container.querySelector('button')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    act(() => trigger.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = container.querySelector('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Account');
    const [first, second] = Array.from(
      menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    );
    expect(document.activeElement).toBe(first);
    key('ArrowDown', menu);
    expect(document.activeElement).toBe(second);
    key('ArrowDown', menu);
    expect(document.activeElement).toBe(first);
    key('ArrowUp', menu);
    expect(document.activeElement).toBe(second);
    // Separated items have a line above them
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(1);
    key('Escape', window);
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('runs an item and closes; a click elsewhere just closes', () => {
    const run = vi.fn();
    render(<Menu label="More" trigger="…" items={items(run)} />);
    const trigger = container.querySelector('button')!;
    act(() => trigger.click());
    act(() => container.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click());
    expect(run).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="menu"]')).toBeNull();

    act(() => trigger.click());
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('an avatar', () => {
  it('shows initials on a colour that is always the same person’s', () => {
    render(
      <>
        <Avatar id="ada" name="Ada Lovelace" />
        <Avatar id="ada" name="Ada Lovelace" />
        <Avatar id="grace" name="grace" />
        <Avatar id="" name="" />
      </>,
    );
    const [a, b, c, d] = Array.from(container.querySelectorAll('span'));
    expect(a.textContent).toBe('AL');
    expect(c.textContent).toBe('G');
    expect(d.textContent).toBe('?');
    expect(a.style.background).toBe(b.style.background);
    expect(a.style.background).not.toBe(c.style.background);
  });
});
