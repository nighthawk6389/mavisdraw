import type { Diagram, MavisElement, Point } from '@mavisdraw/types';
import { fromCsv, TABLE } from '@mavisdraw/math';
import type { ExcalidrawFile, Measure } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { placeLabels, reglueArrowEndpoints } from '../stores/elementBindings';
import { toast } from '../stores/toastStore';
import { undoAction } from '../editor/undoAction';
import { registerNewDiagram } from '../services/diagramSync';
import { useSelectionStore } from '../stores/selectionStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { registerFilePasteHandler, registerTextPasteHandler } from '../hooks/useClipboard';
import { readCells, readCsv, type PastedCell } from '../editor/cellClipboard';
import { tableOf } from '../editor/cellPaste';
import { insertPictures, withSmallerPictures } from '../utils/imageInsert';
import { widestWord, wrappedTextSize } from '../utils/textLayout';
import { remapImport } from './remapImport';
import { shiftClearOf } from '../layout/placement';
import { importMermaidText, looksLikeMermaid } from './diagramAsCode';

export type ImportFormat = 'mavisdraw' | 'excalidraw' | 'drawio' | 'markdown' | 'mermaid' | 'png';

/**
 * MavisDraw's Markdown (docs/llm-markdown-syntax.md): a title, then an
 * Elements list; or part of a map, from one of its headings on.
 */
export function looksLikeMapMarkdown(text: string): boolean {
  if (!/^#{2,6}\s+Elements\s*$/m.test(text)) return false;
  return /^\s*#\s+\S/.test(text) || (/^\s*#/.test(text) && /^- \[\w+\] "/m.test(text));
}

/**
 * Text as it was meant: what's inside a fenced code block (```json … ```)
 * when that's all there is, as an assistant's answer often wraps a file, or
 * draw.io's clipboard decoded.
 */
export function unfence(text: string): string {
  const fenced = /^\s*```[\w-]*\s*\n([\s\S]*?)\n\s*```\s*$/.exec(text);
  const inner = fenced ? fenced[1] : text;
  // draw.io puts what you copy on the clipboard as URL-encoded XML
  if (/^\s*%3Cmx(GraphModel|file)/i.test(inner)) {
    try {
      return decodeURIComponent(inner.trim());
    } catch {
      return inner;
    }
  }
  return inner;
}

/**
 * What a text is, by its content (and its file name, when there is one):
 * a .mavisdraw file (or just its scene: diagrams, elements and the root),
 * an Excalidraw file, a draw.io diagram, a map in MavisDraw's Markdown, or
 * a Mermaid diagram of a kind there is a reader for (or a document with some
 * in it). Null for anything else.
 */
export function detectTextFormat(text: string, filename?: string): ImportFormat | null {
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'mmd' || ext === 'mermaid') return 'mermaid';
  if (looksLikeMapMarkdown(text)) return 'markdown';
  if (looksLikeMermaid(text)) return 'mermaid';
  if (ext === 'mavisdraw') return 'mavisdraw';
  if (ext === 'excalidraw') return 'excalidraw';
  if (ext === 'drawio') return 'drawio';
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (parsed.type === 'mavisdraw') return 'mavisdraw';
    if (parsed.type === 'excalidraw' || parsed.type === 'excalidraw/clipboard') return 'excalidraw';
    if (asScene(parsed)) return 'mavisdraw';
  } catch {
    if (text.includes('<mxfile') || text.includes('<mxGraphModel')) return 'drawio';
  }
  return null;
}

/** A bare scene ({ diagrams, elements, rootDiagramId }), or one under `scene`. */
function asScene(value: Record<string, unknown>): Record<string, unknown> | null {
  const scene = (value.scene ?? value) as Record<string, unknown>;
  return Array.isArray(scene.diagrams) && Array.isArray(scene.elements) ? scene : null;
}

/** A .mavisdraw file's text, from a whole file or just its scene. */
function asMavisDrawFile(text: string): string {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (parsed.type === 'mavisdraw') return text;
  const scene = asScene(parsed)!;
  const diagrams = scene.diagrams as Diagram[];
  return JSON.stringify({
    type: 'mavisdraw',
    version: 1,
    appVersion: '0.1.0',
    exportedAt: Date.now(),
    scene: {
      ...scene,
      rootDiagramId:
        scene.rootDiagramId ?? diagrams.find((d) => !d.parentDiagramId)?.id ?? diagrams[0]?.id,
    },
  });
}

const SUPPORTED =
  'a .mavisdraw file (or its JSON), a map in MavisDraw Markdown, Mermaid, Excalidraw, ' +
  'draw.io, a CSV file, or a picture with its diagram inside';

/** Text that's an SVG picture. */
export const isSvg = (text: string): boolean =>
  /^\s*(?:<\?xml[^>]*>\s*)?(?:<!DOCTYPE[^>]*>\s*|<!--[\s\S]*?-->\s*)*<svg\b/i.test(text);

/**
 * The diagram a picture carries besides showing it: a PNG exported from
 * MavisDraw, or an SVG or PNG from draw.io or Excalidraw. Null when it's a
 * picture and nothing more.
 */
export async function sceneInPicture(
  file: Blob,
): Promise<
  | { format: 'png'; content: ArrayBuffer }
  | { format: 'drawio' | 'excalidraw'; content: string }
  | null
> {
  if (!/^image\/(png|svg\+xml)$/.test(file.type)) return null;
  try {
    const content = await file.arrayBuffer();
    const [{ hasMavisDrawScene }, { diagramInPicture }] = await Promise.all([
      import('@mavisdraw/export'),
      import('@mavisdraw/compat'),
    ]);
    if (hasMavisDrawScene(content)) return { format: 'png', content };
    const inside = await diagramInPicture(content);
    return inside && { format: inside.format, content: inside.text };
  } catch (err) {
    // (Damaged, it's still a picture)
    console.warn('The diagram in a picture can’t be read:', err);
    return null;
  }
}

/** Import the diagram a picture carries. */
async function importPicture(file: Blob): Promise<boolean> {
  const scene = await sceneInPicture(file);
  if (scene) return importScene(scene.format, scene.content);
  toast(
    'There’s no diagram inside this picture. To add it as a picture, drop it on the canvas.',
    'error',
  );
  return false;
}

/**
 * Import pasted or loaded text into the diagram on screen: its top level
 * joins this diagram, its nested diagrams become this project's. False
 * (with the reason shown) when it isn't something MavisDraw reads. `at`:
 * where a table goes (others go beside what's there).
 */
export async function importText(raw: string, filename?: string, at?: Point): Promise<boolean> {
  const text = unfence(raw);
  if (isSvg(text)) return importPicture(new Blob([text], { type: 'image/svg+xml' }));
  const format = detectTextFormat(text, filename);
  const cells = format ? null : cellsOf(text, filename);
  if (cells) return importCells(cells, at);
  // (A kind of Mermaid's with no reader: what it is, and what can be read, is said)
  const other = !format && (await import('@mavisdraw/compat')).otherMermaidKind(text);
  if (format === 'mermaid' || other) {
    const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
    return importMermaidText(text, at);
  }
  if (!format) {
    toast(`Nothing to import: paste or choose ${SUPPORTED}.`, 'error');
    return false;
  }
  return importScene(format, text);
}

/** Import a file: by its name and content (some pictures carry the diagram they show). */
export async function importFile(file: File, at?: Point): Promise<boolean> {
  const picture = /\.(png|svg)$/i.exec(file.name)?.[1].toLowerCase();
  if (picture) {
    const type = picture === 'png' ? 'image/png' : 'image/svg+xml';
    return importPicture(file.type === type ? file : new Blob([file], { type }));
  }
  if (/\.(xlsx?|xlsm|ods|numbers)$/i.test(file.name)) {
    toast(
      'Copy the cells in your spreadsheet and paste them here, or save it as CSV first.',
      'error',
    );
    return false;
  }
  return importText(decoded(await file.arrayBuffer()), file.name, at);
}

/**
 * Files dropped on the canvas or pasted. A picture goes in as a picture,
 * unless it carries the diagram it shows: then that's what goes in. Any
 * other file is imported.
 */
export async function placeFiles(files: File[], at: Point): Promise<void> {
  const pictures: File[] = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      await importFile(file, at);
      continue;
    }
    const scene = await sceneInPicture(file);
    if (scene) await importScene(scene.format, scene.content);
    else pictures.push(file);
  }
  if (pictures.length > 0) await insertPictures(pictures, at);
}

/** A file's words: UTF-8, or as Excel saves them where that isn't what it uses. */
function decoded(bytes: ArrayBuffer): string {
  const [first, second] = new Uint8Array(bytes.slice(0, 2));
  if (first === 0xff && second === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Rows of cells: a CSV file, or one's words (or a spreadsheet's, or Markdown's) pasted to import. */
function cellsOf(text: string, filename?: string): PastedCell[][] | null {
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'csv' || ext === 'tsv') return readCsv(text);
  const cells = readCells(text);
  if (cells || /[<{]/.test(text.trim()[0] ?? '')) return cells;
  // (Words with commas in them aren't cells: every line has as many)
  const rows = fromCsv(text, 2 * TABLE.maxCells) ?? [];
  const wide = rows[0]?.length ?? 0;
  const even = rows.length > 1 && wide > 1 && rows.every((row) => row.at(-1) !== '');
  return even ? readCsv(text) : null;
}

/** Cells as a table: about a point, or beside what's on the diagram. */
function importCells(cells: PastedCell[][], at?: Point): boolean {
  const store = useElementsStore.getState();
  const table = tableOf(cells, at ?? getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 });
  const others = Array.from(store.elements.values()).filter(
    (el) => el.diagramId === table.diagramId,
  );
  const shift = at ? null : shiftClearOf([table], others);
  store.addElement(shift ? { ...table, x: table.x + shift.x, y: table.y + shift.y } : table);
  useSelectionStore.getState().select(table.id);
  getCanvasController()?.invalidate();
  if (!at) getCanvasController()?.zoomToSelection();
  toast(`Imported a table of ${cells.length} rows`, 'success', undoAction());
  return true;
}

/** How large words are in our fonts, for reading files that were laid out in others. */
const sizeOfWords: Measure = (words, width = Infinity) => {
  const { text, runs, fontSize, fontFamily, lineHeight } = words;
  return {
    ...wrappedTextSize(text, width, fontSize, fontFamily, lineHeight, runs),
    word: widestWord(words),
  };
};

/** Import a scene in one of the file formats into the diagram on screen, as one undo step. */
export async function importScene(
  format: Exclude<ImportFormat, 'mermaid'>,
  content: string | ArrayBuffer,
): Promise<boolean> {
  try {
    // Parsers load on demand so they don't weigh down the editor bundle
    const [exportModule, compat] = await Promise.all([
      import('@mavisdraw/export'),
      import('@mavisdraw/compat'),
    ]);
    let diagrams: Diagram[] = [];
    let elements: MavisElement[] = [];
    let rootDiagramId: string | undefined;
    switch (format) {
      case 'markdown': {
        // Names and connections, no positions: laid out as the draw-map
        // skill lays it out, every level
        const { deserializeScene } = await import('@mavisdraw/llm');
        const scene = exportModule.layoutScene(deserializeScene(content as string));
        ({ diagrams, elements, rootDiagramId } = scene);
        break;
      }
      case 'mavisdraw': {
        const result = exportModule.importMavisDrawFile(asMavisDrawFile(content as string));
        ({ diagrams, elements, rootDiagramId } = result);
        break;
      }
      case 'excalidraw': {
        const file = JSON.parse(content as string) as ExcalidrawFile;
        ({ diagrams, elements } = compat.importFromExcalidraw(file));
        elements = await withSmallerPictures(elements);
        break;
      }
      case 'drawio': {
        const file = await compat.inflateDrawio(content as string);
        ({ diagrams, elements } = compat.importFromDrawio(file, { measure: sizeOfWords }));
        elements = await withSmallerPictures(elements);
        break;
      }
      case 'png': {
        const result = exportModule.importFromPng(content as ArrayBuffer);
        if (!result) {
          toast('This PNG has no MavisDraw diagram in it.', 'error');
          return false;
        }
        ({ diagrams, elements } = result);
        break;
      }
    }

    if (elements.length === 0 && diagrams.length === 0) {
      toast('Nothing to import: it has no shapes.', 'error');
      return false;
    }

    // Into this project: the file's top level joins the diagram on screen,
    // its nested diagrams become this project's (fresh ids throughout, so
    // nothing is written back to where the file came from, and importing
    // twice doesn't collide). Nothing already here is replaced.
    const { diagrams: current, activeDiagramId } = useDiagramStore.getState();
    const target = current.get(activeDiagramId);
    if (!target) return false;
    // Files written by hand or by older versions can leave out the lists
    // the editor walks (a shape's bound elements, its groups)
    elements = elements.map((el) => ({
      ...el,
      boundElements: Array.isArray(el.boundElements) ? el.boundElements : [],
      groupIds: Array.isArray(el.groupIds) ? el.groupIds : [],
    }));
    const imported = remapImport({ diagrams, elements, rootDiagramId }, target);

    const store = useElementsStore.getState();
    // Beside what's already on this diagram, never on top of it
    const onScreen = imported.elements.filter((el) => el.diagramId === target.id);
    const shift = shiftClearOf(
      onScreen,
      Array.from(store.elements.values()).filter((el) => el.diagramId === target.id),
    );
    if (shift) {
      imported.elements = imported.elements.map((el) =>
        el.diagramId === target.id ? { ...el, x: el.x + shift.x, y: el.y + shift.y } : el,
      );
    }
    store.beginHistoryBatch();
    try {
      store.pushHistory();
      useDiagramStore.setState((prev) => {
        const next = new Map(prev.diagrams);
        for (const d of imported.diagrams) next.set(d.id, d);
        return { diagrams: next };
      });
      useElementsStore.setState((prev) => {
        const next = new Map(prev.elements);
        for (const el of imported.elements) next.set(el.id, el);
        // draw.io has a label all over its shape: ours have a place in it
        if (format === 'drawio') placeLabels(next, imported.elements);
        // Connectors onto their shapes now, whatever the file said their
        // points were (not only once a shape is moved)
        for (const el of imported.elements) {
          if ((el.type === 'arrow' || el.type === 'line') && (el.startBinding || el.endBinding)) {
            reglueArrowEndpoints(next, el.id);
          }
        }
        return { elements: next };
      });
      for (const d of imported.diagrams) registerNewDiagram(d);
    } finally {
      useElementsStore.getState().endHistoryBatch();
    }
    // What came in, selected and in view, as a paste would be
    useSelectionStore
      .getState()
      .selectMultiple(
        imported.elements
          .filter(
            (el) =>
              el.diagramId === target.id &&
              !el.isDeleted &&
              !('containerId' in el && el.containerId),
          )
          .map((el) => el.id),
      );
    getCanvasController()?.invalidate();
    getCanvasController()?.zoomToSelection();

    const shapes = elements.filter(
      (el) => el.type !== 'text' && el.type !== 'arrow' && el.type !== 'line',
    ).length;
    const levels = imported.diagrams.length;
    toast(
      `Imported ${shapes} shape${shapes === 1 ? '' : 's'}` +
        (levels > 0 ? ` and ${levels} nested diagram${levels === 1 ? '' : 's'}` : ''),
      'success',
      undoAction(),
    );
    return true;
  } catch (err) {
    console.error('Import failed:', err);
    toast(`Couldn't import: ${err instanceof Error ? err.message : 'unknown error'}`, 'error');
    return false;
  }
}

let installed = false;

/**
 * Paste a whole diagram onto the canvas: a .mavisdraw file's JSON (or just
 * its scene), Excalidraw JSON, draw.io XML, an SVG or a map in MavisDraw's
 * Markdown.
 * (Mermaid has its own handler; copied shapes come as MavisDraw's own
 * clipboard data and never reach here.)
 */
export function installScenePaste(): void {
  if (installed) return;
  installed = true;
  registerFilePasteHandler((files, at) => void placeFiles(files, at));
  registerTextPasteHandler((raw) => {
    const text = unfence(raw);
    if (isSvg(text) && /<\/svg>\s*$/i.test(text)) {
      const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
      void placeFiles([new File([text], 'pasted.svg', { type: 'image/svg+xml' })], at);
      return true;
    }
    const format = detectTextFormat(text);
    if (!format || format === 'mermaid' || format === 'png') return false;
    void importScene(format, text);
    return true;
  });
}
