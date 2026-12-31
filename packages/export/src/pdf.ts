import type {
  MavisElement,
  Diagram,
  PdfExportOptions,
  RenderMode,
} from '@mavisdraw/types';
import { PDFDocument, PDFHexString, type PDFPage } from 'pdf-lib';
import { computeElementsBounds } from './utils/bounds';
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
    const elements = (elementsByDiagram.get(diagram.id) ?? []).filter((el) => !el.isDeleted);
    if (elements.length === 0) continue;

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
    const ctx = canvas.getContext('2d');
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

    // Convert canvas to PNG
    const pngDataUrl = canvas.toDataURL('image/png');
    const pngBase64 = pngDataUrl.split(',')[1];
    const pngBytes = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));

    // Add page to PDF
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const pngImage = await pdfDoc.embedPng(pngBytes);
    page.drawImage(pngImage, {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    });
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

  // If no pages were added, add a blank page
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage();
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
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
