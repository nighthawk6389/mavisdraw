import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement, PdfExportOptions } from '@mavisdraw/types';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
} from 'pdf-lib';
import { exportToPdf, opaquePixels } from '../pdf';

const png = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
/** A red dot, see-through or not; and what a browser makes of a canvas nothing shows through. */
const DOT = png(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
);
const SOLID = png(
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAB0lEQVR4nGM4IScHalZFkgAAAAlJREFUQQxwFgBBAAYZFwiy6wAAAABJRU5ErkJggg==',
);

/** Every canvas a page was drawn on. */
let canvases: Array<{ width: number; height: number }>;
const scaled = vi.fn();
let picture = DOT;

beforeEach(() => {
  canvases = [];
  picture = DOT;
  scaled.mockClear();
  const ctx = new Proxy({}, { get: (_, key) => (key === 'scale' ? scaled : () => undefined) });
  vi.stubGlobal('document', {
    createElement: () => {
      const toBlob = (done: (blob: Blob) => void) => done(new Blob([picture as BlobPart]));
      const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob };
      canvases.push(canvas);
      return canvas;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const box = (diagramId: string, width: number, height: number) =>
  ({
    ...{ id: `${diagramId}-box`, type: 'rectangle', diagramId, x: 0, y: 0, width, height },
    ...{ angle: 0, isDeleted: false },
  }) as MavisElement;
const options: PdfExportOptions = {
  ...{ format: 'pdf', includeBackground: true, scale: 3, renderMode: 'clean' },
  ...{ includeNestedDiagrams: true, multiPage: true, pageSize: 'auto' },
};
async function pdfOf(boxes: MavisElement[], within: Record<string, string> = {}) {
  const diagrams = boxes.map(
    ({ diagramId: id }) => ({ id, title: id, parentDiagramId: within[id] ?? null }) as Diagram,
  );
  const blob = await exportToPdf(
    diagrams,
    new Map(boxes.map((b) => [b.diagramId, [b]])),
    options,
    () => undefined,
  );
  return PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
}
const pagesOf = async (boxes: MavisElement[]) =>
  (await pdfOf(boxes)).getPages().map((page) => page.getSize());

/** The bookmarks: each one's name, its page, how many are open in it and what's under it. */
type Bookmark = [title: string, page: number, count: number | undefined, under: Bookmark[]];
function bookmarksOf(pdf: PDFDocument): Bookmark[] {
  const refs = pdf.getPages().map((page) => page.ref);
  const under = (parent: PDFDict): Bookmark[] => {
    const found: Bookmark[] = [];
    let at = parent.lookupMaybe(PDFName.of('First'), PDFDict);
    for (; at; at = at.lookupMaybe(PDFName.of('Next'), PDFDict)) {
      expect(at.lookup(PDFName.of('Parent'))).toBe(parent);
      found.push([
        at.lookup(PDFName.of('Title'), PDFHexString).decodeText(),
        refs.findIndex((ref) => ref === at!.lookup(PDFName.of('Dest'), PDFArray).get(0)),
        at.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber(),
        under(at),
      ]);
    }
    return found;
  };
  const outlines = pdf.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  return outlines ? under(outlines) : [];
}

describe('a page for each diagram', () => {
  it('is as large as what’s on it, drawn as sharp as it’s asked for', async () => {
    const pages = await pagesOf([box('shop', 800, 400), box('pay', 300, 200)]);
    // (With its name over it)
    const NAME = 35 + 24;
    expect(pages.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([
      [880, 480 + NAME],
      [380, 280 + NAME],
    ]);
    expect(canvases.map((c) => c.width)).toEqual([880 * 3, 380 * 3]);
    expect(await pagesOf([box('shop', 800, 400)])).toEqual([{ width: 880, height: 480 }]);
  });

  it('is in the bookmarks, under the one it’s nested in', async () => {
    const boxes = ['shop', 'pay', 'cards', 'ship'].map((id) => box(id, 100, 100));
    const within = { pay: 'shop', cards: 'pay', ship: 'empty', empty: 'shop' };
    expect(bookmarksOf(await pdfOf(boxes, within))).toEqual([
      ['shop', 0, 1, [['pay', 1, -1, [['cards', 2, undefined, []]]]]],
      ['ship', 3, undefined, []],
    ]);
    const alone = await pdfOf(boxes.slice(0, 1));
    expect(bookmarksOf(alone)).toEqual([]);
    expect(alone.getTitle()).toBe('shop');
  });

  it('has the picture as the browser packed it, when nothing shows through', async () => {
    expect(opaquePixels(DOT)).toBeNull();
    expect(opaquePixels(new Uint8Array(10))).toBeNull();
    const pixels = opaquePixels(SOLID)!;
    expect([pixels.width, pixels.height]).toEqual([3, 2]);
    picture = SOLID;
    const pdf = await pdfOf([box('shop', 800, 400)]);
    const images = pdf.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter((o) => o instanceof PDFRawStream && o.dict.has(PDFName.of('DecodeParms')));
    expect(images).toHaveLength(1);
    expect((images[0] as PDFRawStream).contents).toEqual(pixels.data);
  });

  it('is one a reader opens and a browser can draw, however large the map', async () => {
    const [page] = await pagesOf([box('huge', 40_000, 9_000)]);
    expect(page.width).toBeLessThanOrEqual(14_400);
    expect(page.width).toBeGreaterThan(14_300);
    // (All of it, in the shape it has)
    expect((page.width - 80) / (page.height - 80)).toBeCloseTo(40 / 9, 2);
    const [canvas] = canvases;
    expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(16_384);
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(16_384 * 8_192 + 16_384);
    expect(canvas.width / page.width).toBeCloseTo(canvas.height / page.height, 1);
  });
});
