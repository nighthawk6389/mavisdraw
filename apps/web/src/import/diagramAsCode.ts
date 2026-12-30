import type { Point } from '@mavisdraw/types';
import { registerTextPasteHandler } from '../hooks/useClipboard';
import { toast } from '../stores/toastStore';
import { undoAction } from '../editor/undoAction';
import { revealSelection } from '../editor/actions';
import { getCanvasController } from '../components/canvas/canvasController';

/** Cheap check (no parser loaded) for a Mermaid diagram of a kind there is a reader for. */
export function looksLikeMermaid(text: string): boolean {
  // (Its settings and comments first, which can be long: each is stepped over once)
  let at =
    /^\s*(?:```\s*mermaid\s*\n\s*)?(?:---[^\S\n]*\n[\s\S]*?\n[^\S\n]*---[^\S\n]*\n\s*)?/i.exec(
      text,
    )![0].length;
  while (text.startsWith('%%', at)) {
    const settings = text.startsWith('%%{', at);
    const end = text.indexOf(settings ? '}%%' : '\n', at);
    if (end < 0) return false;
    at = end + (settings ? 3 : 1);
    while (/\s/.test(text.charAt(at))) at++;
  }
  // `graph` starts plenty of sentences: nothing but which way it goes comes after it
  return /^(?:(?:graph|flowchart(?:-elk)?)(?:[ \t]+(?:TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?:[;\r\n]|%%|$)|(?:erDiagram|sequenceDiagram|stateDiagram(?:-v2)?)\b)/i.test(
    text.slice(at, at + 200),
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Import Mermaid text into the active diagram, reporting the outcome. */
export async function importMermaidText(text: string, at: Point): Promise<boolean> {
  try {
    const [compat, { importMermaidGraph }, { importMermaidSequence }] = await Promise.all([
      import('@mavisdraw/compat'),
      import('./mermaidImport'),
      import('./sequenceImport'),
    ]);
    if (compat.isMermaidSequence(text)) {
      const sequence = compat.parseMermaidSequence(text);
      importMermaidSequence(sequence, at);
      getCanvasController()?.invalidate();
      revealSelection();
      const said = sequence.steps.filter((step) => step.type === 'message').length;
      toast(
        `Imported a sequence of ${plural(said, 'message')} from Mermaid`,
        'success',
        undoAction(),
      );
      return true;
    }
    const graph = compat.parseMermaid(text);
    const result = await importMermaidGraph(graph, at);
    getCanvasController()?.invalidate();
    // All of it: larger than the window, it ran off both sides
    revealSelection();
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
