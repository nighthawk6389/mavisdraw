import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement, PdfExportOptions } from '@mavisdraw/types';
import { PDFDocument } from 'pdf-lib';
import { exportToPdf } from '../pdf';

const DOT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Every canvas a page was drawn on. */
let canvases: Array<{ width: number; height: number }>;
const scaled = vi.fn();

beforeEach(() => {
  canvases = [];
  scaled.mockClear();
  const ctx = new Proxy({}, { get: (_, key) => (key === 'scale' ? scaled : () => undefined) });
  vi.stubGlobal('document', {
    createElement: () => {
      const drawn = { getContext: () => ctx, toDataURL: () => `data:image/png;base64,${DOT}` };
      const canvas = { width: 0, height: 0, ...drawn };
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
async function pagesOf(boxes: MavisElement[]) {
  const diagrams = boxes.map((b) => ({ id: b.diagramId, title: b.diagramId }) as Diagram);
  const blob = await exportToPdf(
    diagrams,
    new Map(boxes.map((b) => [b.diagramId, [b]])),
    options,
    () => undefined,
  );
  const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  return pdf.getPages().map((page) => page.getSize());
}

describe('a page for each diagram', () => {
  it('is as large as what’s on it, drawn as sharp as it’s asked for', async () => {
    const pages = await pagesOf([box('shop', 800, 400), box('pay', 300, 200)]);
    expect(pages.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([
      [880, 480],
      [380, 280],
    ]);
    expect(canvases.map((c) => c.width)).toEqual([880 * 3, 380 * 3]);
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
