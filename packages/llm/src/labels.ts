import type {
  FrameElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { isTable, listMarker, tableName } from '@mavisdraw/math';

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

/**
 * What a shape's label calls it: its title, without the list under it. A
 * label that's only a list is called by its first item (a numbered one, as
 * in "1. Sign in", with its number).
 */
export function labelName(text: string): string {
  const end = titleEnd(text);
  if (end > 0) return text.slice(0, end).trim();
  for (const line of text.split('\n')) {
    const marker = listMarker(line);
    const words = line.slice(marker?.length ?? 0).trim();
    if (words) return marker?.kind === 'number' ? line.trim() : words;
  }
  return '';
}

/** What a label says under its name: its list, with any lines after it. */
export function labelDetails(text: string): string {
  const end = titleEnd(text);
  if (end > 0)
    return text
      .slice(end)
      .replace(/^\s*\n/, '')
      .trimEnd();
  return text.trim() === labelName(text) ? '' : text.trimEnd();
}

/** A label with its name changed, and the list under it kept. */
export function renamedLabel(text: string, name: string): string {
  if (labelName(text) === name) return text;
  const end = titleEnd(text);
  if (end > 0) return name + text.slice(end);
  // Only a list: one item is the name; several get a title
  return text.trim().includes('\n') ? `${name}\n${text}` : name;
}

/** Text bound inside a shape (its label), if any. */
export function getBoundText(
  el: MavisElement,
  elementMap: Map<string, MavisElement>,
): string | null {
  for (const bound of el.boundElements) {
    if (bound.type === 'text') {
      const textEl = elementMap.get(bound.id) as TextElement | undefined;
      if (textEl?.text) return textEl.text.trim();
    }
  }
  return null;
}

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
