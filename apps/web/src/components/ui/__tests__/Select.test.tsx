import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Select, { type SelectOption } from '../Select';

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

const FORMATS: SelectOption[] = [
  { value: 'png', label: 'PNG image' },
  { value: 'svg', label: 'SVG image' },
  { value: 'pdf', label: 'PDF document', disabled: true },
  { value: 'drawio', label: 'draw.io' },
  { value: 'dsl', label: 'DSL' },
];

/** A Select that keeps what's picked, as the app's do */
function Picker({ onChange, start = 'svg' }: { onChange?: (v: string) => void; start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <Select
      label="Format"
      value={value}
      options={FORMATS}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

const button = () => container.querySelector<HTMLButtonElement>('[role="combobox"]')!;
const list = () => document.querySelector<HTMLUListElement>('[role="listbox"]');
const options = () => Array.from(list()?.querySelectorAll<HTMLLIElement>('[role="option"]') ?? []);
const highlighted = () => {
  const id = button().getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent : null;
};
const press = (key: string, extra: KeyboardEventInit = {}) =>
  act(() => {
    button().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));
  });
const open = () => {
  act(() => button().focus());
  act(() => button().click());
};

describe('a select', () => {
  it('shows what’s picked, and is a combobox named for what it picks', () => {
    act(() => root.render(<Picker />));
    expect(button().textContent).toBe('SVG image');
    expect(button().getAttribute('aria-label')).toBe('Format');
    expect(button().getAttribute('aria-haspopup')).toBe('listbox');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(list()).toBeNull();
  });

  it('opens on a click, on what’s picked, ticked; a click on another picks it and closes', () => {
    const onChange = vi.fn();
    act(() => root.render(<Picker onChange={onChange} />));
    open();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(list()!.getAttribute('aria-label')).toBe('Format');
    expect(button().getAttribute('aria-controls')).toBe(list()!.id);
    expect(highlighted()).toBe('SVG image');
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
      'false',
      'false',
    ]);
    act(() => options()[3].click());
    expect(onChange).toHaveBeenCalledWith('drawio');
    expect(list()).toBeNull();
    expect(button().textContent).toBe('draw.io');
  });

  it('from the keyboard: arrows skip what can’t be picked, Enter picks, Home and End', () => {
    const onChange = vi.fn();
    act(() => root.render(<Picker onChange={onChange} />));
    act(() => button().focus());
    press('ArrowDown');
    expect(list()).not.toBeNull();
    expect(highlighted()).toBe('SVG image');
    press('ArrowDown');
    // PDF can't be picked
    expect(highlighted()).toBe('draw.io');
    press('ArrowUp');
    expect(highlighted()).toBe('SVG image');
    press('End');
    expect(highlighted()).toBe('DSL');
    press('ArrowDown');
    expect(highlighted()).toBe('DSL');
    press('Home');
    expect(highlighted()).toBe('PNG image');
    press('Enter');
    expect(onChange).toHaveBeenCalledWith('png');
    expect(list()).toBeNull();
    // Focus never left the button
    expect(document.activeElement).toBe(button());
  });

  it('typing jumps to an option by its first letters', () => {
    act(() => root.render(<Picker />));
    act(() => button().focus());
    press('d');
    expect(list()).not.toBeNull();
    expect(highlighted()).toBe('draw.io');
    // The same letter again: the next one starting with it
    press('d');
    expect(highlighted()).toBe('DSL');
    press('Escape');
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 1000);
      press('d');
      press('s');
      expect(highlighted()).toBe('DSL');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Escape closes the list without changing it, before a dialog hears it', () => {
    const onChange = vi.fn();
    const dialogEscape = vi.fn();
    // A modal dialog listens for Escape on the document, in capture
    const dialog = (e: KeyboardEvent) => e.key === 'Escape' && dialogEscape();
    document.addEventListener('keydown', dialog, true);
    try {
      act(() => root.render(<Picker onChange={onChange} />));
      open();
      press('ArrowDown');
      press('Escape');
      expect(list()).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(dialogEscape).not.toHaveBeenCalled();
      // Closed, Escape is the dialog's again
      press('Escape');
      expect(dialogEscape).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', dialog, true);
    }
  });

  it('a click elsewhere, or leaving it, closes it without picking', () => {
    const onChange = vi.fn();
    act(() => root.render(<Picker onChange={onChange} />));
    open();
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(list()).toBeNull();
    open();
    act(() => button().blur());
    expect(list()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a value that isn’t an option shows the placeholder; disabled, it doesn’t open', () => {
    act(() =>
      root.render(
        <Select
          label="Repository"
          value=""
          placeholder="Choose a repository…"
          options={FORMATS}
          onChange={() => {}}
        />,
      ),
    );
    expect(button().textContent).toBe('Choose a repository…');
    open();
    // Opens on the first it can pick
    expect(highlighted()).toBe('PNG image');
    act(() =>
      root.render(
        <Select label="Repository" value="png" options={FORMATS} onChange={() => {}} disabled />,
      ),
    );
    act(() => button().click());
    expect(list()).toBeNull();
  });
});
