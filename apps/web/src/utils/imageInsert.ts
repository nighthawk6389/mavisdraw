import type { ImageElement, MavisElement, Point } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { toast } from '../stores/toastStore';
import { getCanvasController } from '../components/canvas/canvasController';

/** Longest edge kept when storing an image (images are stored inline and synced). */
const MAX_STORED_EDGE = 1600;
/** Longest edge of the element when first placed on the canvas. */
const MAX_PLACED_EDGE = 400;

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

/** Downscale very large images so they don't bloat saves and sync traffic. */
function downscale(
  img: HTMLImageElement,
  dataUrl: string,
  type: string,
  edge = MAX_STORED_EDGE,
): string {
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  if (longest <= edge) return dataUrl;
  const scale = edge / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const outType = type === 'image/jpeg' || type === 'image/webp' ? type : 'image/png';
  return canvas.toDataURL(outType, 0.85);
}

/**
 * The most a file's pictures come to together, in characters as stored. They
 * go to the server in one message, which takes 16 MB with all the rest.
 */
const MOST_TOGETHER = 10_000_000;
/** One that small isn't worth making smaller. */
const SMALL = 40_000;
const EDGES = [MAX_STORED_EDGE, 1000, 640, 400, 240];

/**
 * Elements from another app's file with their pictures no larger than those
 * put in here, or smaller still when there are a great many. One that can't
 * be read stays as it was.
 */
export async function withSmallerPictures(
  elements: MavisElement[],
  most = MOST_TOGETHER,
): Promise<MavisElement[]> {
  let made = elements;
  for (const edge of EDGES) {
    made = [];
    // (One by one: decoded, a picture is far larger than it's stored)
    for (const el of elements) made.push(await withPictureOf(el, edge));
    if (picturesIn(made) <= most) break;
  }
  return made;
}

const picturesIn = (elements: MavisElement[]): number =>
  elements.reduce((sum, el) => sum + (el.type === 'image' ? el.imageUrl.length : 0), 0);

async function withPictureOf(el: MavisElement, edge: number): Promise<MavisElement> {
  if (el.type !== 'image' || !el.imageUrl) return el;
  if (edge < MAX_STORED_EDGE && el.imageUrl.length < SMALL) return el;
  try {
    const type = /^data:([^;,]+)/.exec(el.imageUrl)?.[1] ?? '';
    const imageUrl = downscale(await loadImage(el.imageUrl), el.imageUrl, type, edge);
    return imageUrl.length < el.imageUrl.length || edge === MAX_STORED_EDGE
      ? { ...el, imageUrl }
      : el;
  } catch {
    return el;
  }
}

/** A picture as it goes on the canvas: stored no larger than needed, and its size there. */
async function readPicture(file: Blob) {
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = Math.min(1, MAX_PLACED_EDGE / longest);
  return {
    imageUrl: downscale(img, original, file.type),
    width: img.naturalWidth * scale,
    height: img.naturalHeight * scale,
  };
}

/** Between pictures put in together. */
const BETWEEN = 20;

/**
 * Put pictures on the diagram about `at` (canvas coordinates), several in
 * rows, as one step to undo, and select them. Says so if any can't be read.
 */
export async function insertPictures(files: Blob[], at: Point): Promise<ImageElement[]> {
  const read = await Promise.allSettled(files.map(readPicture));
  const pictures = read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const unread = read.length - pictures.length;
  if (unread > 0) {
    for (const r of read) if (r.status === 'rejected') console.error('Unread picture:', r.reason);
    toast(
      files.length === 1
        ? 'Couldn’t read that picture. PNG, JPEG, GIF, WebP and SVG files work.'
        : `Couldn’t read ${unread} of the ${files.length} pictures.`,
      'error',
    );
  }
  if (pictures.length === 0) return [];

  const perRow = Math.ceil(Math.sqrt(pictures.length));
  const rows: (typeof pictures)[] = [];
  for (let i = 0; i < pictures.length; i += perRow) rows.push(pictures.slice(i, i + perRow));
  const heights = rows.map((row) => Math.max(...row.map((p) => p.height)));
  const total = heights.reduce((sum, h) => sum + h, 0) + BETWEEN * (rows.length - 1);

  const store = useElementsStore.getState();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const placed: ImageElement[] = [];
  let y = at.y - total / 2;
  rows.forEach((row, i) => {
    let x = at.x - (row.reduce((sum, p) => sum + p.width, 0) + BETWEEN * (row.length - 1)) / 2;
    for (const { imageUrl, width, height } of row) {
      const base = store.createElement('image', diagramId, x, y, width, height) as ImageElement;
      placed.push({ ...base, imageUrl, aspectRatio: width / height });
      x += width + BETWEEN;
    }
    y += heights[i] + BETWEEN;
  });
  store.beginHistoryBatch();
  try {
    for (const picture of placed) store.addElement(picture);
  } finally {
    store.endHistoryBatch();
  }
  useSelectionStore.getState().selectMultiple(placed.map((el) => el.id));
  getCanvasController()?.invalidate();
  return placed;
}
