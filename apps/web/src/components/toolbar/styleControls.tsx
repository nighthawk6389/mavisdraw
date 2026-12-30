import type { ReactNode } from 'react';
import { TONE_OUTLINE } from '@mavisdraw/export/library';
import { arrowheadParts } from '@mavisdraw/math';
import type {
  Arrowhead,
  FontFamily,
  LabelSide,
  RoutingMode,
  StrokeStyle,
  TextAlign,
  VerticalAlign,
} from '@mavisdraw/types';
import * as actions from '../../editor/actions';

/**
 * The style controls the panel and the toolbar by the selection share: the
 * same choices, drawn the same, in both.
 */

/** Small drawings for buttons that a word or a glyph says badly (16×16, stroked). */
const ICON_PATHS: Record<string, string> = {
  // Text, horizontally: lines of text against one side, or centred
  'text-left': 'M2 4h12M2 8h8M2 12h10',
  'text-center': 'M2 4h12M4 8h8M3 12h10',
  'text-right': 'M2 4h12M6 8h8M4 12h10',
  // Text, vertically: where in the shape it sits
  'text-top': 'M2 2h12v12H2zM5 5h6',
  'text-middle': 'M2 2h12v12H2zM5 8h6',
  'text-bottom': 'M2 2h12v12H2zM5 11h6',
  // A shape's label: in it, or beside one of its sides
  'label-inside': 'M2 3h12v10H2zM5 8h6',
  'label-top': 'M4 6h8v8H4zM3 2h10',
  'label-bottom': 'M4 2h8v8H4zM3 14h10',
  'label-left': 'M8 4h7v8H8zM1 6h4M1 10h4',
  'label-right': 'M1 4h7v8H1zM11 6h4M11 10h4',
  // Lining shapes up: an edge, and two shapes against it
  left: 'M2 1v14M4 4h9M4 11h5',
  'center-horizontal': 'M8 1v14M3 4h10M5 11h6',
  right: 'M14 1v14M3 4h9M7 11h5',
  top: 'M1 2h14M4 4v9M11 4v5',
  'center-vertical': 'M1 8h14M4 3v10M11 5v6',
  bottom: 'M1 14h14M4 3v9M11 7v5',
  // Equal gaps: two edges, and a shape midway
  'space-horizontal': 'M2 2v12M14 2v12M8 5v6',
  'space-vertical': 'M2 2h12M2 14h12M5 8h6',
};

export function StyleIcon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <path
        d={ICON_PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={/^(text|label)-/.test(name) ? 1.5 : 2}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** One of a row of choices; the current one is lit. */
export function Choice({
  label,
  title = label,
  pressed,
  onClick,
  className = 'px-2.5',
  children,
}: {
  label: string;
  title?: string;
  pressed: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`flex h-7 items-center justify-center rounded-md border text-xs font-medium transition-colors ${className} ${
        pressed
          ? 'border-ui-accent bg-ui-accent-soft text-ui-accent'
          : 'border-ui-border text-ui-muted hover:bg-ui-hover'
      }`}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={title}
    >
      {children}
    </button>
  );
}

const LINE = 'M2 6H26';

const STROKE_WIDTHS = [
  { value: 1, label: 'Thin' },
  { value: 2, label: 'Normal' },
  { value: 4, label: 'Bold' },
  { value: 6, label: 'Extra bold' },
];

export function StrokeWidths({
  value,
  onPick,
}: {
  value: number | null;
  onPick: (width: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {STROKE_WIDTHS.map((w) => (
        <Choice
          key={w.value}
          label={w.label}
          // (A shape coloured by what it is has a finer one, unless another's picked)
          pressed={value === w.value || (w.value === 2 && value === TONE_OUTLINE)}
          onClick={() => onPick(w.value)}
        >
          {/* The line itself, at that width */}
          <svg viewBox="0 0 28 12" width={24} height={12} aria-hidden="true">
            <path d={LINE} stroke="currentColor" strokeWidth={w.value} strokeLinecap="round" />
          </svg>
        </Choice>
      ))}
    </div>
  );
}

// ("Line": a fill can be solid too, in the same panel)
const STROKE_STYLES: { value: StrokeStyle; label: string; dash?: string }[] = [
  { value: 'solid', label: 'Solid line' },
  { value: 'dashed', label: 'Dashed line', dash: '6 4' },
  { value: 'dotted', label: 'Dotted line', dash: '0.1 4.5' },
];

export function StrokeStyles({
  value,
  onPick,
}: {
  value: StrokeStyle | null;
  onPick: (style: StrokeStyle) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {STROKE_STYLES.map((s) => (
        <Choice
          key={s.value}
          label={s.label}
          pressed={value === s.value}
          onClick={() => onPick(s.value)}
        >
          <svg viewBox="0 0 28 12" width={24} height={12} aria-hidden="true">
            <path
              d={LINE}
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeDasharray={s.dash}
            />
          </svg>
        </Choice>
      ))}
    </div>
  );
}

export const FONT_FAMILIES: { value: FontFamily; label: string }[] = [
  { value: 'hand-drawn', label: 'Hand-drawn' },
  { value: 'sans-serif', label: 'Sans-serif' },
  { value: 'serif', label: 'Serif' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'monospace', label: 'Monospace' },
];

const TEXT_ALIGNS: { value: TextAlign; label: string }[] = [
  { value: 'left', label: 'Align text left' },
  { value: 'center', label: 'Centre text' },
  { value: 'right', label: 'Align text right' },
];

const VERTICAL_ALIGNS: { value: VerticalAlign; label: string }[] = [
  { value: 'top', label: 'Text at the top' },
  { value: 'middle', label: 'Text in the middle' },
  { value: 'bottom', label: 'Text at the bottom' },
];

export function TextAligns({
  value,
  onPick,
}: {
  value: TextAlign | null;
  onPick: (align: TextAlign) => void;
}) {
  return (
    <div className="flex gap-1">
      {TEXT_ALIGNS.map((a) => (
        <Choice
          key={a.value}
          label={a.label}
          pressed={value === a.value}
          onClick={() => onPick(a.value)}
        >
          <StyleIcon name={`text-${a.value}`} />
        </Choice>
      ))}
    </div>
  );
}

export function VerticalAligns({
  value,
  onPick,
}: {
  value: VerticalAlign | null;
  onPick: (align: VerticalAlign) => void;
}) {
  return (
    <div className="flex gap-1">
      {VERTICAL_ALIGNS.map((a) => (
        <Choice
          key={a.value}
          label={a.label}
          pressed={value === a.value}
          onClick={() => onPick(a.value)}
        >
          <StyleIcon name={`text-${a.value}`} />
        </Choice>
      ))}
    </div>
  );
}

const LABEL_SIDES: { value: LabelSide | null; label: string }[] = [
  { value: null, label: 'Label inside' },
  { value: 'bottom', label: 'Label below' },
  { value: 'top', label: 'Label above' },
  { value: 'left', label: 'Label to the left' },
  { value: 'right', label: 'Label to the right' },
];

/** Where a shape's label goes; `value` is undefined when the shapes differ. */
export function LabelSides({
  value,
  onPick,
}: {
  value: LabelSide | null | undefined;
  onPick: (side: LabelSide | null) => void;
}) {
  return (
    <div className="flex gap-1">
      {LABEL_SIDES.map((s) => (
        <Choice
          key={s.label}
          label={s.label}
          pressed={value === s.value}
          onClick={() => onPick(s.value)}
          className="px-2"
        >
          <StyleIcon name={`label-${s.value ?? 'inside'}`} />
        </Choice>
      ))}
    </div>
  );
}

export const ROUTING_MODES: { value: RoutingMode | 'auto'; label: string; title: string }[] = [
  { value: 'straight', label: 'Straight', title: 'A straight line' },
  { value: 'curved', label: 'Curved', title: 'A curve (through its bends, if bent)' },
  { value: 'elbow', label: 'Elbow', title: 'Square corners, around shapes in the way' },
  {
    value: 'auto',
    label: 'Auto',
    title: 'Straight when the way is clear, around shapes when it isn’t',
  },
];

const ARROWHEADS: { value: Arrowhead; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'triangle-outline', label: 'Outlined triangle' },
  { value: 'dot', label: 'Dot' },
  { value: 'circle', label: 'Outlined circle' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'diamond-outline', label: 'Outlined diamond' },
  { value: 'bar', label: 'Bar' },
  { value: 'one', label: 'Exactly one' },
  { value: 'many', label: 'Many' },
  { value: 'one-or-many', label: 'One or many' },
  { value: 'zero-or-one', label: 'Zero or one' },
  { value: 'zero-or-many', label: 'Zero or many' },
];

/** The end of a line with this head, pointing right (or left, for a start). */
export function ArrowheadIcon({
  kind,
  end,
  width = 24,
}: {
  kind: Arrowhead;
  end: 'start' | 'end';
  width?: number;
}) {
  const tip = end === 'end' ? 24 : 2;
  const parts = arrowheadParts(kind, [tip, 7], end === 'end' ? 0 : Math.PI, 1.5);
  return (
    <svg
      viewBox="0 0 26 14"
      width={width}
      height={(width * 14) / 26}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 7H24" />
      {parts.map(({ d, fill }, i) => (
        <path
          key={i}
          d={d}
          fill={
            fill === 'ink' ? 'currentColor' : fill === 'paper' ? 'rgb(var(--ui-surface))' : 'none'
          }
        />
      ))}
    </svg>
  );
}

/** Every head an end can have. */
export function Arrowheads({
  end,
  value,
  onPick,
}: {
  end: 'start' | 'end';
  value: Arrowhead | null;
  onPick: (head: Arrowhead) => void;
}) {
  const title = end === 'start' ? 'Start arrowhead' : 'End arrowhead';
  return (
    <div className="grid grid-cols-5 gap-1">
      {ARROWHEADS.map((head) => (
        <Choice
          key={head.value}
          label={`${title}: ${head.label}`}
          title={head.label}
          pressed={value === head.value}
          onClick={() => onPick(head.value)}
          className="px-0"
        >
          <ArrowheadIcon kind={head.value} end={end} />
        </Choice>
      ))}
    </div>
  );
}

/** Line several shapes up, or space three or more out evenly. */
export function ArrangeButtons({ count }: { count: number }) {
  const button = (label: string, icon: string, onClick: () => void) => (
    <button
      key={icon}
      type="button"
      className="ui-btn ui-btn-secondary ui-btn-sm flex items-center justify-center"
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      <StyleIcon name={icon} />
    </button>
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-3 gap-1">
        {actions.ALIGN_SHORTCUTS.map((a) =>
          button(`${a.label} (${a.keys})`, a.alignment, () => actions.align(a.alignment)),
        )}
      </div>
      {count >= 3 && (
        <div className="grid grid-cols-2 gap-1">
          {button('Equal gaps across (Shift+Alt+H)', 'space-horizontal', () =>
            actions.distribute('horizontal'),
          )}
          {button('Equal gaps down (Shift+Alt+V)', 'space-vertical', () =>
            actions.distribute('vertical'),
          )}
        </div>
      )}
    </div>
  );
}
