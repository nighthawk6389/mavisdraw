import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
  /** Quieter, on the right of its row */
  hint?: string;
  disabled?: boolean;
}

const GAP = 4;
const EDGE = 8;
const MAX_HEIGHT = 288;
/** How long typed letters keep adding to the search */
const TYPEAHEAD_MS = 500;

/**
 * A dropdown that looks and behaves like the app's menus, with what a
 * native select does from the keyboard (the ARIA "select-only combobox"):
 * arrows, Home/End and Page Up/Down move, Enter or Space picks, typing jumps
 * to an option by its first letters, Escape closes without changing it.
 *
 * Focus stays on the button while the list is open (the list points at the
 * highlighted option), and the list is drawn over everything, at a fixed
 * place, so a dialog that scrolls can't clip it.
 */
export default function Select<V extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = 'Choose…',
  disabled = false,
  size = 'md',
  className = '',
  'data-testid': testId,
}: {
  value: V;
  options: ReadonlyArray<SelectOption<V>>;
  onChange: (value: V) => void;
  /** Its accessible name */
  label: string;
  /** Shown while the value isn't one of the options */
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  'data-testid'?: string;
}) {
  const [expanded, setOpen] = useState(false);
  // Closed while it can't be used, whatever it was
  const open = expanded && !disabled && options.length > 0;
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  const selected = options.findIndex((o) => o.value === value);
  const current = selected >= 0 ? options[selected] : null;

  const enabled = useCallback((i: number) => !!options[i] && !options[i].disabled, [options]);
  /** The nearest option that can be picked, from `from` in direction `step` */
  const nearest = useCallback(
    (from: number, step: 1 | -1) => {
      for (let i = from; i >= 0 && i < options.length; i += step) if (enabled(i)) return i;
      return -1;
    },
    [options.length, enabled],
  );
  const first = () => nearest(0, 1);
  const last = () => nearest(options.length - 1, -1);

  const show = (at: number) => {
    if (disabled || options.length === 0) return;
    setActive(at >= 0 ? at : first());
    setPlace({ visibility: 'hidden' });
    setOpen(true);
  };
  const close = () => setOpen(false);
  const pick = (i: number) => {
    if (!enabled(i)) return;
    close();
    if (options[i].value !== value) onChange(options[i].value);
  };

  /** Letters typed in a row find the option they start; one letter again cycles */
  const search = (char: string): number => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_MS ? char : t.text + char;
    t.at = now;
    const query = t.text.toLowerCase();
    const repeat = query.length > 1 && [...query].every((c) => c === query[0]);
    const prefix = repeat ? query[0] : query;
    const from = open ? active : selected;
    const start = repeat || query.length === 1 ? from + 1 : Math.max(from, 0);
    for (let k = 0; k < options.length; k++) {
      const i = (start + k) % options.length;
      if (enabled(i) && options[i].label.toLowerCase().startsWith(prefix)) return i;
    }
    return -1;
  };

  // Under the button (or above it, where there's more room), as wide as the
  // button at least, inside the window
  const position = useCallback(() => {
    const button = buttonRef.current;
    const list = listRef.current;
    if (!button || !list) return;
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const wanted = Math.min(list.scrollHeight, MAX_HEIGHT);
    const down = below >= wanted || below >= above;
    const maxHeight = Math.max(80, Math.min(MAX_HEIGHT, down ? below : above));
    const width = Math.max(r.width, list.offsetWidth);
    const left = Math.max(EDGE, Math.min(r.left, window.innerWidth - width - EDGE));
    setPlace({
      left,
      minWidth: r.width,
      maxHeight,
      ...(down ? { top: r.bottom + GAP } : { bottom: window.innerHeight - r.top + GAP }),
    });
  }, []);

  useLayoutEffect(() => {
    if (open) position();
  }, [open, position, options]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!buttonRef.current?.contains(t) && !listRef.current?.contains(t)) close();
    };
    // Before a dialog's own Escape (which would close the dialog)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onMove = (e: Event) => {
      // Its own list scrolling isn't the page moving
      if (e.target !== listRef.current) position();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open, position]);

  // Keep the highlighted option in view, scrolling only the list
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop - GAP;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + GAP;
    }
  }, [active, open, place]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const k = e.key;
    const char = k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey ? k : null;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') {
        e.preventDefault();
        show(selected >= 0 && enabled(selected) ? selected : first());
      } else if (k === 'Home' || k === 'End') {
        e.preventDefault();
        show(k === 'Home' ? first() : last());
      } else if (char) {
        e.preventDefault();
        const found = search(char);
        if (found >= 0) show(found);
      }
      return;
    }
    const move = (to: number) => {
      e.preventDefault();
      if (to >= 0) setActive(to);
    };
    if (k === 'ArrowDown' && !e.altKey) move(nearest(active + 1, 1));
    else if (k === 'ArrowUp' && e.altKey) {
      e.preventDefault();
      pick(active);
    } else if (k === 'ArrowUp') move(nearest(active - 1, -1));
    else if (k === 'Home') move(first());
    else if (k === 'End') move(last());
    else if (k === 'PageDown') move(nearest(Math.min(active + 10, options.length - 1), -1));
    else if (k === 'PageUp') move(nearest(Math.max(active - 10, 0), 1));
    else if (k === 'Enter' || (k === ' ' && Date.now() - typed.current.at > TYPEAHEAD_MS)) {
      // (A space typed mid-word is part of the word)
      e.preventDefault();
      pick(active);
    } else if (k === 'Tab') {
      // Picks what's highlighted, and focus moves on as usual
      pick(active);
    } else if (char) {
      e.preventDefault();
      const found = search(char);
      if (found >= 0) setActive(found);
    }
  };

  const sm = size === 'sm';
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        disabled={disabled}
        data-testid={testId}
        onClick={() => (open ? close() : show(selected >= 0 ? selected : first()))}
        onKeyDown={onKeyDown}
        onBlur={close}
        className={`ui-input ui-select ${sm ? 'h-7 rounded-md pl-2 pr-1.5 text-xs' : 'pr-2'} ${
          open ? 'border-ui-accent ring-4 ring-ui-accent/15' : ''
        } ${className}`}
      >
        <span className={`min-w-0 flex-1 truncate ${current ? '' : 'text-ui-subtle'}`}>
          {current?.label ?? placeholder}
        </span>
        <ChevronDown
          size={sm ? 14 : 16}
          strokeWidth={1.75}
          aria-hidden="true"
          className={`shrink-0 text-ui-subtle transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            style={place}
            // Focus stays on the button
            onMouseDown={(e) => e.preventDefault()}
            className="ui-popover fixed z-[70] overflow-y-auto overscroll-contain p-1"
          >
            {options.map((o, i) => {
              const isSelected = i === selected;
              return (
                <li
                  key={o.value}
                  id={optionId(i)}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active || undefined}
                  onPointerMove={() => o.disabled || i === active || setActive(i)}
                  onClick={() => pick(i)}
                  className={`flex select-none items-center gap-2 whitespace-nowrap rounded-md py-1.5 pl-1.5 pr-3 text-[13px] text-ui-fg data-[active]:bg-ui-hover aria-disabled:opacity-45 ${
                    o.disabled ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <Check
                    size={14}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={`shrink-0 text-ui-accent ${isSelected ? '' : 'invisible'}`}
                  />
                  <span className="flex-1">{o.label}</span>
                  {o.hint && <span className="text-xs text-ui-subtle">{o.hint}</span>}
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
