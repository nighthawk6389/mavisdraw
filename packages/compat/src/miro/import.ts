import type {
  ConnectorBinding,
  Diagram,
  FrameElement,
  ImageElement,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
  TextRun,
} from '@mavisdraw/types';
import { formatted, FRAME_STROKE, textRuns, webLink, type FormattedText } from '@mavisdraw/math';
import {
  inkOn,
  labelRoom,
  nearestOnOutline,
  outlineExit,
  turnAbout,
} from '@mavisdraw/export/library';
import { estimate, type Measure, type Words } from '../drawio/labels';
import { blank, type Box } from '../drawio/shapes';
import { heldAt, outlineAt } from '../ends';
import { ungrouped } from '../groups';
import { readLabelHtml } from '../html';
import type {
  MiroBoard,
  MiroBoardConnector,
  MiroBoardEnd,
  MiroBoardItem,
  MiroLeftOut,
} from './board';
import {
  arrowEnd,
  colourIn,
  dashes,
  fontIn,
  NOTE_PAPER,
  numberIn,
  paintOf,
  routing,
  shapeLook,
} from './looks';
import { mindMapBoard } from './mindMap';

/**
 * A Miro board, read through its REST API, as a diagram here: everything
 * where it is there, arrows joined to what they join. Miro doesn't say what's
 * on top of what, so the larger of two things is behind the smaller.
 */

const INK = '#1a1a1a';
const LINE_HEIGHT = 1.25;
/** What Miro makes them where it doesn't say. */
const USUAL: Record<string, [width: number, height: number]> = {
  sticky_note: [199, 199],
  card: [320, 94],
  app_card: [320, 94],
  text: [0, 0],
};

interface Reading {
  diagramId: string;
  measure: Measure;
  newId: () => string;
}

type Look = Partial<Pick<TextElement, 'textAlign' | 'verticalAlign' | 'strokeColor'>> &
  Pick<Words, 'fontSize'> &
  Partial<Pick<Words, 'fontFamily'>>;

export function importFromMiro(
  given: MiroBoard,
  { measure = estimate }: { measure?: Measure } = {},
): { diagrams: Diagram[]; elements: MavisElement[]; leftOut: MiroLeftOut } {
  let made = 0;
  const stamp = Date.now();
  const newId = () => `imp-${stamp}-${++made}`;
  const diagramId = newId();
  const reading: Reading = { diagramId, measure, newId };
  const leftOut: MiroLeftOut = {};
  const leave = (what: string) => (leftOut[what] = (leftOut[what] ?? 0) + 1);

  const board = given.mindMap?.length ? mindMapBoard(given, measure) : given;
  const items = new Map<string, MiroBoardItem>();
  for (const item of board.items) if (item?.id) items.set(String(item.id), item);
  const groups = groupsOf(board);

  /** What stands for each item: its shape, and the label in it. */
  const shapes = new Map<string, MavisElement>();
  const placed: { shape: MavisElement; label: TextElement | null }[] = [];
  for (const [id, item] of items) {
    const box = boxOf(item, items);
    if (!box) {
      leave('in-unknown');
      continue;
    }
    const read = readItem(item, box, board, reading);
    if (!read) {
      leave(item.type === 'image' ? 'picture' : String(item.type || 'unknown'));
      continue;
    }
    const [shape, label = null] = read;
    shape.groupIds = groups.get(id) ?? [];
    shapes.set(id, shape);
    placed.push({ shape, label });
  }

  const area = ({ shape }: (typeof placed)[number]) => shape.width * shape.height;
  const rank = ({ shape }: (typeof placed)[number]) => (shape.type === 'frame' ? 0 : 1);
  placed.sort((a, b) => rank(a) - rank(b) || area(b) - area(a));

  const elements: MavisElement[] = placed.flatMap(({ shape, label }) => {
    if (!label) return [shape];
    shape.boundElements.push({ id: label.id, type: 'text' });
    return [shape, label];
  });
  for (const connector of board.connectors) {
    const ends = [connector?.startItem, connector?.endItem];
    if (!ends[0]?.id || !ends[1]?.id) {
      leave('loose-arrow');
      continue;
    }
    const [from, to] = ends.map((end) => shapes.get(String(end!.id)));
    if (!from || !to) leave('unjoined-arrow');
    else elements.push(...readConnector(connector, from, to, reading));
  }

  const diagram: Diagram = {
    id: diagramId,
    projectId: 'imported',
    parentDiagramId: null,
    parentPortalId: null,
    title: board.name.trim() || 'Imported from Miro',
    viewBackgroundColor: '#ffffff',
    gridEnabled: false,
    gridSize: 20,
    renderMode: 'clean',
    layers: [
      { id: 'default', name: 'Layer 1', isVisible: true, isLocked: false, opacity: 100, order: 0 },
    ],
    createdBy: 'import',
    createdAt: stamp,
    updatedAt: stamp,
  };
  return { diagrams: [diagram], elements: ungrouped(elements), leftOut };
}

/** The groups each item is in, the outermost (the largest) first. */
function groupsOf(board: MiroBoard): Map<string, string[]> {
  const of = new Map<string, string[]>();
  const bySize = [...(board.groups ?? [])].sort((a, b) => b.items.length - a.items.length);
  for (const { id, items } of bySize) {
    for (const item of items) of.set(item, [...(of.get(item) ?? []), `miro-${id}`]);
  }
  return of;
}

/** Where an item is on the board. Null: it's in something there's no place for. */
function boxOf(
  item: MiroBoardItem,
  items: ReadonlyMap<string, MiroBoardItem>,
  deep = 0,
): Box | null {
  const [usualWidth, usualHeight] = USUAL[item.type] ?? [100, 100];
  const width = Math.max(0, numberIn(item.geometry?.width, usualWidth));
  const height = Math.max(
    0,
    numberIn(item.geometry?.height, usualHeight && (width * usualHeight) / usualWidth),
  );
  let x = numberIn(item.position?.x, 0);
  let y = numberIn(item.position?.y, 0);
  if (item.parent?.id && item.position?.relativeTo !== 'canvas_center') {
    const parent = items.get(String(item.parent.id));
    const at = parent?.type === 'frame' && deep < 20 ? boxOf(parent, items, deep + 1) : null;
    if (!at) return null;
    x += at.x;
    y += at.y;
  }
  return { x: x - width / 2, y: y - height / 2, width, height };
}

const wordIn = (value: unknown): string => (typeof value === 'string' ? value : '');
const html = (value: unknown): FormattedText => readLabelHtml(wordIn(value), {}, { colours: true });

/** An item as a shape, and the words in it. Null: there's nothing of it to show. */
function readItem(
  item: MiroBoardItem,
  box: Box,
  board: MiroBoard,
  reading: Reading,
): [MavisElement, (TextElement | null)?] | null {
  const data = item.data ?? {};
  const style = item.style ?? {};
  const base = {
    ...blank(reading.newId(), reading.diagramId),
    ...box,
    angle: radians(numberIn(item.geometry?.rotation, 0)),
  };
  const rectangle = (more: Partial<RectangleElement>) =>
    ({ ...base, type: 'rectangle', roundness: 0, ...more }) as RectangleElement;
  const words: Look = {
    fontSize: numberIn(style.fontSize, 14) || 14,
    fontFamily: fontIn(style.fontFamily),
    textAlign: sideIn(style.textAlign, 'center'),
    verticalAlign: heightIn(style.textAlignVertical, 'middle'),
    strokeColor: colourIn(style.color, 1, INK)!,
  };

  switch (item.type) {
    case 'shape': {
      if (!(box.width > 0) || !(box.height > 0)) return null;
      const { turned, ...look } = shapeLook(data.shape);
      const shape = { ...base, ...paintOf(style), ...look } as MavisElement;
      if (turned) shape.angle += Math.PI;
      return [shape, labelIn(shape, html(data.content), words, reading)];
    }

    case 'sticky_note': {
      const name = wordIn(style.fillColor);
      const named = Object.hasOwn(NOTE_PAPER, name) ? NOTE_PAPER[name] : null;
      const paper = named ?? colourIn(name, 1, null);
      const note = rectangle({
        stencil: 'sticky-note',
        backgroundColor: paper ?? NOTE_PAPER.light_yellow,
        fillStyle: 'solid',
        strokeWidth: 0,
      });
      // Miro writes on them as large as there's room for, and doesn't say how large that is
      // (In black on all its colours but one; `inkOn` for one it has no name for)
      const light = named ? name === 'black' : paper && inkOn(note.backgroundColor) === '#ffffff';
      const most = {
        ...words,
        fontSize: Math.round(box.width * 0.18),
        strokeColor: light ? '#ffffff' : INK,
      };
      return [note, labelIn(note, html(data.content), most, reading, 8 / most.fontSize)];
    }

    case 'text': {
      const said = html(data.content);
      if (!said.text.trim()) return null;
      const paper = style.fillColor ? colourIn(style.fillColor, style.fillOpacity, null) : null;
      // (A background no one sees: white, on white)
      if (!paper || paper === '#ffffff') return [freeText(base, said, words, box, reading)];
      const { height } = reading.measure(asWords(said, words), Math.max(1, box.width - 16));
      const tall = Math.max(box.height, height + 12);
      const behind = rectangle({
        y: box.y + (box.height - tall) / 2,
        height: tall,
        strokeWidth: 0,
        backgroundColor: paper,
        fillStyle: 'solid',
      });
      return [behind, labelIn(behind, said, words, reading)];
    }

    case 'frame': {
      const paper = colourIn(style.fillColor, 1, null);
      const filled = paper && paper !== '#ffffff';
      return [
        {
          ...base,
          type: 'frame',
          angle: 0,
          name: html(data.title).text.replace(/\s+/g, ' ').trim() || 'Frame',
          strokeColor: FRAME_STROKE,
          backgroundColor: filled ? paper : 'transparent',
          fillStyle: filled ? 'solid' : 'none',
        } as FrameElement,
      ];
    }

    case 'image': {
      const imageUrl = board.pictures?.get(String(item.id));
      if (!imageUrl || !(box.width > 0) || !(box.height > 0)) return null;
      return [
        {
          ...base,
          type: 'image',
          imageUrl,
          strokeWidth: 0,
          aspectRatio: box.width / box.height,
        } as ImageElement,
      ];
    }

    case 'card':
    case 'app_card': {
      const fields = Array.isArray(data.fields) ? (data.fields as { value?: unknown }[]) : [];
      const due = /^\d{4}-\d\d-\d\d/.exec(wordIn(data.dueDate))?.[0];
      const said = titled(html(data.title), [
        html(data.description),
        {
          text: fields
            .map((field) => wordIn(field?.value))
            .filter(Boolean)
            .join(' · '),
        },
        { text: due ? `Due ${due}` : '' },
      ]);
      return boxWith(said, {
        strokeColor: colourIn(style.cardTheme ?? style.fillColor, 1, '#2d9bf0')!,
        strokeWidth: 2,
        backgroundColor: '#ffffff',
        fillStyle: 'solid',
      });
    }

    case 'embed':
    case 'preview': {
      const link = webLink(wordIn(data.url));
      const said = titled(html(data.title || link || 'Embedded page'), [
        html(data.description),
        { text: data.title && link ? new URL(link).hostname : '' },
      ]);
      return boxWith(said, { ...PLAIN_BOX, ...(link ? { link } : {}) });
    }

    case 'document':
    case 'doc_format': {
      const words = html(data.content ?? data.html);
      const said = titled(html(data.title || (words.text ? '' : 'Document')), [words]);
      return boxWith(said, {
        ...PLAIN_BOX,
        ...(words.text ? {} : { stencil: 'document' as const }),
      });
    }

    default:
      return null;
  }

  /** A card: a box with a title and what's under it, larger on a larger one. */
  function boxWith(
    said: FormattedText,
    look: Partial<RectangleElement>,
  ): [MavisElement, TextElement | null] | null {
    if (!(box.width > 0) || !(box.height > 0)) return null;
    const card = rectangle({ roundness: 6, ...look });
    const fontSize = Math.max(8, Math.round(14 * Math.min(3, Math.max(0.5, box.width / 320))));
    return [
      card,
      labelIn(
        card,
        said,
        { ...words, fontSize, textAlign: 'left', strokeColor: INK },
        reading,
        0.5,
      ),
    ];
  }
}

const PLAIN_BOX = {
  strokeColor: '#c3c7d1',
  strokeWidth: 1,
  backgroundColor: '#ffffff',
  fillStyle: 'solid',
} satisfies Partial<RectangleElement>;

/** A bold title, and what's under it. */
function titled(title: FormattedText, under: FormattedText[]): FormattedText {
  const runs: TextRun[] = textRuns(title).map((run) => ({ ...run, bold: true }));
  for (const part of under) {
    if (!part.text.trim()) continue;
    if (runs.some((run) => run.text)) runs.push({ text: '\n' });
    runs.push(...textRuns(part));
  }
  return formatted(runs);
}

const radians = (degrees: number) => {
  const turn = ((degrees % 360) + 360) % 360;
  return ((turn > 180 ? turn - 360 : turn) * Math.PI) / 180;
};
const sideIn = (value: unknown, usual: TextElement['textAlign']) =>
  value === 'left' || value === 'right' || value === 'center' ? value : usual;
const heightIn = (value: unknown, usual: TextElement['verticalAlign']) =>
  value === 'top' || value === 'middle' || value === 'bottom' ? value : usual;

const asWords = (said: FormattedText, look: Look): Words => ({
  ...said,
  fontSize: look.fontSize,
  fontFamily: look.fontFamily ?? 'sans-serif',
  lineHeight: LINE_HEIGHT,
});

/**
 * A shape's words, as large as they were or, where they don't fit here, a
 * little smaller (down to `least` of it). Null when it says nothing.
 */
function labelIn(
  shape: MavisElement,
  said: FormattedText,
  look: Look,
  { measure, newId, diagramId }: Reading,
  least = 0.7,
): TextElement | null {
  if (!said.text.trim()) return null;
  const room = labelRoom({ ...shape, stencil: (shape as RectangleElement).stencil });
  let { fontSize } = look;
  const smallest = Math.min(fontSize, Math.max(8, fontSize * least));
  const fits = (size: number) => {
    const drawn = measure(asWords(said, { ...look, fontSize: size }), room.width);
    return drawn.word <= room.width && drawn.height <= room.height;
  };
  while (fontSize > smallest && !fits(fontSize)) fontSize = Math.max(smallest, fontSize - 1);
  // (However small, they don't: as they were, or for a note as small as they get)
  if (least >= 0.7 && !fits(fontSize)) ({ fontSize } = look);
  const words = asWords(said, { ...look, fontSize });
  const { height } = measure(words, room.width);
  const spare = Math.max(0, room.height - height);
  const down = { top: 0, middle: spare / 2, bottom: spare }[look.verticalAlign ?? 'middle'];
  return {
    ...blank(newId(), diagramId),
    type: 'text',
    ...words,
    ...room,
    y: room.y + down,
    height,
    angle: shape.angle,
    strokeColor: look.strokeColor ?? INK,
    textAlign: look.textAlign ?? 'center',
    verticalAlign: look.verticalAlign ?? 'middle',
    groupIds: [],
    containerId: shape.id,
  } as TextElement;
}

/** Words on their own: as wide as they are, or wrapped where they were. */
function freeText(
  base: ReturnType<typeof blank> & { angle: number },
  said: FormattedText,
  look: Look,
  box: Box,
  { measure }: Reading,
): TextElement {
  const words = asWords(said, look);
  const whole = measure(words);
  // (Our letters can be a little wider than those Miro made room for)
  const wraps = box.width > 0 && whole.width > box.width * 1.12;
  const { height } = wraps ? measure(words, box.width) : whole;
  const width = wraps ? box.width : whole.width;
  const spare = box.width - width;
  const across = { left: 0, center: spare / 2, right: spare }[look.textAlign ?? 'left'];
  return {
    ...base,
    type: 'text',
    ...words,
    x: box.x + across,
    y: box.y + (box.height - height) / 2,
    width,
    height,
    strokeColor: look.strokeColor ?? INK,
    textAlign: look.textAlign ?? 'left',
    verticalAlign: 'top',
    containerId: null,
    ...(wraps ? { autoResize: false } : {}),
  } as TextElement;
}

const middle = (el: Box) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });

/** Where an arrow's end is pinned to what it joins; nothing for one that faces where it goes. */
function pinned(el: MavisElement, end: MiroBoardEnd): Pick<ConnectorBinding, 'anchor' | 'fixed'> {
  const share = (value: unknown) => numberIn(value, NaN) / 100;
  const [across, down] = [share(end.position?.x), share(end.position?.y)];
  if (!Number.isFinite(across) || !Number.isFinite(down)) return {};
  const at = turnAbout(el, { x: el.x + across * el.width, y: el.y + down * el.height });
  const polys = outlineAt(el);
  const on = nearestOnOutline(polys, at.x, at.y);
  if (!on) return {};
  // Somewhere inside: here it's the whole of it that's joined
  const inside = across > 0.1 && across < 0.9 && down > 0.1 && down < 0.9;
  if (inside && on.distance > Math.min(el.width, el.height) * 0.15) return {};
  return heldAt(el, on);
}

/** An arrow, and what's written on it. */
function readConnector(
  given: MiroBoardConnector,
  from: MavisElement,
  to: MavisElement,
  { diagramId, measure, newId }: Reading,
): MavisElement[] {
  const style = given.style ?? {};
  const bindings = [
    { elementId: from.id, gap: 0, ...pinned(from, given.startItem!) },
    { elementId: to.id, gap: 0, ...pinned(to, given.endItem!) },
  ];
  const spot = (el: MavisElement, other: MavisElement, { anchor }: ConnectorBinding) => {
    if (anchor) {
      return turnAbout(el, { x: el.x + anchor[0] * el.width, y: el.y + anchor[1] * el.height });
    }
    const [at, next] = [middle(el), middle(other)];
    const hit = outlineExit(outlineAt(el), at.x, at.y, next.x, next.y);
    return hit ? { x: hit[0], y: hit[1] } : at;
  };
  const start = spot(from, to, bindings[0]);
  const end = spot(to, from, bindings[1]);
  const color = colourIn(style.strokeColor, 1, '#000000')!;
  const arrow = {
    ...blank(newId(), diagramId),
    type: 'arrow',
    ...start,
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
    points: [
      [0, 0],
      [end.x - start.x, end.y - start.y],
    ],
    strokeColor: color,
    strokeWidth: Math.max(0.5, numberIn(style.strokeWidth, 1)),
    strokeStyle: dashes(style.strokeStyle),
    routingMode: routing(given.shape),
    startArrowhead: arrowEnd(style.startStrokeCap, 'none'),
    endArrowhead: arrowEnd(style.endStrokeCap, 'triangle'),
    startBinding: bindings[0],
    endBinding: bindings[1],
  } as LinearElement;
  for (const el of new Set([from, to])) el.boundElements.push({ id: arrow.id, type: 'arrow' });

  // (One label here, however many there are: in the order they come along it)
  const captions = (given.captions ?? [])
    .map((caption) => ({
      said: html(caption?.content),
      at: Math.min(1, Math.max(0, numberIn(caption?.position, 50) / 100)),
    }))
    .filter(({ said }) => said.text.trim())
    .sort((a, b) => a.at - b.at);
  if (captions.length === 0) return [arrow];
  if (captions.length === 1 && captions[0].at !== 0.5) arrow.labelPosition = captions[0].at;
  const said = formatted(
    captions.flatMap(({ said }, i) => [...(i > 0 ? [{ text: ' ' }] : []), ...textRuns(said)]),
  );
  const look: Look = {
    fontSize: numberIn(style.fontSize, 14) || 14,
    fontFamily: fontIn(style.fontFamily),
    strokeColor: colourIn(style.color, 1, INK)!,
  };
  const words = asWords(said, look);
  const { width, height } = measure(words, 240);
  const at = captions.length === 1 ? captions[0].at : 0.5;
  const label = {
    ...blank(newId(), diagramId),
    type: 'text',
    ...words,
    x: start.x + (end.x - start.x) * at - width / 2,
    y: start.y + (end.y - start.y) * at - height / 2,
    width,
    height,
    strokeColor: look.strokeColor,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: arrow.id,
  } as TextElement;
  arrow.boundElements.push({ id: label.id, type: 'text' });
  return [arrow, label];
}
