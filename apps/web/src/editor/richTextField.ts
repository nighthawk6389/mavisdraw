import type { TextRun } from '@mavisdraw/types';
import {
  breakLine,
  formatAt,
  formatOf,
  formatRange,
  formatted,
  indentList,
  lineRanges,
  linkAt,
  linkInk,
  listKind,
  listMarker,
  parseLink,
  plainText,
  PLAIN_FORMAT,
  rangeFormat,
  replaceRange,
  sameLook,
  sliceRuns,
  textRuns,
  toggleList,
  webAddress,
  type FormattedText,
  type ListKind,
  type TextEdit,
  type TextFormat,
  type TextMark,
} from '@mavisdraw/math';
import { labelHtml } from '@mavisdraw/compat/html';
import { pastedText } from './pastedText';
import { fontStack } from '../utils/fonts';

/**
 * The text being written on the canvas, with formats, links and lists: a
 * contenteditable whose content is runs of text (packages/math richText).
 *
 * Plain typing and deleting are the browser's own, so autocorrect, dictation,
 * input methods and touch keyboards work as anywhere; it's read back after.
 * Everything else (formats, new lines, lists, undo, pasting) is worked out
 * on the text and shown again. The page holds one <div> per line, with a
 * <span> per format in it.
 */

/** What a button for a format shows: how the text at the caret, or selected, is. */
export interface FieldFormat extends TextFormat {
  list: ListKind | null;
}

export interface FieldOptions {
  /** The text changed. */
  onChange: () => void;
  /** Words were pasted (after `onChange`). */
  onPaste?: () => void;
  /**
   * Where the lines of a list go: how far in its words start, and how far
   * its marker hangs out of that, in pixels; null for a line in no list.
   */
  placeLists: (text: FormattedText) => (ListPlace | null)[];
  /** A colour as the canvas draws it for this person (its look can have its own). */
  ink?: (color: string, role: 'stroke' | 'fill') => string;
  /** A name: one line, with no lists or links in it, which Enter is `done` with. */
  oneLine?: { longest: number; done: () => void };
}

export interface ListPlace {
  indent: number;
  hang: number;
  /** The item's first word is wider than its line: it's broken beside the marker. */
  breakWord: boolean;
}

interface Snapshot {
  runs: TextRun[];
  from: number;
  to: number;
}

/** The words a link goes on: what's selected, the link or the word at the caret, or none yet. */
export interface LinkTarget {
  from: number;
  to: number;
  link: string | null;
}

/** Text copied here keeps its format when it's pasted here. */
const CLIPBOARD_TYPE = 'application/x-mavisdraw-text';
/** Typing goes into one undo step until there's a pause this long. */
const UNDO_PAUSE_MS = 800;

export class RichTextField {
  private runs: TextRun[] = [];
  /** The format picked with nothing selected: what's typed next gets it. */
  private pending: TextFormat | null = null;
  /** Where the caret was when `pending` was picked. */
  private pendingAt = 0;
  private composing = false;
  private composedFrom = 0;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private lastTyped = 0;
  /** The selection before the browser's own edit, for undo. */
  private before: Snapshot | null = null;
  private stops: (() => void)[] = [];
  private readonly watchers = new Set<(format: FieldFormat) => void>();
  /** Whoever shows the box for a link's address. */
  private askLink: (() => void) | null = null;

  constructor(
    readonly root: HTMLElement,
    private readonly options: FieldOptions,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      run: (e: HTMLElementEventMap[K]) => void,
    ) => {
      root.addEventListener(type, run);
      this.stops.push(() => root.removeEventListener(type, run));
    };
    on('beforeinput', (e) => this.onBeforeInput(e as InputEvent));
    on('input', (e) => this.onInput(e as InputEvent));
    on('keydown', (e) => this.onKeyDown(e));
    on('compositionstart', () => {
      this.composing = true;
      const { from, to } = this.selection();
      this.composedFrom = from;
      if (from === to) this.leaveLink(from);
    });
    on('compositionend', () => {
      this.composing = false;
      this.readBack();
    });
    on('copy', (e) => this.onCopy(e));
    on('cut', (e) => {
      if (this.onCopy(e)) this.replaceSelection('');
    });
    on('paste', (e) => this.onPaste(e));
    const onSelection = () => {
      if (document.activeElement !== root || this.composing) return;
      if (this.pending && this.selection().from !== this.pendingAt) this.pending = null;
      this.showFormat();
    };
    document.addEventListener('selectionchange', onSelection);
    this.stops.push(() => document.removeEventListener('selectionchange', onSelection));
  }

  destroy(): void {
    this.showTarget(null);
    for (const stop of this.stops) stop();
    this.stops = [];
  }

  /** Told how what's selected looks, now and whenever that changes. */
  subscribe(watcher: (format: FieldFormat) => void): () => void {
    this.watchers.add(watcher);
    watcher(this.format());
    return () => void this.watchers.delete(watcher);
  }

  /** What it says, as kept on an element. Empty lines at the end aren't. */
  value(): FormattedText {
    // (A composition's letters are there to read, though it isn't over)
    const runs = this.onOneLine(this.composing ? readRuns(this.root).runs : this.runs);
    const text = plainText(runs);
    return formatted(sliceRuns(runs, 0, text.length - (/\n+$/.exec(text)?.[0].length ?? 0)));
  }

  /** Words as they can be here: a name's on one line, without links. */
  private onOneLine(runs: TextRun[]): TextRun[] {
    if (!this.options.oneLine) return runs;
    return formatRange(runs, { link: null }).map((r) => ({
      ...r,
      text: r.text.replace(/\s*\n\s*/g, ' '),
    }));
  }

  setValue(value: FormattedText): void {
    this.runs = textRuns(value);
    this.render();
  }

  selectAll(): void {
    this.select(0, plainText(this.runs).length);
  }

  /** Put the caret at the end. */
  toEnd(): void {
    const end = plainText(this.runs).length;
    this.select(end, end);
  }

  /** As if typed: replaces what's selected. */
  insertText(text: string): void {
    this.replaceSelection(text);
  }

  format(): FieldFormat {
    const { from, to } = this.selection();
    const look =
      from === to ? (this.pending ?? formatAt(this.runs, from)) : rangeFormat(this.runs, from, to);
    const listed = this.options.oneLine ? null : listKind(plainText(this.runs), from, to);
    return { ...look, list: listed };
  }

  /** Ctrl/Cmd+K asks for a link: shown by this. Returns how to stop. */
  whenLinkAsked(ask: () => void): () => void {
    this.askLink = ask;
    return () => {
      this.askLink = null;
    };
  }

  /** What a link given now would go on. */
  linkTarget(): LinkTarget {
    const { from, to } = this.selection();
    if (from !== to) return { from, to, link: rangeFormat(this.runs, from, to).link };
    const there = linkAt(this.runs, from);
    if (there) return there;
    const { from: start, words } = this.lineAt(from);
    const before = /\S*$/.exec(words.slice(0, from - start))![0].length;
    const after = /^\S*/.exec(words.slice(from - start))![0].length;
    return { from: from - before, to: from + after, link: null };
  }

  /** Give words a link, or take it off (null). `name`: written there when there are none. */
  setLink(target: LinkTarget, link: string | null, name: string): void {
    this.root.focus({ preventScroll: true });
    this.select(target.from, target.to);
    if (target.from === target.to) {
      if (link) this.replaceSelection([{ text: name, link }]);
      return;
    }
    const { from, to } = target;
    this.apply({ runs: formatRange(this.runs, { link }, from, to), moved: (at) => at });
    this.select(to, to);
  }

  /** Mark the words a link is being given to, while the keyboard is in its box. */
  showTarget(target: LinkTarget | null): void {
    const highlights = typeof CSS === 'undefined' ? undefined : CSS.highlights;
    if (!highlights) return;
    if (!target || target.from === target.to) {
      highlights.delete('mavis-link-target');
      return;
    }
    const range = document.createRange();
    range.setStart(...this.pointAt(target.from));
    range.setEnd(...this.pointAt(target.to));
    highlights.set('mavis-link-target', new Highlight(range));
  }

  /** At a link's end, what's typed isn't part of it (the browser would go on with it). */
  private leaveLink(at: number): void {
    if (this.pending || !formatOf(sliceRuns(this.runs, at - 1, at)[0]).link) return;
    const look = formatAt(this.runs, at);
    if (look.link) return;
    this.pending = look;
    this.pendingAt = at;
  }

  /** Bold, italic…, for what's selected or what's typed next. */
  toggle(what: TextMark): void {
    this.setLook({ [what]: !this.format()[what] });
  }

  /** A look, or a colour (null: the text's own), for what's selected or what's typed next. */
  setLook(look: Partial<TextFormat>): void {
    const { from, to } = this.selection();
    if (from === to) {
      this.pending = { ...(this.pending ?? formatAt(this.runs, from)), ...look };
      this.pendingAt = from;
      this.showFormat();
      return;
    }
    this.apply({ runs: formatRange(this.runs, look, from, to), moved: (at) => at });
  }

  toggleList(kind: ListKind): void {
    if (this.options.oneLine) return;
    const { from, to } = this.selection();
    this.apply(toggleList(this.runs, kind, from, to));
  }

  /** Move the list items selected a level in or out; false when there are none. */
  indent(by: 1 | -1): boolean {
    if (this.options.oneLine) return false;
    const { from, to } = this.selection();
    const edit = indentList(this.runs, by, from, to);
    if (edit) this.apply(edit);
    return !!edit;
  }

  /** The lines' places again: the zoom, the font or the box changed. */
  refresh(): void {
    if (this.composing) return;
    const lines = Array.from(this.root.children) as HTMLElement[];
    const places = this.options.placeLists(formatted(this.runs));
    if (places.length !== lines.length) return;
    places.forEach((place, i) => {
      const { style } = lines[i];
      style.textAlign = place ? 'left' : '';
      style.paddingLeft = place ? `${place.indent + place.hang}px` : '';
      style.textIndent = place ? `${-place.hang}px` : '';
      // (Its width is a fraction of a pixel; rounding mustn't wrap it early)
      style.marginRight = place ? '-1px' : '';
      style.wordBreak = place?.breakWord ? 'break-all' : '';
    });
  }

  // ── What the browser does and doesn't do ───────────────────

  private onKeyDown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229 || e.altKey) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    const run = (what: () => void) => {
      e.preventDefault();
      what();
    };
    if (!e.shiftKey && key === 'b') run(() => this.toggle('bold'));
    else if (!e.shiftKey && key === 'i') run(() => this.toggle('italic'));
    else if (!e.shiftKey && key === 'u') run(() => this.toggle('underline'));
    else if (!e.shiftKey && key === 'e') run(() => this.toggle('code'));
    else if (e.shiftKey && key === 'x') run(() => this.toggle('strike'));
    else if (!e.shiftKey && key === 'k') run(() => !this.options.oneLine && this.askLink?.());
    else if (e.shiftKey && e.code === 'Digit7') run(() => this.toggleList('number'));
    else if (e.shiftKey && e.code === 'Digit8') run(() => this.toggleList('bullet'));
    else if (key === 'z') run(() => (e.shiftKey ? this.redo() : this.undo()));
    else if (key === 'y') run(() => this.redo());
  }

  private onBeforeInput(e: InputEvent): void {
    if (this.composing || e.isComposing) return;
    const { from, to } = this.selection();
    const handle = (what: () => void) => {
      e.preventDefault();
      what();
    };
    switch (e.inputType) {
      case 'insertParagraph':
      case 'insertLineBreak':
        handle(() => this.enter());
        return;
      case 'historyUndo':
        handle(() => this.undo());
        return;
      case 'historyRedo':
        handle(() => this.redo());
        return;
      case 'formatBold':
        handle(() => this.toggle('bold'));
        return;
      case 'formatItalic':
        handle(() => this.toggle('italic'));
        return;
      case 'formatUnderline':
        handle(() => this.toggle('underline'));
        return;
      case 'formatStrikeThrough':
        handle(() => this.toggle('strike'));
        return;
      case 'insertText': {
        const typed = e.data ?? '';
        const { oneLine } = this.options;
        if (oneLine && from === to && plainText(this.runs).length >= oneLine.longest) {
          e.preventDefault();
          return;
        }
        if (from === to) this.leaveLink(from);
        if (typed === ' ' && from === to && this.startList(from)) {
          e.preventDefault();
          return;
        }
        if (this.pending && typed) {
          handle(() => this.replaceSelection(typed, true));
          return;
        }
        break;
      }
      case 'deleteContentBackward': {
        // Right after a marker: the line stays, its marker goes
        const line = from === to && !this.options.oneLine ? this.lineAt(from) : null;
        const marker = line && listMarker(line.words);
        if (line && marker && from === line.from + marker.length) {
          handle(() => {
            if (marker.indent > 0) this.indent(-1);
            else this.apply(toggleList(this.runs, marker.kind, from, from));
          });
          return;
        }
        break;
      }
      default:
        if (e.inputType.startsWith('format')) {
          e.preventDefault();
          return;
        }
    }
    this.before = { runs: this.runs, from, to };
  }

  private onInput(e: InputEvent): void {
    // (Letters being composed aren't the text yet, and must be left alone)
    if (this.composing || e.isComposing) return;
    this.readBack();
  }

  /** What the browser made of an edit of its own, as runs. */
  private readBack(): void {
    const { runs, from, to } = readRuns(this.root, window.getSelection());
    if (plainText(runs) === plainText(this.runs) && isCanonical(this.root)) {
      this.showFormat();
      return;
    }
    const now = Date.now();
    if (now - this.lastTyped > UNDO_PAUSE_MS || this.undoStack.length === 0) {
      this.undoStack.push(
        this.before ?? { runs: this.runs, from: this.composedFrom, to: this.composedFrom },
      );
    }
    this.before = null;
    this.lastTyped = now;
    this.redoStack = [];
    const at = from ?? plainText(runs).length;
    // Composed with a format picked first: it goes on what was composed
    const composed = this.pending && at > this.pendingAt;
    this.runs = composed ? formatRange(runs, this.pending!, this.pendingAt, at) : runs;
    if (composed) this.pending = null;
    if (composed || !isCanonical(this.root)) {
      this.render();
      this.select(at, to ?? at);
    } else {
      this.refresh();
      this.showFormat();
    }
    this.options.onChange();
  }

  private enter(): void {
    if (this.options.oneLine) {
      this.options.oneLine.done();
      return;
    }
    const { from, to } = this.selection();
    const kept = this.pending;
    const runs = from === to ? this.runs : replaceRange(this.runs, from, to, '');
    const edit = breakLine(runs, from);
    this.apply({ runs: edit.runs, moved: () => edit.moved(from) });
    // The next line goes on in the format of this one
    const { from: at } = this.selection();
    const before = kept ?? formatAt(runs, from);
    const now = formatAt(this.runs, at);
    if (!sameLook({ ...before, link: null }, now)) {
      this.pending = { ...before, link: null };
      this.pendingAt = at;
      this.showFormat();
    }
  }

  /** "- " or "* " typed at the start of a line starts a list ("1. " is one already). */
  private startList(at: number): boolean {
    if (this.options.oneLine) return false;
    const line = this.lineAt(at);
    if (!/^ *[-*]$/.test(line.words.slice(0, at - line.from))) return false;
    this.apply({
      runs: replaceRange(this.runs, at - 1, at, '• '),
      moved: (p) => (p >= at ? p + 1 : p),
    });
    return true;
  }

  private onCopy(e: ClipboardEvent): boolean {
    const { from, to } = this.selection();
    if (from === to || !e.clipboardData) return false;
    e.preventDefault();
    const part = sliceRuns(this.runs, from, to);
    e.clipboardData.setData('text/plain', plainText(part));
    // For a document or a message: with its look, as far as that goes
    e.clipboardData.setData(
      'text/html',
      labelHtml(formatted(part), {
        bold: 'b',
        italic: 'i',
        underline: 'u',
        strike: 's',
        code: 'code',
      }),
    );
    e.clipboardData.setData(CLIPBOARD_TYPE, JSON.stringify(part));
    return true;
  }

  /** Pasting brings in the words and the formats a text here can have; nothing else of a page's look. */
  private onPaste(e: ClipboardEvent): void {
    e.preventDefault();
    const text = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
    const { from, to } = this.selection();
    // An address pasted on words links them
    const address = /^https?:\/\/\S+$/i.test(text.trim()) ? webAddress(text) : null;
    if (
      !this.options.oneLine &&
      address &&
      from !== to &&
      plainText(sliceRuns(this.runs, from, to)).trim()
    ) {
      this.setLink({ from, to, link: null }, address, text);
      return;
    }
    let runs: TextRun[] | undefined;
    try {
      runs = JSON.parse(e.clipboardData?.getData(CLIPBOARD_TYPE) || 'null') ?? undefined;
    } catch {
      // Not ours after all
    }
    if (runs && text) {
      this.replaceSelection(this.fitting(textRuns({ text, runs })));
      this.options.onPaste?.();
      return;
    }
    const read = pastedText(text, e.clipboardData?.getData('text/html') ?? '');
    if (!read.text) return;
    if (read.runs || this.options.oneLine) {
      // (Plain words look like those around them)
      const words = this.fitting(textRuns(read));
      this.replaceSelection(read.runs ? words : plainText(words));
    } else this.replaceSelection(read.text);
    this.options.onPaste?.();
  }

  /** Words to paste as they can be here: as many as there's room for in a name. */
  private fitting(runs: TextRun[]): TextRun[] {
    const { oneLine } = this.options;
    if (!oneLine) return runs;
    const { from, to } = this.selection();
    const others = plainText(this.runs).length - (to - from);
    return sliceRuns(this.onOneLine(runs), 0, Math.max(0, oneLine.longest - others));
  }

  // ── Edits ──────────────────────────────────────────────────

  private replaceSelection(by: string | TextRun[], typed = false): void {
    const { from, to } = this.selection();
    const words =
      typeof by === 'string' && this.pending ? formatRange([{ text: by }], this.pending) : by;
    const length = typeof words === 'string' ? words.length : plainText(words).length;
    if (length === 0 && from === to) return;
    this.apply(
      { runs: replaceRange(this.runs, from, to, words), moved: () => from + length },
      typed,
    );
  }

  /** Make an edit an undo step of its own (or part of the typing before it) and show it. */
  private apply(edit: TextEdit, typing = false): void {
    const { from, to } = this.selection();
    const now = Date.now();
    if (!typing || now - this.lastTyped > UNDO_PAUSE_MS || this.undoStack.length === 0) {
      this.undoStack.push({ runs: this.runs, from, to });
    }
    this.lastTyped = typing ? now : 0;
    this.redoStack = [];
    this.show(edit.runs, edit.moved(from), edit.moved(to));
  }

  private undo(): void {
    const last = this.undoStack.pop();
    if (!last) return;
    this.redoStack.push({ runs: this.runs, ...this.selection() });
    this.lastTyped = 0;
    this.show(last.runs, last.from, last.to);
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push({ runs: this.runs, ...this.selection() });
    this.lastTyped = 0;
    this.show(next.runs, next.from, next.to);
  }

  private show(runs: TextRun[], from: number, to: number): void {
    this.runs = runs;
    this.pending = null;
    this.render();
    this.select(from, to);
    this.options.onChange();
  }

  private lineAt(at: number): { from: number; words: string } {
    const text = plainText(this.runs);
    const line = lineRanges(text).find((l) => at >= l.from && at <= l.to) ?? { from: 0, to: 0 };
    return { from: line.from, words: text.slice(line.from, line.to) };
  }

  private showFormat(): void {
    if (this.watchers.size === 0) return;
    const format = this.format();
    for (const watcher of this.watchers) watcher(format);
  }

  // ── The page ───────────────────────────────────────────────

  private render(): void {
    const lines = lineRanges(plainText(this.runs)).map(({ from, to }) => {
      const line = document.createElement('div');
      for (const part of sliceRuns(this.runs, from, to)) {
        const span = document.createElement('span');
        const { bold, italic, underline, strike, code, color, highlight, link } = formatOf(part);
        const ink = (c: string, role: 'stroke' | 'fill') => this.options.ink?.(c, role) ?? c;
        if (bold) span.style.fontWeight = '700';
        if (italic) span.style.fontStyle = 'italic';
        const goes = !!link && !!parseLink(link);
        // (Said beside it: a link is underlined too, and colours are drawn each person's way)
        if (underline) span.dataset.underline = '';
        if (color) span.dataset.color = color;
        if (highlight) span.dataset.highlight = highlight;
        const lines = [(goes || underline) && 'underline', strike && 'line-through']
          .filter(Boolean)
          .join(' ');
        if (lines) span.style.textDecorationLine = lines;
        if (code) {
          span.dataset.code = '';
          // (Its box takes no part in the line's height, which stays the text's)
          span.style.cssText += `font-family: ${fontStack('monospace')}; line-height: 0; background: rgba(127, 127, 127, 0.18); border-radius: 0.2em;`;
        }
        if (link) span.dataset.link = link;
        if (color) span.style.color = goes ? linkInk(ink(color, 'stroke')) : ink(color, 'stroke');
        else if (goes) span.style.color = 'var(--link-ink)';
        if (highlight) span.style.backgroundColor = ink(highlight, 'fill');
        span.textContent = part.text;
        line.append(span);
      }
      if (from === to) line.append(document.createElement('br'));
      return line;
    });
    this.root.replaceChildren(...lines);
    this.refresh();
  }

  private selection(): { from: number; to: number } {
    const { from, to } = readRuns(this.root, window.getSelection());
    const end = plainText(this.runs).length;
    return { from: from ?? end, to: to ?? from ?? end };
  }

  private select(from: number, to: number): void {
    const range = document.createRange();
    range.setStart(...this.pointAt(from));
    range.setEnd(...this.pointAt(to));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.showFormat();
  }

  /** The place in the page of a point in the text: at the end of a format rather than the start of the next. */
  private pointAt(at: number): [Node, number] {
    let left = at;
    for (const line of Array.from(this.root.children)) {
      const length = line.textContent?.length ?? 0;
      if (left > length) {
        left -= length + 1;
        continue;
      }
      if (length === 0) return [line, 0];
      for (const span of Array.from(line.childNodes)) {
        const size = span.textContent?.length ?? 0;
        if (left <= size) return [span.firstChild ?? span, left];
        left -= size;
      }
    }
    return [this.root, this.root.childNodes.length];
  }
}

// ── Reading the page ─────────────────────────────────────────

const BLOCKS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4']);

/** One <div> per line, and in it only text and one level of <span>s, as `render` makes it. */
function isCanonical(root: HTMLElement): boolean {
  return (
    root.childNodes.length > 0 &&
    Array.from(root.childNodes).every(
      (line) =>
        line.nodeName === 'DIV' &&
        !line.textContent?.includes('\n') &&
        Array.from(line.childNodes).every(
          (part) =>
            (part.nodeName === 'SPAN' && part.childNodes.length === 1 && isText(part.firstChild)) ||
            isText(part) ||
            (part.nodeName === 'BR' && line.childNodes.length === 1),
        ),
    )
  );
}

const isText = (node: Node | null): boolean => node?.nodeType === Node.TEXT_NODE;

/**
 * What an editable says, whatever the browser (or a drop from another page)
 * made of its content: its words, their formats, and where the selection is
 * in them. Nothing else in it counts.
 */
export function readRuns(
  root: HTMLElement,
  selection?: Selection | null,
): { runs: TextRun[]; from: number | null; to: number | null } {
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const runs: TextRun[] = [];
  let length = 0;
  let from: number | null = null;
  let to: number | null = null;
  /** At the start of a line, nothing on it yet: a block starting here needs no new one. */
  let fresh = true;
  let lineBreakDue = false;

  const add = (text: string, format: TextFormat) => {
    if (!text) return;
    const { link, color, highlight, ...marks } = format;
    runs.push({
      text,
      ...marks,
      ...(color ? { color } : {}),
      ...(highlight ? { highlight } : {}),
      ...(link ? { link } : {}),
    });
    length += text.length;
  };
  const beginLine = () => {
    if (lineBreakDue) add('\n', PLAIN_FORMAT);
    lineBreakDue = false;
  };
  const visit = (node: Node, format: TextFormat) => {
    if (isText(node)) {
      const text = node.nodeValue ?? '';
      if (text) {
        beginLine();
        fresh = false;
      }
      if (range?.startContainer === node) from = length + range.startOffset;
      if (range?.endContainer === node) to = length + range.endOffset;
      add(text, format);
      return;
    }
    if (node.nodeName === 'BR') {
      beginLine();
      fresh = false;
      // One that ends its line only holds the line open
      const last = !node.nextSibling && node.parentNode !== root;
      if (!last && node.nextSibling) lineBreakDue = true;
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.nodeName === 'STYLE' || node.nodeName === 'SCRIPT') return;
    const block = node !== root && BLOCKS.has(node.nodeName);
    if (block) {
      if (!fresh) lineBreakDue = true;
      beginLine();
      fresh = true;
    }
    const own = node === root ? format : formatOfElement(node, format);
    const children = Array.from(node.childNodes);
    const at = () => {
      if (children.length > 0 && lineBreakDue) return length + 1;
      return length;
    };
    children.forEach((child, i) => {
      if (range?.startContainer === node && range.startOffset === i) from = at();
      if (range?.endContainer === node && range.endOffset === i) to = at();
      visit(child, own);
    });
    if (range?.startContainer === node && range.startOffset >= children.length) from = length;
    if (range?.endContainer === node && range.endOffset >= children.length) to = length;
    if (block) {
      lineBreakDue = true;
      fresh = false;
    }
  };
  visit(root, PLAIN_FORMAT);
  return { runs: textRuns({ text: plainText(runs), runs }), from, to };
}

function formatOfElement(el: HTMLElement, outer: TextFormat): TextFormat {
  const { fontWeight, fontStyle } = el.style;
  const tag = el.nodeName;
  const lines = `${el.style.textDecorationLine} ${el.style.textDecoration}`;
  return {
    bold: fontWeight
      ? fontWeight === 'bold' || Number(fontWeight) >= 600
      : outer.bold || tag === 'B' || tag === 'STRONG',
    italic: fontStyle ? fontStyle !== 'normal' : outer.italic || tag === 'I' || tag === 'EM',
    underline:
      outer.underline || el.dataset.underline !== undefined || tag === 'U' || tag === 'INS',
    strike: outer.strike || lines.includes('line-through') || tag === 'S' || tag === 'DEL',
    code: outer.code || el.dataset.code !== undefined || tag === 'CODE',
    color: el.dataset.color ?? outer.color,
    highlight: el.dataset.highlight ?? outer.highlight,
    link: el.dataset.link ?? (tag === 'A' ? el.getAttribute('href') : outer.link),
  };
}
