import { useLayoutEffect } from 'react';
import type { Point, TextElement } from '@mavisdraw/types';
import {
  copySelection,
  deleteSelection,
  parseClipboardEnvelope,
  pasteInternal,
  pasteInPlace,
} from '../editor/actions';
import { pastedText, pastedTextBox } from '../editor/pastedText';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { canEdit } from '../stores/permissionStore';
import { pasteCells, tableOf } from '../editor/cellPaste';
import { pickedCells } from '../editor/cells';
import { clearPicked, removePicked } from '../editor/tableEdits';
import { copiedCells, readCells } from '../editor/cellClipboard';

/**
 * Text pasted onto the canvas that isn't MavisDraw data. Returns true when
 * handled. Other modules (e.g. diagram-as-code import) can register handlers
 * that run before the default "make a text element" behaviour.
 */
export type TextPasteHandler = (text: string, at: Point) => boolean;
const textPasteHandlers: TextPasteHandler[] = [];

export function registerTextPasteHandler(handler: TextPasteHandler): () => void {
  textPasteHandlers.push(handler);
  return () => {
    const i = textPasteHandlers.indexOf(handler);
    if (i >= 0) textPasteHandlers.splice(i, 1);
  };
}

type FilePasteHandler = (files: File[], at: Point) => void;
let placePastedFiles: FilePasteHandler | null = null;

/** What takes pasted files: pictures, and diagrams to import. */
export function registerFilePasteHandler(handler: FilePasteHandler): void {
  placePastedFiles = handler;
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true;
}

function pasteText(text: string, html = ''): void {
  const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
  for (const handler of textPasteHandlers) {
    if (handler(text, at)) return;
  }

  const store = useElementsStore.getState();
  // From a spreadsheet, or a table in a document: a table
  const cells = readCells(text, html);
  if (cells) {
    const table = tableOf(cells, at);
    store.addElement(table);
    useSelectionStore.getState().select(table.id);
    return;
  }

  // Default: drop the text on the canvas as a text element
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const base = store.createElement('text', diagramId, at.x, at.y, 200, 30) as TextElement;
  const words = { ...base, ...pastedText(text, html) };
  const zoom = getCanvasController()?.getViewport?.().zoom ?? 1;
  const view = { width: window.innerWidth / zoom, height: window.innerHeight / zoom };
  const el: TextElement = { ...words, ...pastedTextBox(words, at, view) };
  store.addElement(el);
  useSelectionStore.getState().select(el.id);
  // Pasted near an edge, a paragraph may run off it: its start is in view
  if (el.autoResize === false) {
    const { x, y, width, height } = el;
    const box = { x, y, width, height: Math.min(height, view.height / 2) };
    getCanvasController()?.panInto?.(box);
  }
}

// Browsers that don't dispatch clipboard events on non-editable targets
// (Safari) still get keyboard copy/cut/paste through these fallbacks.
let pendingFallback: ReturnType<typeof setTimeout> | null = null;
function scheduleFallback(fn: () => void): void {
  if (pendingFallback) clearTimeout(pendingFallback);
  pendingFallback = setTimeout(() => {
    pendingFallback = null;
    fn();
  }, 120);
}
function cancelFallback(): void {
  if (pendingFallback) clearTimeout(pendingFallback);
  pendingFallback = null;
}

/** Until when a paste event is Ctrl/Cmd+Shift+V's: paste in place, not at the pointer. */
let inPlaceUntil = 0;

/** Wire the system clipboard to the canvas (mount once in the editor). */
export function useClipboard(enabled = true): void {
  // (Before the canvas is on screen, not some time after: a key pressed as
  // soon as it shows would be lost)
  useLayoutEffect(() => {
    if (!enabled) return;

    const onCopy = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return;
      cancelFallback();
      if (copyCells(e)) return;
      const envelope = copySelection();
      if (!envelope) return;
      e.clipboardData?.setData('text/plain', JSON.stringify(envelope));
      e.preventDefault();
    };

    /** The cells picked in a table, for here, a spreadsheet or a document. */
    const copyCells = (e: ClipboardEvent) => {
      const picked = pickedCells();
      if (!picked) return null;
      const { text, html } = copiedCells(picked);
      e.clipboardData?.setData('text/plain', text);
      e.clipboardData?.setData('text/html', html);
      e.preventDefault();
      return picked;
    };

    const onCut = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target) || !canEdit()) return;
      cancelFallback();
      const cells = copyCells(e);
      if (cells) {
        if (cells.whole) removePicked(cells, cells.whole);
        else clearPicked(cells);
        return;
      }
      const envelope = copySelection();
      if (!envelope) return;
      e.clipboardData?.setData('text/plain', JSON.stringify(envelope));
      e.preventDefault();
      deleteSelection();
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      if (!canEdit()) return;
      cancelFallback();
      const data = e.clipboardData;
      e.preventDefault();

      // (Excel puts a picture of its cells beside them)
      const html = data?.getData('text/html');
      const files = Array.from(data?.files ?? []);
      const pasted = files.some((f) => f.type.startsWith('image/')) || !html;
      const text = data?.getData('text/plain') ?? '';
      if (files.length > 0 && pasted && !(html && readCells(text, html, { one: true }))) {
        const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
        placePastedFiles?.(files, at);
        return;
      }

      const envelope = parseClipboardEnvelope(text);
      const inPlace = performance.now() < inPlaceUntil;
      inPlaceUntil = 0;
      if (envelope) {
        useElementsStore.getState().setClipboardFromEnvelope(envelope);
        if (inPlace) pasteInPlace();
        else pasteInternal();
        return;
      }
      const picked = pickedCells();
      // (An empty cell is something to paste too: it empties those it goes on)
      const cells = picked && readCells(text, html, { one: true });
      if (picked && (cells || text.trim())) {
        pasteCells(picked, cells ?? [[pastedText(text, html ?? '')]]);
        return;
      }
      if (text.trim()) {
        pasteText(text, html);
        return;
      }
      if (inPlace) pasteInPlace();
      else pasteInternal();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      // (A table's cells go only by the clipboard itself)
      if (pickedCells() && ['c', 'x', 'v'].includes(key)) return;
      // Ctrl/Cmd+Shift+V: paste in place (Figma); the paste event that
      // follows carries the clipboard, else the in-app one is used
      if (e.shiftKey) {
        if (key === 'v' && canEdit()) {
          inPlaceUntil = performance.now() + 1000;
          scheduleFallback(() => {
            inPlaceUntil = 0;
            pasteInPlace();
          });
        }
        return;
      }
      if (key === 'c') {
        // Keep the in-app clipboard current even if no copy event follows
        copySelection();
      } else if (!canEdit()) {
        return;
      } else if (key === 'x') {
        scheduleFallback(() => {
          copySelection();
          deleteSelection();
        });
      } else if (key === 'v') {
        scheduleFallback(() => pasteInternal());
      }
    };

    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
      cancelFallback();
    };
  }, [enabled]);
}
