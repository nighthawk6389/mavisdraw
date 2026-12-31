import type { MavisElement, RenderMode, Diagram } from '@mavisdraw/types';
import { exportToPng } from '@mavisdraw/export';
import { CanvasRenderer } from '../components/canvas/CanvasRenderer';
import { sortByStacking } from '../stores/elementsStore';
import { whenFontsReady } from './fonts';
import type { CanvasStyle } from '../editor/canvasStyle';

let offscreen: CanvasRenderer | null = null;

/** A renderer bound to detached canvases, used only to draw elements for export. */
function exportRenderer(): CanvasRenderer {
  if (!offscreen) {
    offscreen = new CanvasRenderer(
      document.createElement('canvas'),
      document.createElement('canvas'),
    );
  }
  return offscreen;
}

/** Round what's drawn, unless it's asked otherwise. */
export const PNG_PADDING = 24;

export interface PngOptions {
  renderMode: RenderMode;
  scale?: number;
  padding?: number;
  background?: string | null;
  /** Embed the scene so the PNG can be re-imported as an editable diagram. */
  embedScene?: { diagrams: Diagram[]; rootDiagramId: string; elements?: MavisElement[] } | null;
  /** The look to draw it in (the embedded scene keeps its stored colours). Default paper. */
  canvasStyle?: CanvasStyle;
}

/** Render elements (one diagram, or several in one picture) to a PNG blob exactly as they look on the canvas. */
export async function renderElementsToPng(
  elements: MavisElement[],
  options: PngOptions,
): Promise<Blob> {
  await whenFontsReady();
  const renderer = exportRenderer();
  renderer.setCanvasStyle(options.canvasStyle ?? 'paper');
  const ordered = sortByStacking(elements.filter((el) => !el.isDeleted));
  renderer.setElementsContext(ordered);
  return exportToPng(
    ordered,
    {
      format: 'png',
      includeBackground: !!options.background,
      scale: options.scale ?? 2,
      includeNestedDiagrams: false,
      renderMode: options.renderMode,
      embedScene: !!options.embedScene,
      padding: options.padding ?? PNG_PADDING,
    },
    (ctx, element, mode) => renderer.renderElement(ctx, element, mode),
    options.background ?? undefined,
    options.embedScene?.diagrams,
    options.embedScene?.rootDiagramId,
    options.embedScene?.elements,
  );
}

/** Copy elements to the system clipboard as a PNG (paste into Slack, docs, email). */
export async function copyElementsAsPng(
  elements: MavisElement[],
  renderMode: RenderMode,
): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
  // Safari requires the promise to be passed directly to ClipboardItem
  const blobPromise = renderElementsToPng(elements, { renderMode, background: '#ffffff' });
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
    return true;
  } catch (err) {
    console.error('Copy as PNG failed:', err);
    return false;
  }
}
