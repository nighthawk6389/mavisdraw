import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  Baseline,
  Bold,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  Strikethrough,
  Underline,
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
import { placeBar, watchOverCanvas } from './placeToolbar';
import { Swatches } from './ColorPicker';
import { isNote } from '../../editor/notes';
import { HIGHLIGHT_COLORS, STROKE_COLORS } from '../../editor/styleChanges';

type Format = TextMark | ListKind;

const BUTTONS: { format: Format; label: string; keys: string; icon: LucideIcon }[] = [
  { format: 'bold', label: 'Bold', keys: 'Mod+B', icon: Bold },
  { format: 'italic', label: 'Italic', keys: 'Mod+I', icon: Italic },
  { format: 'underline', label: 'Underline', keys: 'Mod+U', icon: Underline },
  { format: 'strike', label: 'Strikethrough', keys: 'Mod+Shift+X', icon: Strikethrough },
  { format: 'code', label: 'Code', keys: 'Mod+E', icon: Code },
  { format: 'bullet', label: 'Bulleted list', keys: 'Mod+Shift+8', icon: List },
  { format: 'number', label: 'Numbered list', keys: 'Mod+Shift+7', icon: ListOrdered },
];

/** The formats and the two kinds of list, for whatever text they're put by. */
export function FormatButtons({
  value,
  onPick,
  oneLine = false,
  inPanel = false,
}: {
  value: Record<TextMark, boolean> & { list: ListKind | null };
  onPick: (format: Format) => void;
  /** For names, which have no lists in them. */
  oneLine?: boolean;
  /** All in the width of a panel, names on hover included (it would scroll sideways). */
  inPanel?: boolean;
}) {
  const on = (format: Format) => (isTextMark(format) ? value[format] : value.list === format);
  return (
    <div role="group" aria-label="Text format" className="flex items-center gap-0.5">
      {BUTTONS.filter((b) => !oneLine || isTextMark(b.format)).map(
        ({ format, label, keys, icon }, i) => (
          <IconButton
            key={format}
            label={label}
            shortcut={shortcut(keys)}
            icon={icon}
            tipSide="top"
            pressed={on(format)}
            onClick={() => onPick(format)}
            className={inPanel ? '!size-7' : ''}
            data-tip-align={inPanel ? (i < 2 ? 'start' : i > 4 ? 'end' : undefined) : undefined}
          />
        ),
      )}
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
  oneLine = false,
  canvasRef,
  onLeave,
}: {
  field: RichTextField;
  /** What the text is written in: its shape, or the text itself. */
  aroundId: string;
  /** A name: no lists in it, and no links (what it's of has one). */
  oneLine?: boolean;
  canvasRef: RefObject<HTMLElement | null>;
  /** The keyboard went from here to somewhere that isn't the text. */
  onLeave: () => void;
}) {
  const [format, setFormat] = useState<FieldFormat>(NONE);
  /** The words being given a link, while its box is open. */
  const [linking, setLinking] = useState<LinkTarget | null>(null);
  const [colouring, setColouring] = useState(false);
  const onNote = useElementsStore((s) => isNote(s.elements.get(aroundId)));
  const linkOpen = linking !== null;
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
      placeBar(
        bar,
        canvas,
        { x: left, y: top, width: right - left, height: bottom - top },
        inShape ? 'handles' : 'near',
      );
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(place);
    };
    place();
    const observer = new ResizeObserver(schedule);
    observer.observe(field.root);
    if (canvasRef.current) observer.observe(canvasRef.current);
    const stops = [
      watchOverCanvas(schedule),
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
    // (What opens from it is placed as it opens)
  }, [field, aroundId, canvasRef, linkOpen, colouring]);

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
      className="ui-island ui-chrome absolute left-0 top-0 z-[101] flex items-center gap-0.5 p-1 will-change-transform"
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
        oneLine={oneLine}
        onPick={(picked) => (isTextMark(picked) ? field.toggle(picked) : field.toggleList(picked))}
      />
      <IconButton
        label="Text colour"
        icon={Baseline}
        tipSide="top"
        pressed={!!format.color || !!format.highlight}
        aria-expanded={colouring}
        onClick={() => {
          setLinking(null);
          setColouring(!colouring);
        }}
      />
      {!oneLine && (
        <IconButton
          label="Link"
          shortcut={shortcut('Mod+K')}
          icon={Link2}
          tipSide="top"
          pressed={!!format.link}
          aria-expanded={!!linking}
          onClick={() => {
            setColouring(false);
            if (linking) done();
            else setLinking(field.linkTarget());
          }}
        />
      )}
      {colouring && (
        // Pressing here leaves the words selected, to try one colour after another
        <div data-popover className="ui-popover absolute w-56 overflow-y-auto p-2.5">
          <p className="mb-1 text-[11px] font-medium text-ui-subtle">Words</p>
          <Swatches
            label="Words"
            colors={STROKE_COLORS}
            role="stroke"
            onPaper={onNote}
            value={format.color}
            none={{
              name: 'As the rest',
              current: !format.color,
              onPick: () => field.setLook({ color: null }),
            }}
            onPick={(color) => field.setLook({ color })}
          />
          <p className="mb-1 mt-2.5 text-[11px] font-medium text-ui-subtle">Highlight</p>
          <Swatches
            label="Highlight"
            colors={HIGHLIGHT_COLORS}
            role="fill"
            onPaper={onNote}
            value={format.highlight}
            none={{
              name: 'None',
              current: !format.highlight,
              onPick: () => field.setLook({ highlight: null }),
            }}
            onPick={(highlight) => field.setLook({ highlight })}
          />
        </div>
      )}
      {linking && (
        <div data-popover className="ui-popover absolute w-72 overflow-y-auto p-2">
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
