import type { Point } from '@mavisdraw/types';
import { registerTextPasteHandler } from '../hooks/useClipboard';
import { toast } from '../stores/toastStore';
import { undoAction } from '../editor/undoAction';
import { getCanvasController } from '../components/canvas/canvasController';

/** Cheap check (no parser loaded) for a Mermaid flowchart or entity relationship diagram. */
export function looksLikeMermaid(text: string): boolean {
  return /^\s*(?:```\s*mermaid\s*\n\s*)?(?:---\s*\n[\s\S]*?\n\s*---\s*\n)?(?:\s*%%[^\n]*\n)*\s*(?:graph|flowchart|erDiagram)\b/i.test(
    text,
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Import Mermaid text into the active diagram, reporting the outcome. */
export async function importMermaidText(text: string, at: Point): Promise<boolean> {
  try {
    const [compat, { importMermaidGraph }] = await Promise.all([
      import('@mavisdraw/compat'),
      import('./mermaidImport'),
    ]);
    const graph = compat.parseMermaid(text);
    const result = await importMermaidGraph(graph, at);
    getCanvasController()?.invalidate();
    const shapes = plural(graph.nodes.size, compat.isMermaidEr(text) ? 'table' : 'shape');
    const nested = result.diagrams;
    toast(
      nested > 0
        ? `Imported ${shapes} and ${plural(nested, 'nested diagram')} from Mermaid`
        : `Imported ${shapes} from Mermaid`,
      'success',
      undoAction(),
    );
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    toast(`Couldn't import Mermaid: ${message}`, 'error');
    return false;
  }
}

let installed = false;

/** Paste Mermaid onto the canvas → an editable, nestable diagram. */
export function installDiagramAsCodePaste(): void {
  if (installed) return;
  installed = true;
  registerTextPasteHandler((text, at) => {
    if (!looksLikeMermaid(text)) return false;
    void importMermaidText(text, at);
    return true;
  });
}
