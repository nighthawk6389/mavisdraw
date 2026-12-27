import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  Bold,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react';
import { PLAIN_FORMAT, type ListKind, type TextMark } from '@mavisdraw/math';
import type { FieldFormat, LinkTarget, RichTextField } from '../../editor/richTextField';
import { isTextMark } from '../../editor/textFormat';
import { useElementsStore } from '../../stores/elementsStore';
import { useViewportStore } from '../../stores/viewportStore';
import { shortcut } from '../../utils/platform';
import { getVisualBounds } from '../canvas/HitTesting';
import LinkPicker from '../links/LinkPicker';
import IconButton from '../ui/IconButton';
import { placeToolbar } from './placeToolbar';

type Format = TextMark | ListKind;

const BUTTONS: { format: Format; label: string; keys: string; icon: LucideIcon }[] = [
  { format: 'bold', label: 'Bold', keys: 'Mod+B', icon: Bold },
  { format: 'italic', label: 'Italic', keys: 'Mod+I', icon: Italic },
  { format: 'strike', label: 'Strikethrough', keys: 'Mod+Shift+X', icon: Strikethrough },
  { format: 'code', label: 'Code', keys: 'Mod+E', icon: Code },
  { format: 'bullet', label: 'Bulleted list', keys: 'Mod+Shift+8', icon: List },
  { format: 'number', label: 'Numbered list', keys: 'Mod+Shift+7', icon: ListOrdered },
];

/** The formats and the two kinds of list, for whatever text they're put by. */
export function FormatButtons({
  value,
  onPick,
}: {
  value: Record<TextMark, boolean> & { list: ListKind | null };
  onPick: (format: Format) => void;
}) {
  const on = (format: Format) => (isTextMark(format) ? value[format] : value.list === format);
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

const NONE: FieldFormat = { ...PLAIN_FORMAT, list: null };

/**
 * By the text being written: how what's selected in it (or typed next)
 * looks. Its buttons leave the keyboard with the text.
 */
export default function TextFormatBar({
  field,
  aroundId,
  canvasRef,
  onLeave,
}: {
  field: RichTextField;
  /** What the text is written in: its shape, or the text itself. */
  aroundId: string;
  canvasRef: RefObject<HTMLElement | null>;
  /** The keyboard went from here to somewhere that isn't the text. */
  onLeave: () => void;
}) {
  const [format, setFormat] = useState<FieldFormat>(NONE);
  /** The words being given a link, while its box is open. */
  const [linking, setLinking] = useState<LinkTarget | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => field.whenLinkAsked(() => setLinking(field.linkTarget())), [field]);

  useEffect(() => {
    if (!linking) return;
    field.showTarget(linking);
    // Pressing anywhere else is done with the link, then with the text: an
    // address pasted in its box goes on the words before those are kept
    const onPress = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) flushSync(() => setLinking(null));
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      field.showTarget(null);
      window.removeEventListener('pointerdown', onPress, true);
    };
  }, [field, linking]);

  useEffect(
    () =>
      field.subscribe((next) =>
        setFormat((was) =>
          (Object.keys(next) as (keyof FieldFormat)[]).every((k) => was[k] === next[k])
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
      if (!at) return;
      bar.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
      // Room for the link's box: from the bar to the canvas's edge, and away from the text
      bar.dataset.side = at.side;
      bar.style.setProperty('--room', `${canvas.clientWidth - 8 - Math.round(at.x)}px`);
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

  const done = () => {
    field.root.focus({ preventScroll: true });
    setLinking(null);
  };

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Text"
      data-testid="text-format-bar"
      data-keeps-text-editor
      className="ui-island group absolute left-0 top-0 z-[101] flex items-center gap-0.5 p-1 will-change-transform"
      style={{ visibility: 'hidden' }}
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        // (Off to another window to copy the address: still here on return)
        if (!document.hasFocus()) return;
        if (!ref.current?.contains(to) && !field.root.contains(to)) onLeave();
      }}
    >
      <FormatButtons
        value={format}
        onPick={(picked) => (isTextMark(picked) ? field.toggle(picked) : field.toggleList(picked))}
      />
      <IconButton
        label="Link"
        shortcut={shortcut('Mod+K')}
        icon={Link2}
        tipSide="top"
        pressed={!!format.link}
        aria-expanded={!!linking}
        onClick={() => (linking ? done() : setLinking(field.linkTarget()))}
      />
      {linking && (
        <div className="ui-popover absolute left-[min(0px,calc(var(--room)-18rem))] w-72 p-2 group-data-[side=above]:bottom-full group-data-[side=below]:top-full group-data-[side=above]:mb-1.5 group-data-[side=below]:mt-1.5">
          <LinkPicker
            link={linking.link ?? undefined}
            on={null}
            onPick={(link, name) => field.setLink(linking, link, name)}
            onClose={done}
          />
        </div>
      )}
    </div>
  );
}
