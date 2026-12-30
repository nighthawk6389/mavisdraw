import type {
  ConnectorBinding,
  LinearElement,
  MavisElement,
  Point,
  RectangleElement,
  StencilId,
  TextElement,
} from '@mavisdraw/types';
import type { MermaidSequence, ParticipantKind } from '@mavisdraw/compat';
import { connectorLabelRoom, type FormattedText, type LineRoom } from '@mavisdraw/math';
import { LABEL_PADDING } from '@mavisdraw/export/library';
import { useDiagramStore } from '../stores/diagramStore';
import { preferredFont, useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { flushPendingSaves } from '../services/saveTracker';
import { makeLabel } from '../editor/elementFactory';
import { colourNewShape } from '../editor/patternStyle';
import { wrappedTextSize } from '../utils/textLayout';
import { unionVisualBounds } from '../components/canvas/HitTesting';
import { CROSS, HEAD, layoutSequence, type MessageEnd, type SequenceWords } from './sequenceLayout';

/** The room there is for words above a line that's `across` long. */
const roomAbove = (across: number): LineRoom =>
  connectorLabelRoom({
    points: [
      [0, 0],
      [across, 0],
    ],
    labelOffset: [0, -1],
  });

/** How large each kind of words is, and how wide before they go on to another line. */
const WORDS: Record<SequenceWords, { size: number; wide: LineRoom }> = {
  name: { size: 16, wide: 280 },
  message: { size: 14, wide: roomAbove(0) },
  note: { size: 14, wide: 260 },
  guard: { size: 14, wide: 420 },
  title: { size: 20, wide: 600 },
};

const ICONS: Partial<Record<ParticipantKind, string>> = {
  actor: 'user',
  database: 'database',
  boundary: 'app-window',
  control: 'cog',
  entity: 'file-text',
  collections: 'boxes',
  queue: 'list-ordered',
};
/** …and the room it takes beside its name. */
const iconBeside = (kind: ParticipantKind) => (ICONS[kind] ? HEAD * 0.75 + LABEL_PADDING : 0);

/** What's behind a note, and a block's word. */
const NOTE = { fill: '#fff9db', stroke: '#e8c547' };
const QUIET = '#868e96';
const NO_FILL = { backgroundColor: 'transparent', fillStyle: 'none' as const };

const sizeOf = ({ text, runs }: FormattedText, as: SequenceWords, across?: number) => {
  const { size } = WORDS[as];
  const wide = across === undefined ? WORDS[as].wide : roomAbove(across);
  // (Names are in bold: how each is told from what's said)
  const shown = as === 'name' ? (runs ?? [{ text }]).map((r) => ({ ...r, bold: true })) : runs;
  const { width, height } = wrappedTextSize(text, wide, size, preferredFont(), 1.25, shown);
  return { width: Math.ceil(width) + 2, height };
};

/** Everything a sequence diagram draws, with its top's middle at `at`. */
export function buildSequence(
  sequence: MermaidSequence,
  diagramId: string,
  at: Point,
): MavisElement[] {
  const store = useElementsStore.getState();
  const layout = layoutSequence(sequence, sizeOf, iconBeside);
  const lines = Array.from(layout.lines.values());
  const left = Math.min(...lines.map((line) => line.x));
  const right = Math.max(...lines.map((line) => line.x + line.width));
  const [dx, dy] = [Math.round(at.x - (left + right) / 2), Math.round(at.y)];

  const made: MavisElement[] = [];
  const add = <T extends MavisElement>(el: T): T => {
    made.push(el);
    return el;
  };
  type Box = { x: number; y: number; width: number; height: number };
  const box = (
    { x, y, width, height }: Box,
    look: Partial<RectangleElement> = {},
    stencil?: StencilId,
  ): RectangleElement =>
    ({
      ...store.createElement('rectangle', diagramId, x + dx, y + dy, width, height),
      ...look,
      ...(stencil ? { stencil } : {}),
    }) as RectangleElement;
  const label = (on: MavisElement, { text, runs }: FormattedText, as: SequenceWords) => {
    const words = add(makeLabel(diagramId, on, text, WORDS[as].size, runs));
    on.boundElements = [...on.boundElements, { id: words.id, type: 'text' }];
    return words;
  };
  const free = (
    { text, runs }: FormattedText,
    { x, y, width, height }: Box,
    as: SequenceWords,
    look: Partial<TextElement> = {},
  ) =>
    add({
      ...(store.createElement('text', diagramId, x + dx, y + dy, width, height) as TextElement),
      text,
      ...(runs ? { runs } : {}),
      fontSize: WORDS[as].size,
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      ...look,
    } as TextElement);

  /** A line with no heads, held to nothing. */
  const plainLine = (x: number, y: number, w: number, h: number) =>
    ({
      ...store.createElement('line', diagramId, x + dx, y + dy, w, Math.abs(h)),
      points: [
        [0, 0],
        [w, h],
      ],
      routingMode: 'straight',
      startArrowhead: 'none',
      endArrowhead: 'none',
      strokeStyle: 'solid',
    }) as LinearElement;

  // From the back: who belongs together, then bands of colour (the outer ones first)
  for (const { box: round, title, color } of layout.groups) {
    const look = color
      ? { backgroundColor: color, fillStyle: 'solid' as const, strokeColor: QUIET }
      : { ...NO_FILL, strokeColor: QUIET };
    const group = add(box(round, { ...look, strokeWidth: 1, strokeStyle: 'solid' }));
    if (title) {
      const size = sizeOf({ text: title }, 'note');
      const x = round.x + round.width / 2 - size.width / 2;
      const bold = [{ text: title, bold: true }];
      const words = free({ text: title, runs: bold }, { x, y: round.y + 8, ...size }, 'note');
      group.groupIds = words.groupIds = [`${group.id}-box`];
    }
  }
  for (const { box: round, color } of [...layout.bands].reverse()) {
    const fill = color ?? '#f1f3f5';
    add(box(round, { backgroundColor: fill, fillStyle: 'solid', strokeWidth: 0, roundness: 4 }));
  }
  // Who takes part, with the bars where they're busy
  const lineOf = new Map<string, RectangleElement>();
  for (const { id, name, kind } of sequence.participants.values()) {
    const { gone, ...round } = layout.lines.get(id)!;
    const line = add(box(round, {}, 'lifeline'));
    const icon = ICONS[kind];
    if (icon) line.icon = icon;
    colourNewShape(line, { type: 'rectangle', stencil: 'lifeline' });
    label(line, { ...name, runs: name.runs ?? [{ text: name.text, bold: true }] }, 'name');
    lineOf.set(id, line);
    if (!gone) continue;
    // A cross where someone who's done ends
    line.groupIds = [`${line.id}-line`];
    const [x, y] = [round.x + round.width / 2, round.y + round.height];
    for (const down of [1, -1]) {
      const stroke = plainLine(x - CROSS, y - CROSS * down, CROSS * 2, CROSS * 2 * down);
      add({ ...stroke, strokeColor: line.strokeColor, strokeWidth: 2, groupIds: line.groupIds });
    }
  }
  const bars = layout.bars.map(({ who, box: round }) => {
    const line = lineOf.get(who)!;
    const bar = add(box(round, { roundness: 0, strokeWidth: 1.5, strokeStyle: 'solid' }));
    Object.assign(bar, {
      strokeColor: line.strokeColor,
      backgroundColor: line.backgroundColor === 'transparent' ? '#ffffff' : line.backgroundColor,
      fillStyle: 'solid',
    });
    bar.groupIds = line.groupIds = [`${line.id}-line`];
    return bar;
  });

  // Blocks over the lines, for the word in their corner to be read; what's in them shows through
  for (const { kind, box: round, guards, dividers } of [...layout.fragments].reverse()) {
    const outline = { strokeColor: QUIET, strokeWidth: 1.5, strokeStyle: 'solid' as const };
    const fill = { backgroundColor: '#f1f3f5', fillStyle: 'solid' as const };
    const block = add(box(round, { ...outline, ...fill }, 'titled-box'));
    const parts: MavisElement[] = [block];
    label(block, { text: kind, runs: [{ text: kind, bold: true }] }, 'guard');
    for (const y of dividers) {
      const between = plainLine(round.x, y, round.width, 0);
      parts.push(add({ ...between, ...outline, strokeStyle: 'dashed' }));
    }
    for (const { words, box: where } of guards) parts.push(free(words, where, 'guard'));
    if (parts.length > 1) for (const part of parts) part.groupIds = [`${block.id}-block`];
  }

  /** Held to a line (or a bar on it) at the height it is. */
  const holdTo = (
    { who, bar }: MessageEnd,
    x: number,
    y: number,
  ): [MavisElement, ConnectorBinding] => {
    const on = bar ? bars[bar.index] : lineOf.get(who)!;
    const across = bar ? bar.side : Math.min(1, Math.max(0, (x - on.x) / on.width));
    const down = Math.min(1, Math.max(0, (y - on.y) / on.height));
    return [on, { elementId: on.id, gap: 0, anchor: [across, down], fixed: true }];
  };
  for (const { message, words, from, to, start, end, loop, labelOffset } of layout.messages) {
    const [x, y] = [start.x + dx, start.y + dy];
    const [w, h] = [end.x - start.x, end.y - start.y];
    const [a, startBinding] = holdTo(from, x, y);
    const [b, endBinding] = holdTo(to, x + w, y + h);
    const out = (loop ?? 0) + Math.max(0, w);
    const arrow = add({
      ...(store.createElement(
        'arrow',
        diagramId,
        x,
        y,
        loop ? out : Math.abs(w),
        h,
      ) as LinearElement),
      points: loop
        ? [
            [0, 0],
            [out, 0],
            [out, h],
            [w, h],
          ]
        : [
            [0, 0],
            [w, h],
          ],
      routingMode: loop ? 'elbow' : 'straight',
      ...(loop ? { elbowManualRoute: true } : {}),
      autoRoute: false,
      startBinding,
      endBinding,
      startArrowhead: message.heads[0],
      endArrowhead: message.heads[1],
      strokeStyle: message.dotted ? 'dashed' : 'solid',
      ...(labelOffset ? { labelOffset } : {}),
    } as LinearElement);
    a.boundElements = [...a.boundElements, { id: arrow.id, type: 'arrow' }];
    if (b !== a) b.boundElements = [...b.boundElements, { id: arrow.id, type: 'arrow' }];
    // (Beside its loop, lines of words start under each other)
    if (words) label(arrow, words, 'message').textAlign = loop ? 'left' : 'center';
  }
  for (const { words, box: round } of layout.notes) {
    const look = { backgroundColor: NOTE.fill, strokeColor: NOTE.stroke, strokeWidth: 1.5 };
    label(add(box(round, { ...look, fillStyle: 'solid', roundness: 2 })), words, 'note');
  }
  if (layout.title) {
    const { text, box: where } = layout.title;
    free({ text, runs: [{ text, bold: true }] }, where, 'title');
  }
  return made;
}

/** Put a Mermaid sequence diagram on the open diagram, its middle at `at`, as one undo step. */
export function importMermaidSequence(sequence: MermaidSequence, at: Point): { elements: number } {
  const store = useElementsStore.getState();
  const made = buildSequence(sequence, useDiagramStore.getState().activeDiagramId, { x: 0, y: 0 });
  const box = unionVisualBounds(made);
  if (!box) return { elements: 0 };
  const by = {
    x: Math.round(at.x - box.x - box.width / 2),
    y: Math.round(at.y - box.y - box.height / 2),
  };
  store.pushHistory();
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    for (const el of made) next.set(el.id, { ...el, x: el.x + by.x, y: el.y + by.y });
    return { elements: next };
  });
  const own = made.filter((el) => !(el.type === 'text' && el.containerId));
  useSelectionStore.getState().selectMultiple(own.map((el) => el.id));
  flushPendingSaves().catch(() => {});
  return { elements: made.length };
}
