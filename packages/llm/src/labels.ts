import type {
  FrameElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import {
  formatted,
  isTable,
  listMarker,
  replaceRange,
  sliceRuns,
  tableName,
  textRuns,
  type FormattedText,
} from '@mavisdraw/math';

/** A sticky note: words beside the diagram, whatever they're in. */
export const isNote = (el: Pick<MavisElement, 'type'>): boolean =>
  el.type === 'rectangle' && (el as RectangleElement).stencil === 'sticky-note';

/** Where the title of a label ends: at the list under it, or its end. 0 when it's all list. */
function titleEnd(text: string): number {
  let at = 0;
  for (const line of text.split('\n')) {
    if (listMarker(line)) return text.slice(0, at).trim() ? text.slice(0, at).trimEnd().length : 0;
    at += line.length + 1;
  }
  return text.length;
}

type Range = [from: number, to: number];

/** Part of a text without the space round it. */
function trimmed(text: string, from: number, to: number): Range {
  const words = text.slice(from, to);
  const start = from + words.length - words.trimStart().length;
  return [start, Math.max(start, from + words.trimEnd().length)];
}

/** Where a label's name is in it. */
function nameRange(text: string): Range {
  const end = titleEnd(text);
  if (end > 0) return trimmed(text, 0, end);
  let at = 0;
  for (const line of text.split('\n')) {
    const marker = listMarker(line);
    const words = trimmed(text, at + (marker?.length ?? 0), at + line.length);
    if (words[1] > words[0]) {
      return marker?.kind === 'number' ? trimmed(text, at, at + line.length) : words;
    }
    at += line.length + 1;
  }
  return [0, 0];
}

/** …and what's under it. */
function detailsRange(text: string): Range {
  const end = titleEnd(text);
  const last = text.trimEnd().length;
  if (end > 0)
    return [Math.min(last, end + (/^\s*\n/.exec(text.slice(end))?.[0].length ?? 0)), last];
  return text.trim() === labelName(text) ? [0, 0] : [0, last];
}

/**
 * What a shape's label calls it: its title, without the list under it. A
 * label that's only a list is called by its first item (a numbered one, as
 * in "1. Sign in", with its number).
 */
export const labelName = (text: string): string => text.slice(...nameRange(text));

/** What a label says under its name: its list, with any lines after it. */
export const labelDetails = (text: string): string => text.slice(...detailsRange(text));

/** A label's name and what's under it, with their formats. */
export function labelParts(label: FormattedText): { name: FormattedText; details: FormattedText } {
  const runs = textRuns(label);
  const part = (range: Range) => formatted(sliceRuns(runs, ...range));
  return { name: part(nameRange(label.text)), details: part(detailsRange(label.text)) };
}

/** A label with its name changed, and the list under it kept. */
export function renamedLabel(text: string, name: string): string {
  if (labelName(text) === name) return text;
  const end = titleEnd(text);
  if (end > 0) return name + text.slice(end);
  // Only a list: one item is the name; several get a title
  return text.trim().includes('\n') ? `${name}\n${text}` : name;
}

/** A label with another name, in formats of its own, and what's under it kept. */
export function renamedWith(label: FormattedText, name: FormattedText): FormattedText {
  const runs = textRuns(label);
  if (titleEnd(label.text) > 0) {
    return formatted(replaceRange(runs, ...nameRange(label.text), textRuns(name)));
  }
  const several = label.text.trim().includes('\n');
  return formatted([...textRuns(name), ...(several ? [{ text: '\n' }, ...runs] : [])]);
}

/** The label in a shape or on a connector, with its formats, if any. */
export function getBoundLabel(
  el: Pick<MavisElement, 'boundElements'>,
  elementMap: ReadonlyMap<string, MavisElement>,
): FormattedText | null {
  for (const bound of el.boundElements) {
    if (bound.type !== 'text') continue;
    const label = elementMap.get(bound.id) as TextElement | undefined;
    if (!label?.text) continue;
    const range = trimmed(label.text, 0, label.text.length);
    return label.runs
      ? formatted(sliceRuns(textRuns(label), ...range))
      : { text: label.text.trim() };
  }
  return null;
}

/** Text bound inside a shape (its label), if any. */
export const getBoundText = (
  el: Pick<MavisElement, 'boundElements'>,
  elementMap: ReadonlyMap<string, MavisElement>,
): string | null => getBoundLabel(el, elementMap)?.text ?? null;

/** What the text in a shape calls it (a sticky note is all of what it says), if anything. */
export function nameIn(el: Pick<MavisElement, 'type'>, text: string | null | undefined) {
  return (isNote(el) ? text?.trim() : text && labelName(text)) || null;
}

/** What people call an element: its text, portal label or the name in its label. */
export function getElementLabel(el: MavisElement, elementMap: Map<string, MavisElement>): string {
  if (el.type === 'text') {
    return (el as TextElement).text.trim() || 'Unnamed';
  }
  if (el.type === 'portal') {
    return (el as PortalElement).label || 'Unnamed Portal';
  }
  if (el.type === 'frame') return (el as FrameElement).name?.trim() || 'Unnamed frame';
  if (isTable(el)) return tableName(el) ?? 'Table';
  const name = nameIn(el, getBoundText(el, elementMap));
  if (name) return name;
  // Fallback to type + truncated id
  return `${el.type}_${el.id.slice(0, 6)}`;
}

/** The label a person gave an element, or null for an unnamed one. */
export function getGivenLabel(
  el: MavisElement,
  elementMap: Map<string, MavisElement>,
): string | null {
  if (el.type === 'portal') return (el as PortalElement).label.trim() || null;
  if (el.type === 'text') return (el as TextElement).text.trim() || null;
  if (el.type === 'frame') return (el as FrameElement).name?.trim() || null;
  if (isTable(el)) return tableName(el);
  return nameIn(el, getBoundText(el, elementMap));
}
