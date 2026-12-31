import type { MavisElement, TextElement } from '@mavisdraw/types';
import {
  connectorLabelRoom,
  formatRange,
  formatted,
  hasName,
  listKind,
  listMarker,
  isTable,
  nameText,
  parseCellTextId,
  parseNameTextId,
  rangeFormat,
  TEXT_MARKS,
  textRuns,
  toggleList,
  type FormattedText,
  type ListKind,
  type TextMark,
} from '@mavisdraw/math';
import { isLinear, sizeToFitLabel } from '../stores/elementBindings';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { fontLoaded, measureText, whenFontsReady } from '../utils/fonts';
import { FREE_TEXT_ROOM, wrappedTextHeight, wrappedTextSize } from '../utils/textLayout';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { isLockedIn } from './styleChanges';
import { pickedIn, tableTexts } from './cells';
import { makingRoom } from './makeRoom';

/** A change to one element, for `updateElementsSilent`. */
interface Update {
  id: string;
  changes: Partial<MavisElement>;
}

/**
 * A change to a text's words or their look, with the room it needs: free
 * text and a connector's label fit what they say; a shape grows (about its
 * centre) to fit its label instead of letting it spill out (Excalidraw,
 * tldraw), an ellipse or a diamond both ways. The shape's update comes first.
 */
export function fittedText(el: TextElement, change: Partial<TextElement>): Update[] {
  const next = { ...el, ...change };
  const { text, runs, fontSize, fontFamily, lineHeight } = next;
  const own = (more: Partial<TextElement> = {}): Update => ({
    id: el.id,
    changes: { ...change, ...more } as Partial<MavisElement>,
  });
  const container = el.containerId
    ? useElementsStore.getState().elements.get(el.containerId)
    : undefined;
  const on = container && isLinear(container) ? container : null;

  if (!el.containerId && next.autoResize === false) {
    // Free text with a width of its own: wraps at it, as tall as it needs
    const height = wrappedTextHeight(text, el.width, fontSize, fontFamily, lineHeight, runs);
    return [own({ height: Math.max(height, fontSize * lineHeight) })];
  }
  if (!el.containerId || on) {
    const size = on
      ? wrappedTextSize(text, connectorLabelRoom(on), fontSize, fontFamily, lineHeight, runs)
      : measureText(text, fontSize, fontFamily, lineHeight, runs);
    return [
      own({
        // (A connector's label wraps at its width: with room for another computer's letters)
        width: Math.max(size.width + (on ? 10 : FREE_TEXT_ROOM), 20),
        height: Math.max(size.height, fontSize * lineHeight),
      }),
    ];
  }
  // (A table's rows grow by themselves; a name is cut to the line it's on)
  if (!container || isTable(container) || hasName(container)) return [own()];
  const { width, height } = sizeToFitLabel(container, next);
  if (height <= container.height + 0.5 && width <= container.width + 0.5) return [own()];
  return [
    {
      id: container.id,
      changes: {
        width,
        height,
        x: container.x - (width - container.width) / 2,
        y: container.y - (height - container.height) / 2,
      },
    },
    own(),
  ];
}

/** What was written, as a change to its text: nothing about its look when it has none. */
export function writtenChange(el: TextElement, value: FormattedText): Partial<TextElement> {
  return value.runs || el.runs ? { text: value.text, runs: value.runs } : { text: value.text };
}

/** Whether nothing is written: no words, or list markers with nothing after them. */
export function isBlank(text: string): boolean {
  return text.split('\n').every((line) => !line.slice(listMarker(line)?.length ?? 0).trim());
}

/**
 * Whether a text is the name of a nested system or a frame: one line, as
 * large as its style has it and in its font, with no links or lists in it.
 */
export const isNameText = (text: Pick<TextElement, 'id'>): boolean =>
  parseNameTextId(text.id) !== null;

/**
 * What's written: text itself, the labels in shapes and on connectors, the
 * names of nested systems and frames, and a table's words (those in the
 * cells picked, if any are).
 */
export function textsOf(targets: Iterable<MavisElement>): TextElement[] {
  const { elements } = useElementsStore.getState();
  const found = new Map<string, TextElement>();
  const add = (el: MavisElement | undefined) => {
    if (el?.type === 'text' && !el.isDeleted && el.text.trim()) found.set(el.id, el);
  };
  for (const el of targets) {
    if (el.type === 'text') add(el);
    else if (isTable(el)) tableTexts(el).forEach(add);
    else if (hasName(el)) add(nameText(el));
    else if (!el.isDeleted) el.boundElements.forEach((b) => add(elements.get(b.id)));
  }
  return [...found.values()];
}

function selectedTexts(): TextElement[] {
  const { elements } = useElementsStore.getState();
  const { selectedIds } = useSelectionStore.getState();
  return textsOf([...selectedIds].flatMap((id) => elements.get(id) ?? []));
}

/** What all of these texts are: bold, italic…, a kind of list, on what colour of marker pen. */
export function commonFormat(texts: readonly TextElement[]): Record<TextMark, boolean> & {
  list: ListKind | null;
  highlight: string | null;
} {
  const looks = texts.map((t) => rangeFormat(textRuns(t)));
  const lists = new Set(texts.filter((t) => !isNameText(t)).map((t) => listKind(t.text)));
  const all = (mark: TextMark) => looks.length > 0 && looks.every((l) => l[mark]);
  return {
    bold: all('bold'),
    italic: all('italic'),
    underline: all('underline'),
    strike: all('strike'),
    code: all('code'),
    highlight:
      looks.length > 0 && looks.every((l) => l.highlight === looks[0].highlight)
        ? looks[0].highlight
        : null,
    list: lists.size === 1 ? [...lists][0] : null,
  };
}

/** These texts as they are now (what a panel holds may be a moment old), but for locked ones. */
function editableNow(texts: readonly TextElement[]): TextElement[] {
  const { elements, getElementById } = useElementsStore.getState();
  return texts.flatMap((t) => {
    const el = getElementById(t.id);
    return el?.type === 'text' && !el.isDeleted && !isLockedIn(elements, el) ? [el] : [];
  });
}

/** Change how whole texts are written, making room for them. One undo step. */
function reformat(texts: TextElement[], change: (t: TextElement) => FormattedText): boolean {
  const open = editableNow(texts);
  if (open.length === 0 || !usePermissionStore.getState().canEdit) return false;
  refit(open.map((t) => ({ el: t, change: writtenChange(t, change(t)) })));
  return true;
}

/**
 * Give texts another look, and shapes the room they need for it. One undo
 * step, or one with the changes before it that had the same `undoKey`.
 */
function refit(changes: { el: TextElement; change: Partial<TextElement> }[], undoKey?: string) {
  const store = useElementsStore.getState();
  store.pushHistory(undoKey);
  // (Several tables' cells: each table settles once they're all written)
  const tables = new Set(changes.map(({ el }) => parseCellTextId(el.id)?.tableId));
  const write = [...tables].reduce(
    (inner, id) => (id ? () => makingRoom(id, inner) : inner),
    () => store.updateElementsSilent(changes.flatMap(({ el, change }) => fittedText(el, change))),
  );
  write();
}

/** Bold, italic… on, or off when all of it already is. */
export function toggleFormat(what: TextMark, texts = selectedTexts()): boolean {
  const on = !commonFormat(texts)[what];
  return reformat(texts, (t) => formatted(formatRange(textRuns(t), { [what]: on })));
}

/** Make lists of whole texts, or plain lines when they all are that already. */
export function toggleListFormat(kind: ListKind, from = selectedTexts()): boolean {
  const texts = from.filter((t) => !isNameText(t));
  const off = commonFormat(texts).list === kind;
  return reformat(texts, (t) => {
    const runs = textRuns(t);
    // Among several, one that's this list already stays one
    if (!off && listKind(t.text) === kind) return { text: t.text, runs: t.runs };
    return formatted(toggleList(runs, kind).runs);
  });
}

/** Free text as wide as its words, or wrapping at the width it has now. One undo step. */
export function setAutoWidth(texts: readonly TextElement[], auto: boolean): void {
  const open = editableNow(texts).filter((t) => (t.autoResize === false) === auto);
  if (open.length === 0) return;
  refit(open.map((el) => ({ el, change: { autoResize: auto } })));
}

/** A marker pen over whole texts (null: none). */
export function highlightTexts(highlight: string | null, texts = selectedTexts()): boolean {
  return reformat(texts, (t) => formatted(formatRange(textRuns(t), { highlight })));
}

/** How wide an outline is unless someone picks another ("Normal" in the style panel). */
const OUTLINE = 2;

/**
 * A colour for all of a text: words given one of their own take it too, as
 * in Figma or a document. A shape drawn without an outline gets one: a colour
 * picked for it would do nothing.
 */
export function inkChange(el: MavisElement, strokeColor: string): Partial<MavisElement> {
  if (el.type !== 'text' && el.strokeWidth === 0 && strokeColor !== 'transparent') {
    return { strokeColor, strokeWidth: OUTLINE };
  }
  if (el.type !== 'text' || !el.runs?.some((r) => r?.color)) return { strokeColor };
  const { runs } = formatted(formatRange(textRuns(el), { color: null }));
  return { strokeColor, runs } as Partial<TextElement> as Partial<MavisElement>;
}

export const isTextMark = (format: TextMark | ListKind): format is TextMark =>
  (TEXT_MARKS as readonly string[]).includes(format);

/** A format picked by its button. */
export function formatTexts(format: TextMark | ListKind, texts?: TextElement[]): boolean {
  return isTextMark(format) ? toggleFormat(format, texts) : toggleListFormat(format, texts);
}

/**
 * Another font or size for texts: remembered for new ones, and the text's box
 * (or its shape) made to fit. `undoKey`: changes in a row with it are one step.
 */
export function applyFont(
  texts: TextElement[],
  font: Partial<Pick<TextElement, 'fontSize' | 'fontFamily'>>,
  undoKey: string,
): void {
  // (A table's size of type is its own; its font is one like any other's)
  const inTables = texts.every((t) => parseCellTextId(t.id));
  useStylePrefs.getState().remember(inTables ? { fontFamily: font.fontFamily } : font);
  const change = () => {
    const open = editableNow(texts);
    if (open.length === 0) return;
    refit(
      open.map((el) => ({ el, change: font })),
      undoKey,
    );
    setTableFonts(open, font);
  };
  // Measured in its own glyphs: a face nothing here used yet has to load first
  if (font.fontFamily && !fontLoaded(font.fontFamily)) {
    void whenFontsReady([font.fontFamily]).then(change);
  } else change();
}

/** A whole table's font is also what's written in it next. */
function setTableFonts(
  texts: readonly TextElement[],
  font: Partial<Pick<TextElement, 'fontSize' | 'fontFamily'>>,
): void {
  const { elements, updateElementsSilent } = useElementsStore.getState();
  const ids = new Set(texts.map((t) => parseCellTextId(t.id)?.tableId));
  updateElementsSilent(
    [...ids].flatMap((id) => {
      const table = id ? elements.get(id) : undefined;
      const whole = isTable(table) && !pickedIn(table);
      return whole ? [{ id: table.id, changes: font as Partial<MavisElement> }] : [];
    }),
  );
}
