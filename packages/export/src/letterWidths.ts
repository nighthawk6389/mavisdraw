/**
 * How wide letters are in Arial, which Helvetica shares: from a space to a
 * tilde, in thousandths of the text's size. For breaking lines where there
 * are no fonts to measure with (a README's image is drawn on the server).
 */
// prettier-ignore
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
// prettier-ignore
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** How wide a line is in them. A letter with an accent is as wide as without. */
export function sansWidth(line: string, size: number, bold: boolean): number {
  const widths = bold ? BOLD : REGULAR;
  let thousandths = 0;
  for (const letter of line) {
    if (/\p{M}/u.test(letter)) continue;
    const code = letter.normalize('NFD').codePointAt(0)!;
    // Chinese, Japanese, Korean and emoji are square; anything else, a usual letter
    const square = code >= 0x2e80 || (code >= 0x1100 && code <= 0x11ff);
    thousandths += widths[code - 32] ?? (square ? 1000 : 556);
  }
  return (thousandths * size) / 1000;
}
