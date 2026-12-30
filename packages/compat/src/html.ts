import type { TextElement, TextRun } from '@mavisdraw/types';
import {
  formatOf,
  formatted,
  PLAIN_FORMAT,
  textRuns,
  webLink,
  type FormattedText,
  type TextFormat,
} from '@mavisdraw/math';

/**
 * Text as HTML, and back: the labels draw.io and Miro keep, and what's copied
 * from (or for) a web page or a document. Words, lines, lists and the formats
 * a text here has; nothing else is taken from HTML.
 */

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A label's words as HTML, their formats in the tags given (none: left out). */
export function labelHtml(
  label: Pick<TextElement, 'text' | 'runs'>,
  tags: { bold: string; italic: string; underline: string; strike: string; code?: string },
): string {
  let before = '\n';
  return textRuns(label)
    .map((run) => {
      const { bold, italic, underline, strike, code, color, highlight, link } = formatOf(run);
      // (A link to a diagram means nothing in another app)
      const href = webLink(link);
      // Spaces that HTML would drop (a list inside a list starts with some)
      let html = escapeHtml(run.text).replace(/ /g, (space, at: number, all: string) =>
        /[ \n]/.test(at > 0 ? all[at - 1] : before) ? '&nbsp;' : space,
      );
      before = run.text.slice(-1) || before;
      html = html.replace(/\r?\n/g, '<br>');
      const within = (tag: string | false | undefined) => {
        if (tag) html = `<${tag}>${html}</${tag}>`;
      };
      within(code && tags.code);
      within(strike && tags.strike);
      within(underline && tags.underline);
      within(italic && tags.italic);
      within(bold && tags.bold);
      // (Checked to be hex colours)
      const look = [color && `color: ${color}`, highlight && `background-color: ${highlight}`];
      if (color || highlight) {
        html = `<span style="${look.filter(Boolean).join('; ')}">${html}</span>`;
      }
      return href ? `<a href="${escapeHtml(href).replace(/"/g, '&quot;')}">${html}</a>` : html;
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
  'TABLE',
  'PRE',
  'BLOCKQUOTE',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'MAIN',
  'ASIDE',
  'NAV',
  'DL',
  'DT',
  'DD',
  'FIGURE',
  'FIGCAPTION',
]);
const SKIPPED = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'HEAD',
  'TITLE',
  'NOSCRIPT',
  'TEXTAREA',
  'SELECT',
  'svg',
]);

/** Where Word says an item's marker is: `mso-list:l0 level2 lfo1` on it, `mso-list:Ignore` on the marker. */
const WORD_LIST = /mso-list:\s*(Ignore|[^;"]*?level(\d))/i;

interface HtmlReading {
  /** Words' own colours count too (a drawing's do; a web page's are mostly that page's look). */
  colours?: boolean;
  /** Whether words in a font are a name from code. */
  isCode?: (font: string) => boolean;
}

/**
 * What text in HTML says, all of it in `base` but where it says otherwise.
 */
export function readLabelHtml(
  html: string | undefined,
  base: Partial<TextFormat> = {},
  { colours = false, isCode }: HtmlReading = {},
): FormattedText {
  const outer: TextFormat = { ...PLAIN_FORMAT, ...base };
  if (!html) return { text: '' };
  // Plain words, as in a cell that isn't HTML: its lines are its own
  if (!/<[a-z!/]/i.test(html)) {
    const text = decode(html)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ');
    return formatted([asRun(text.trim() ? text : '', outer)]);
  }
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const runs: TextRun[] = [];
  let empty = true;
  let lineDue = false;
  /** Right after an item's marker: a block there goes on beside it. */
  let marked = false;
  const add = (text: string, look: TextFormat) => {
    if (!text) return;
    if (lineDue && !empty) runs.push({ text: '\n' });
    lineDue = false;
    empty = false;
    marked = false;
    runs.push(asRun(text, look));
  };
  const addMarker = (kind: string, level: number) => {
    add('   '.repeat(Math.max(0, level - 1)) + kind, PLAIN_FORMAT);
    marked = true;
  };
  const atLineStart = () => lineDue || empty || /[ \n]$/.test(runs[runs.length - 1]?.text ?? '\n');
  const visit = (node: Node, look: TextFormat, level: number, asIs: boolean) => {
    if (node.nodeType === 3) {
      let text = node.nodeValue ?? '';
      if (asIs) text = text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
      else {
        text = text.replace(/[ \t\r\n]+/g, ' ');
        if (atLineStart()) text = text.replace(/^ /, '');
      }
      add(text.replace(/\u00a0/g, ' '), look);
      return;
    }
    if (node.nodeType !== 1 || SKIPPED.has(node.nodeName)) return;
    const el = node as HTMLElement;
    if (el.style.display === 'none') return;
    // Word's lists are paragraphs with their marker written in them
    const word = WORD_LIST.exec(el.getAttribute('style') ?? '');
    if (word?.[1] === 'Ignore') {
      const number = /^\s*(\d+)[.)]/.exec(el.textContent ?? '');
      addMarker(number ? `${number[1]}. ` : '• ', level);
      return;
    }
    if (el.nodeName === 'BR') {
      // One that ends its block adds no line; alone in it, it's the block's own
      const last = endsBlock(el, 'nextSibling', body);
      if (last && !endsBlock(el, 'previousSibling', body)) return;
      if (lineDue && !empty) runs.push({ text: '\n' });
      lineDue = false;
      empty = false;
      if (!last) runs.push({ text: '\n' });
      return;
    }
    const own = lookOf(el, look, { colours, isCode });
    const block = BLOCKS.has(el.nodeName);
    if (block && !empty && !marked && !runs[runs.length - 1]?.text.endsWith('\n')) lineDue = true;
    // A row's cells, side by side
    if (/^T[DH]$/.test(el.nodeName) && el.previousElementSibling && !atLineStart()) add('  ', look);
    const list = el.nodeName === 'UL' || el.nodeName === 'OL';
    if (el.nodeName === 'LI') {
      const items = Array.from(el.parentNode?.children ?? []).filter((c) => c.nodeName === 'LI');
      const first = Number(el.parentElement?.getAttribute('start')) || 1;
      const ordered = el.parentNode?.nodeName === 'OL';
      addMarker(ordered ? `${items.indexOf(el) + first}. ` : '• ', level);
    }
    const inside = word ? Number(word[2]) : list ? level + 1 : level;
    const { whiteSpace } = el.style;
    const kept = whiteSpace ? whiteSpace.startsWith('pre') : asIs || el.nodeName === 'PRE';
    for (const child of Array.from(el.childNodes)) visit(child, own, inside, kept);
    if (block && !empty) {
      lineDue = true;
      marked = false;
    }
  };
  for (const child of Array.from(body.childNodes)) visit(child, outer, 0, false);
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

/** Whether nothing is beside a node, on that side, in the block it's in (bold ends no line). */
function endsBlock(node: Node, side: 'nextSibling' | 'previousSibling', body: Node): boolean {
  for (let at: Node | null = node; at && at !== body; at = at.parentNode) {
    if (at !== node && BLOCKS.has(at.nodeName)) return true;
    if (at[side]) return false;
  }
  return false;
}

const asRun = (text: string, { color, highlight, link, ...marks }: TextFormat): TextRun => ({
  text,
  ...marks,
  ...(color ? { color } : {}),
  ...(highlight ? { highlight } : {}),
  ...(link ? { link } : {}),
});

/** A marker pen's yellow, for a page's <mark>. */
const MARKED = '#ffec99';

/** The first colour in a CSS value (or a <font color>), as hex; none for see-through ones. */
export function hexColour(value: string | null | undefined): string | null {
  const hex = /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(value ?? '')?.[1];
  if (hex) return `#${hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex}`.toLowerCase();
  const rgb = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/i.exec(value ?? '');
  if (!rgb || Number(rgb[4] ?? 1) === 0) return null;
  const part = (n: string) => Math.min(255, Number(n)).toString(16).padStart(2, '0');
  return `#${part(rgb[1])}${part(rgb[2])}${part(rgb[3])}`;
}

function lookOf(el: HTMLElement, outer: TextFormat, { colours, isCode }: HtmlReading): TextFormat {
  const { fontWeight, fontStyle } = el.style;
  // (A linked word's own look: not the underline its page gave it)
  const linked = el.nodeName === 'A' || !!el.closest('a');
  const color = colours
    ? (hexColour(el.style.color) ??
      (el.nodeName === 'FONT' ? hexColour(el.getAttribute('color')) : null))
    : null;
  const behind = colours ? hexColour(el.style.backgroundColor) : null;
  const font = isCode && (el.style.fontFamily || el.getAttribute('face'));
  const decoration = `${el.style.textDecoration} ${el.style.textDecorationLine}`;
  return {
    bold: fontWeight
      ? /^bold/.test(fontWeight) || Number(fontWeight) >= 600
      : outer.bold || /^(B|STRONG|H[1-6])$/.test(el.nodeName),
    italic: fontStyle
      ? /^(italic|oblique)/.test(fontStyle)
      : outer.italic || /^(I|EM)$/.test(el.nodeName),
    underline:
      outer.underline ||
      (!linked && (decoration.includes('underline') || /^(U|INS)$/.test(el.nodeName))),
    strike:
      outer.strike || decoration.includes('line-through') || /^(S|STRIKE|DEL)$/.test(el.nodeName),
    code: font ? isCode(font) : outer.code || /^(CODE|KBD|SAMP|TT)$/.test(el.nodeName),
    color: color ?? outer.color,
    highlight: behind ?? (el.nodeName === 'MARK' ? MARKED : outer.highlight),
    link: el.nodeName === 'A' ? webLink(el.getAttribute('href')) : outer.link,
  };
}

/** `&amp;` and the like in words with no tags. */
function decode(text: string): string {
  if (!text.includes('&')) return text;
  // (In a <textarea>, whose content is words only, with its lines kept)
  const doc = new DOMParser().parseFromString(`<textarea>\n${text}</textarea>`, 'text/html');
  return doc.querySelector('textarea')?.value ?? text;
}
