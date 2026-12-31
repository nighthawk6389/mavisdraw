import type {
  MavisElement,
  Diagram,
  PdfExportOptions,
  RenderMode,
} from '@mavisdraw/types';
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import { computeElementsBounds } from './utils/bounds';
import { withHeading } from './levels.js';
import { LINK_ICON } from './linkIcons.js';
import { largestScale } from './png.js';

type RenderElementCallback = (
  ctx: CanvasRenderingContext2D,
  element: MavisElement,
  renderMode: RenderMode,
) => void;

// Page sizes in points (1 point = 1/72 inch)
const PAGE_SIZES = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
} as const;

const DEFAULT_PADDING = 40;

/** The longest a page may be for readers to open it (200 inches). */
const MAX_PAGE = 14_400;

/** Somewhere on a page that opens a web page, or another diagram's page in the file. */
export type PdfLink = {
  /** Its box, in the diagram's coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** What it's called, for readers that say so. */
  name: string;
  /** Drawn there as a badge: otherwise it's over something that shows it. */
  badge?: boolean;
} & ({ url: string } | { diagramId: string });

/**
 * Export diagrams to a PDF Blob.
 *
 * Strategy: Render each diagram to an offscreen canvas (PNG), then embed
 * the images into a PDF document using pdf-lib, with the links over them.
 * Of several, each has its name on its page, and in the bookmarks.
 */
export async function exportToPdf(
  diagrams: Diagram[],
  elementsByDiagram: Map<string, MavisElement[]>,
  options: PdfExportOptions,
  renderElement: RenderElementCallback,
  /** What opens something on a diagram's page: the last is on top. */
  linksOf: (diagramId: string) => PdfLink[] = () => [],
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const pages = new Map<string, PDFPage>();
  /** Placed once every page is there to go to. */
  const areas: Array<{ page: PDFPage; link: PdfLink; rect: number[] }> = [];

  // Determine which diagrams to include
  const diagramsToExport = options.includeNestedDiagrams
    ? diagrams
    : diagrams.slice(0, 1);

  for (const diagram of diagramsToExport) {
    const level = (elementsByDiagram.get(diagram.id) ?? []).filter((el) => !el.isDeleted);
    if (level.length === 0) continue;
    const elements =
      diagramsToExport.length > 1 ? withHeading(diagram.id, level, diagram.title) : level;

    const drawn = computeElementsBounds(elements);
    if (!drawn || drawn.width === 0 || drawn.height === 0) continue;
    const links = linksOf(diagram.id);
    const bounds = around(drawn, links);

    // Determine page dimensions
    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === 'auto') {
      // As large as what's on it; a huge map, as large as a page can be
      const room = MAX_PAGE - DEFAULT_PADDING * 2;
      const fit = Math.min(1, room / bounds.width, room / bounds.height);
      pageWidth = bounds.width * fit + DEFAULT_PADDING * 2;
      pageHeight = bounds.height * fit + DEFAULT_PADDING * 2;
    } else {
      const size = PAGE_SIZES[options.pageSize];
      pageWidth = size.width;
      pageHeight = size.height;
    }

    // Scale to fit page
    const availableW = pageWidth - DEFAULT_PADDING * 2;
    const availableH = pageHeight - DEFAULT_PADDING * 2;
    const scaleX = availableW / bounds.width;
    const scaleY = availableH / bounds.height;
    const fitScale = Math.min(scaleX, scaleY, options.scale);

    // Create offscreen canvas (no sharper than a browser can draw: it'd be blank)
    const sharpness = Math.min(
      options.scale,
      largestScale({ width: pageWidth, height: pageHeight }, 0),
    );
    const canvasWidth = Math.ceil(pageWidth * sharpness);
    const canvasHeight = Math.ceil(pageHeight * sharpness);
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d', { alpha: !options.includeBackground });
    if (!ctx) continue;

    // White background
    if (options.includeBackground) {
      ctx.fillStyle = diagram.viewBackgroundColor || '#ffffff';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    // Transform to fit content
    ctx.save();
    ctx.scale(sharpness, sharpness);

    const scaledW = bounds.width * fitScale;
    const scaledH = bounds.height * fitScale;
    const offsetX = (pageWidth - scaledW) / 2;
    const offsetY = (pageHeight - scaledH) / 2;

    ctx.translate(offsetX, offsetY);
    ctx.scale(fitScale, fitScale);
    ctx.translate(-bounds.x, -bounds.y);

    for (const element of elements) {
      renderElement(ctx, element, options.renderMode);
    }
    for (const link of links) if (link.badge) drawBadge(ctx, link);
    ctx.restore();

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    await cover(page, await pngOf(canvas));
    pages.set(diagram.id, page);
    for (const link of links) {
      // (A PDF's heights go up from the foot of the page)
      const left = offsetX + (link.x - bounds.x) * fitScale;
      const top = pageHeight - offsetY - (link.y - bounds.y) * fitScale;
      const rect = [left, top - link.height * fitScale, left + link.width * fitScale, top];
      areas.push({ page, link, rect });
    }
  }
  for (const { page, link, rect } of areas) {
    const to = 'url' in link ? undefined : pages.get(link.diagramId);
    if (!to && !('url' in link)) continue;
    const goes = to
      ? { Dest: [to.ref, 'Fit'] }
      : { A: { Type: 'Action', S: 'URI', URI: ascii((link as { url: string }).url) } };
    const annotation = pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      Contents: PDFHexString.fromText(link.name),
      ...goes,
    });
    page.node.addAnnot(pdfDoc.context.register(annotation));
  }

  if (pages.size > 1) addBookmarks(pdfDoc, pages, diagramsToExport);
  if (diagrams[0]?.title) pdfDoc.setTitle(diagrams[0].title, { showInWindowTitleBar: true });

  // If no pages were added, add a blank page
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage();
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

/** A canvas as a PNG file. */
async function pngOf(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('a page couldn’t be drawn');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Draw a picture over all of a page. */
async function cover(page: PDFPage, png: Uint8Array): Promise<void> {
  const { width, height } = page.getSize();
  const picture = opaquePixels(png);
  if (!picture) {
    page.drawImage(await page.doc.embedPng(png), { x: 0, y: 0, width, height });
    return;
  }
  // As the browser packed it, which readers can unpack: taking a large one
  // apart to pack it again here takes a second or more, with everything stopped
  const { context } = page.doc;
  const image = PDFRawStream.of(
    context.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: picture.width,
      Height: picture.height,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
      DecodeParms: { Predictor: 15, Colors: 3, BitsPerComponent: 8, Columns: picture.width },
    }),
    picture.data,
  );
  const name = page.node.newXObject('Page', context.register(image));
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(width, 0, 0, height, 0, 0),
    drawObject(name),
    popGraphicsState(),
  );
}

/** A PNG's packed pixels, if they're plain red, green and blue (nothing see-through). */
export function opaquePixels(
  png: Uint8Array,
): { width: number; height: number; data: Uint8Array } | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const kind = (at: number) => String.fromCharCode(...png.subarray(at + 4, at + 8));
  const FIRST = 8;
  if (png.length < 33 || kind(FIRST) !== 'IHDR') return null;
  const [depth, colours, , , interlaced] = png.subarray(24, 29);
  if (depth !== 8 || colours !== 2 || interlaced !== 0) return null;
  const parts: Uint8Array[] = [];
  for (let at = FIRST; at + 12 <= png.length; ) {
    const length = view.getUint32(at);
    if (kind(at) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let filled = 0;
  for (const part of parts) {
    data.set(part, filled);
    filled += part.length;
  }
  return { width: view.getUint32(16), height: view.getUint32(20), data };
}

/** The pages by name, each under the one it's nested in; the topmost opened. */
function addBookmarks(pdf: PDFDocument, pages: Map<string, PDFPage>, diagrams: Diagram[]): void {
  const { context } = pdf;
  const parentOf = new Map(diagrams.map((d) => [d.id, d.parentDiagramId]));
  const under = new Map<string | null, string[]>();
  for (const id of pages.keys()) {
    // (One that isn't in the file, or in itself, is under what that's in)
    const seen = new Set([id]);
    let parent = parentOf.get(id) ?? null;
    while (parent && !pages.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      parent = parentOf.get(parent) ?? null;
    }
    const at = parent && pages.has(parent) ? parent : null;
    under.set(at, [...(under.get(at) ?? []), id]);
  }
  const titles = new Map(diagrams.map((d) => [d.id, d.title]));

  /** Writes the entries under one: which is first and last, and how many show once it's open. */
  const write = (ids: string[], parent: PDFRef, open: boolean) => {
    const refs = ids.map(() => context.nextRef());
    let shown = ids.length;
    ids.forEach((id, i) => {
      const nested = under.get(id);
      const inside = nested && write(nested, refs[i], false);
      if (inside && open) shown += inside.shown;
      const entry = {
        Title: PDFHexString.fromText(titles.get(id) || 'Untitled'),
        Parent: parent,
        Dest: [pages.get(id)!.ref, 'Fit'],
        ...(i > 0 && { Prev: refs[i - 1] }),
        ...(i < refs.length - 1 && { Next: refs[i + 1] }),
        // (Closed, it's said with a minus)
        ...(inside && { ...inside.ends, Count: open ? inside.shown : -inside.shown }),
      };
      context.assign(refs[i], context.obj(entry));
    });
    return { ends: { First: refs[0], Last: refs[refs.length - 1] }, shown };
  };
  const top = under.get(null);
  if (!top) return;
  const root = context.nextRef();
  const { ends, shown } = write(top, root, true);
  context.assign(root, context.obj({ Type: 'Outlines', ...ends, Count: shown }));
  pdf.catalog.set(PDFName.of('Outlines'), root);
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

/** An address in a PDF: hexadecimal, so nothing in it can end it early. */
const ascii = (url: string) =>
  PDFHexString.of(
    Array.from(new TextEncoder().encode(url), (b) => b.toString(16).padStart(2, '0')).join(''),
  );

type Box = { x: number; y: number; width: number; height: number };

/** What's drawn, with the badges round it. */
function around(drawn: Box, links: PdfLink[]): Box {
  const boxes = [drawn, ...links.filter((l) => l.badge)];
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/** The badge a linked shape has, as SVG files draw it (`svgMarkup.ts`). */
function drawBadge(ctx: CanvasRenderingContext2D, { x, y, width, height }: Box): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, 6);
  ctx.fillStyle = '#f8f9fb';
  ctx.fill();
  ctx.strokeStyle = 'rgb(134 142 150 / 0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.translate(width / 5, height / 5);
  ctx.scale(0.5, 0.5);
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(LINK_ICON));
  ctx.restore();
}
