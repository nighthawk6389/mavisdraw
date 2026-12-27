import type { MavisElement, TextElement } from '@mavisdraw/types';
import {
  CONNECTOR_LABEL_WIDTH,
  formatRange,
  formatted,
  listKind,
  listMarker,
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
import { measureText } from '../utils/fonts';
import { wrappedTextHeight, wrappedTextSize } from '../utils/textLayout';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { isLockedIn } from './styleChanges';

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
  const onConnector = !!container && isLinear(container);

  if (!el.containerId && el.autoResize === false) {
    // Free text with a width of its own: wraps at it, as tall as it needs
    const height = wrappedTextHeight(text, el.width, fontSize, fontFamily, lineHeight, runs);
    return [own({ height: Math.max(height, fontSize * lineHeight) })];
  }
  if (!el.containerId || onConnector) {
    const size = onConnector
      ? wrappedTextSize(text, CONNECTOR_LABEL_WIDTH, fontSize, fontFamily, lineHeight, runs)
      : measureText(text, fontSize, fontFamily, lineHeight, runs);
    return [
      own({
        width: Math.max(size.width + 10, 20),
        height: Math.max(size.height, fontSize * lineHeight),
      }),
    ];
  }
  if (!container) return [own()];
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

/** What's written: text itself, and the labels in shapes and on connectors. */
export function textsOf(targets: Iterable<MavisElement>): TextElement[] {
  const { elements } = useElementsStore.getState();
  const found = new Map<string, TextElement>();
  const add = (el: MavisElement | undefined) => {
    if (el?.type === 'text' && !el.isDeleted && el.text.trim()) found.set(el.id, el);
  };
  for (const el of targets) {
    if (el.type === 'text') add(el);
    else if (!el.isDeleted) el.boundElements.forEach((b) => add(elements.get(b.id)));
  }
  return [...found.values()];
}

function selectedTexts(): TextElement[] {
  const { elements } = useElementsStore.getState();
  const { selectedIds } = useSelectionStore.getState();
  return textsOf([...selectedIds].flatMap((id) => elements.get(id) ?? []));
}

/** What all of these texts are: bold, italic…, a kind of list. */
export function commonFormat(texts: readonly TextElement[]): Record<TextMark, boolean> & {
  list: ListKind | null;
} {
  const looks = texts.map((t) => rangeFormat(textRuns(t)));
  const lists = new Set(texts.map((t) => listKind(t.text)));
  const all = (mark: TextMark) => looks.length > 0 && looks.every((l) => l[mark]);
  return {
    bold: all('bold'),
    italic: all('italic'),
    strike: all('strike'),
    code: all('code'),
    list: lists.size === 1 ? [...lists][0] : null,
  };
}

/** These texts as they are now (what a panel holds may be a moment old), but for locked ones. */
function editableNow(texts: readonly TextElement[]): TextElement[] {
  const { elements } = useElementsStore.getState();
  return texts.flatMap((t) => {
    const el = elements.get(t.id);
    return el?.type === 'text' && !el.isDeleted && !isLockedIn(elements, el) ? [el] : [];
  });
}

/** Change how whole texts are written, making room for them. One undo step. */
function reformat(texts: TextElement[], change: (t: TextElement) => FormattedText): boolean {
  const open = editableNow(texts);
  if (open.length === 0 || !usePermissionStore.getState().canEdit) return false;
  refit(
    open.map((t) => ({ el: t, change: writtenChange(t, change(t)) })),
    `format:${open.map((t) => t.id).join()}:${Date.now()}`,
  );
  return true;
}

/** Give texts another look, and shapes the room they need for it. One undo step. */
function refit(changes: { el: TextElement; change: Partial<TextElement> }[], undoKey: string) {
  const store = useElementsStore.getState();
  store.pushHistory(undoKey);
  store.updateElementsSilent(changes.flatMap(({ el, change }) => fittedText(el, change)));
}

/** Bold, italic… on, or off when all of it already is. */
export function toggleFormat(what: TextMark, texts = selectedTexts()): boolean {
  const on = !commonFormat(texts)[what];
  return reformat(texts, (t) => formatted(formatRange(textRuns(t), { [what]: on })));
}

/** Make lists of whole texts, or plain lines when they all are that already. */
export function toggleListFormat(kind: ListKind, texts = selectedTexts()): boolean {
  const off = commonFormat(texts).list === kind;
  return reformat(texts, (t) => {
    const runs = textRuns(t);
    // Among several, one that's this list already stays one
    if (!off && listKind(t.text) === kind) return { text: t.text, runs: t.runs };
    return formatted(toggleList(runs, kind).runs);
  });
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
  useStylePrefs.getState().remember(font);
  const open = editableNow(texts);
  if (open.length > 0)
    refit(
      open.map((el) => ({ el, change: font })),
      undoKey,
    );
}
