/**
 * Laying text out in lines, shared by the editor's canvas, its label sizing
 * and the SVG export, so a label wraps the same everywhere.
 */

/** How wide a connector's label gets before it wraps (canvas units). */
export const CONNECTOR_LABEL_WIDTH = 200;

/**
 * Wrap text to a width, word by word, as the canvas draws a label: each
 * paragraph (line break) on its own lines, and a word too long for the width
 * (a URL, a long identifier) broken where it has to be, as CSS
 * `overflow-wrap: anywhere` does, so it stays inside its shape. The renderer
 * and label sizing share this, so what's measured is what's drawn.
 */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth || (!current && word.length <= 1)) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      // Too long for a line of its own: as much as fits on each line
      let rest = word;
      while (rest.length > 1 && measure(rest) > maxWidth) {
        const fits = longestFitting(rest, maxWidth, measure);
        lines.push(rest.slice(0, fits));
        rest = rest.slice(fits);
      }
      current = rest;
    }
    lines.push(current);
  }
  return lines;
}

/** How many leading characters of `word` fit in `maxWidth` (at least one). */
function longestFitting(word: string, maxWidth: number, measure: (s: string) => number): number {
  let lo = 1;
  let hi = word.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(word.slice(0, mid)) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
