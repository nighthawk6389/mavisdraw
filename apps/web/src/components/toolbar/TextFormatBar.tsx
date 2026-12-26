import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Bold, Italic, List, ListOrdered, type LucideIcon } from 'lucide-react';
import type { FieldFormat, RichTextField } from '../../editor/richTextField';
import { useElementsStore } from '../../stores/elementsStore';
import { useViewportStore } from '../../stores/viewportStore';
import { shortcut } from '../../utils/platform';
import { getVisualBounds } from '../canvas/HitTesting';
import IconButton from '../ui/IconButton';
import { placeToolbar } from './placeToolbar';

type Format = 'bold' | 'italic' | 'bullet' | 'number';

const BUTTONS: { format: Format; label: string; keys: string; icon: LucideIcon }[] = [
  { format: 'bold', label: 'Bold', keys: 'Mod+B', icon: Bold },
  { format: 'italic', label: 'Italic', keys: 'Mod+I', icon: Italic },
  { format: 'bullet', label: 'Bulleted list', keys: 'Mod+Shift+8', icon: List },
  { format: 'number', label: 'Numbered list', keys: 'Mod+Shift+7', icon: ListOrdered },
];

/** Bold, italic and the two kinds of list, for whatever text they're put by. */
export function FormatButtons({
  value,
  onPick,
}: {
  value: FieldFormat;
  onPick: (format: Format) => void;
}) {
  const on = (format: Format) =>
    format === 'bold' || format === 'italic' ? value[format] : value.list === format;
  return (
    <div role="group" aria-label="Text format" className="flex items-center gap-0.5">
      {BUTTONS.map(({ format, label, keys, icon }) => (
        <IconButton
          key={format}
          label={label}
          shortcut={shortcut(keys)}
          icon={icon}
          tipSide="top"
          pressed={on(format)}
          onClick={() => onPick(format)}
        />
      ))}
    </div>
  );
}

const NONE: FieldFormat = { bold: false, italic: false, list: null };

/**
 * By the text being written: how what's selected in it (or typed next)
 * looks. Its buttons leave the keyboard with the text.
 */
export default function TextFormatBar({
  field,
  aroundId,
  canvasRef,
}: {
  field: RichTextField;
  /** What the text is written in: its shape, or the text itself. */
  aroundId: string;
  canvasRef: RefObject<HTMLElement | null>;
}) {
  const [format, setFormat] = useState<FieldFormat>(NONE);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      field.subscribe((next) =>
        setFormat((was) =>
          was.bold === next.bold && was.italic === next.italic && was.list === next.list
            ? was
            : next,
        ),
      ),
    [field],
  );

  // Clear of the shape and of the text, which may have outgrown it
  useLayoutEffect(() => {
    let frame: number | null = null;
    const place = () => {
      frame = null;
      const bar = ref.current;
      const canvas = canvasRef.current;
      if (!bar || !canvas) return;
      const page = canvas.getBoundingClientRect();
      const text = field.root.getBoundingClientRect();
      let left = text.left - page.left;
      let top = text.top - page.top;
      let right = left + text.width;
      let bottom = top + text.height;
      const el = useElementsStore.getState().elements.get(aroundId);
      const inShape = !!el && el.type !== 'arrow' && el.type !== 'line';
      if (el && inShape) {
        const { zoom, scrollX, scrollY } = useViewportStore.getState();
        const b = getVisualBounds(el);
        left = Math.min(left, b.x * zoom + scrollX);
        top = Math.min(top, b.y * zoom + scrollY);
        right = Math.max(right, (b.x + b.width) * zoom + scrollX);
        bottom = Math.max(bottom, (b.y + b.height) * zoom + scrollY);
      }
      const at = placeToolbar(
        { x: left, y: top, width: right - left, height: bottom - top },
        { width: bar.offsetWidth, height: bar.offsetHeight },
        { width: canvas.clientWidth, height: canvas.clientHeight },
        inShape ? 'handles' : 'near',
      );
      bar.style.visibility = at ? 'visible' : 'hidden';
      if (at) bar.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(place);
    };
    place();
    const observer = new ResizeObserver(schedule);
    observer.observe(field.root);
    if (canvasRef.current) observer.observe(canvasRef.current);
    const stops = [
      useViewportStore.subscribe(schedule),
      useElementsStore.subscribe((s, prev) => {
        if (s.elements.get(aroundId) !== prev.elements.get(aroundId)) schedule();
      }),
    ];
    return () => {
      stops.forEach((stop) => stop());
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [field, aroundId, canvasRef]);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Text"
      data-testid="text-format-bar"
      className="ui-island absolute left-0 top-0 z-[101] p-1 will-change-transform"
      style={{ visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <FormatButtons
        value={format}
        onPick={(picked) =>
          picked === 'bold' || picked === 'italic' ? field.toggle(picked) : field.toggleList(picked)
        }
      />
    </div>
  );
}
