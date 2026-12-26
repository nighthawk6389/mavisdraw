import type { TextElement, TextRun } from '@mavisdraw/types';
import { formatOf, formatted, textRuns, type FormattedText } from '@mavisdraw/math';

/**
 * Labels as the HTML that draw.io and Miro keep them in, and back: words,
 * lines, bold and italic. Nothing else is taken from HTML.
 */

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A label's words as HTML, its bold and italic in the tags given. */
export function labelHtml(
  label: Pick<TextElement, 'text' | 'runs'>,
  tags: { bold: string; italic: string },
): string {
  let before = '\n';
  return textRuns(label)
    .map((run) => {
      const { bold, italic } = formatOf(run);
      // Spaces that HTML would drop (a list inside a list starts with some)
      let html = escapeHtml(run.text).replace(/ /g, (space, at: number, all: string) =>
        /[ \n]/.test(at > 0 ? all[at - 1] : before) ? '&nbsp;' : space,
      );
      before = run.text.slice(-1) || before;
      html = html.replace(/\r?\n/g, '<br>');
      if (italic) html = `<${tags.italic}>${html}</${tags.italic}>`;
      return bold ? `<${tags.bold}>${html}</${tags.bold}>` : html;
    })
    .join('');
}

const BLOCKS = new Set([
  'DIV',
  'P',
  'LI',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TR',
  'HR',
]);
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'HEAD', 'TITLE']);

interface Look {
  bold: boolean;
  italic: boolean;
}

/** What a label kept as HTML says, all of it in `base` but where it says otherwise. */
export function readLabelHtml(
  html: string | undefined,
  base: Look = { bold: false, italic: false },
): FormattedText {
  if (!html) return { text: '' };
  // Plain words, as in a cell that isn't HTML: its lines are its own
  if (!/<[a-z!/]/i.test(html)) {
    const text = decode(html)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ');
    return formatted([{ text: text.trim() ? text : '', ...base }]);
  }
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const runs: TextRun[] = [];
  let empty = true;
  let lineDue = false;
  const add = (text: string, look: Look) => {
    if (!text) return;
    if (lineDue && !empty) runs.push({ text: '\n' });
    lineDue = false;
    empty = false;
    runs.push({ text, ...look });
  };
  const atLineStart = () => lineDue || empty || /[ \n]$/.test(runs[runs.length - 1]?.text ?? '\n');
  const visit = (node: Node, look: Look, level: number) => {
    if (node.nodeType === 3) {
      let text = (node.nodeValue ?? '').replace(/[ \t\r\n]+/g, ' ');
      if (atLineStart()) text = text.replace(/^ /, '');
      add(text.replace(/\u00a0/g, ' '), look);
      return;
    }
    if (node.nodeType !== 1 || SKIPPED.has(node.nodeName)) return;
    const el = node as HTMLElement;
    if (el.nodeName === 'BR') {
      // One that ends its block adds no line; alone in it, it's the block's own
      const last = !el.nextSibling && el.parentNode !== body;
      if (last && el.previousSibling) return;
      if (lineDue && !empty) runs.push({ text: '\n' });
      lineDue = false;
      empty = false;
      if (!last) runs.push({ text: '\n' });
      return;
    }
    const own = lookOf(el, look);
    const block = BLOCKS.has(el.nodeName);
    if (block && !empty && runs[runs.length - 1]?.text !== '\n') lineDue = true;
    const list = el.nodeName === 'UL' || el.nodeName === 'OL';
    if (el.nodeName === 'LI') {
      const items = Array.from(el.parentNode?.children ?? []).filter((c) => c.nodeName === 'LI');
      const marker = el.parentNode?.nodeName === 'OL' ? `${items.indexOf(el) + 1}. ` : '• ';
      add('   '.repeat(Math.max(0, level - 1)) + marker, { bold: false, italic: false });
    }
    for (const child of Array.from(el.childNodes)) visit(child, own, list ? level + 1 : level);
    if (block && !empty) lineDue = true;
  };
  for (const child of Array.from(body.childNodes)) visit(child, base, 0);
  const read = formatted(runs);
  // (Spaces and lines at the end are how it was written, not what it says)
  const end = read.text.trimEnd().length;
  if (end === read.text.length) return read;
  let left = end;
  return formatted(
    textRuns(read).flatMap((run) => {
      const text = run.text.slice(0, Math.max(0, left));
      left -= run.text.length;
      return text ? [{ ...run, text }] : [];
    }),
  );
}

function lookOf(el: HTMLElement, outer: Look): Look {
  const { fontWeight, fontStyle } = el.style;
  return {
    bold: fontWeight
      ? /^bold/.test(fontWeight) || Number(fontWeight) >= 600
      : outer.bold || /^(B|STRONG|H[1-6])$/.test(el.nodeName),
    italic: fontStyle
      ? /^(italic|oblique)/.test(fontStyle)
      : outer.italic || /^(I|EM)$/.test(el.nodeName),
  };
}

/** `&amp;` and the like in words with no tags. */
function decode(text: string): string {
  if (!text.includes('&')) return text;
  // (In a <textarea>, whose content is words only, with its lines kept)
  const doc = new DOMParser().parseFromString(`<textarea>\n${text}</textarea>`, 'text/html');
  return doc.querySelector('textarea')?.value ?? text;
}
