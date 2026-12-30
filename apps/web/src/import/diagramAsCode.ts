import type { Point } from '@mavisdraw/types';
import { isLinear } from '../stores/elementBindings';
import { registerTextPasteHandler } from '../hooks/useClipboard';
import { toast } from '../stores/toastStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { undoAction } from '../editor/undoAction';
import { revealSelection, zoomToFit } from '../editor/actions';
import { getCanvasController } from '../components/canvas/canvasController';
import { placeImported } from './placeImported';

/** A document with a Mermaid diagram in it: a README, an answer with one between its words. */
const FENCED = /^(?:[ \t]*>)*[ \t]*(?:`{3,}|~{3,}|:{3,})[ \t]*mermaid\b/im;

/** Cheap check (no parser loaded) for a Mermaid diagram, or a document with some in it. */
export function looksLikeMermaid(text: string): boolean {
  if (FENCED.test(text)) return true;
  // (Its settings and comments first, which can be long: each is stepped over once)
  let at = /^\s*(?:---[^\S\n]*\n[\s\S]*?\n[^\S\n]*---[^\S\n]*\n\s*)?/.exec(text)![0].length;
  while (text.startsWith('%%', at)) {
    const settings = text.startsWith('%%{', at);
    const end = text.indexOf(settings ? '}%%' : '\n', at);
    if (end < 0) return false;
    at = end + (settings ? 3 : 1);
    while (/\s/.test(text.charAt(at))) at++;
  }
  // `graph` starts plenty of sentences: nothing but which way it goes comes after it
  return /^(?:(?:graph|flowchart(?:-elk)?)(?:[ \t]+(?:TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?:[;\r\n]|%%|$)|(?:erDiagram|sequenceDiagram|stateDiagram(?:-v2)?|classDiagram(?:-v2)?)\b)/i.test(
    text.slice(at, at + 200),
  );
}

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const READERS = 'Flowcharts and sequence, class, state and entity relationship diagrams can be.';

type Compat = typeof import('@mavisdraw/compat');

/** One diagram onto the canvas, about a point: what's there of it, and what it is, for the toast. */
async function importOne(
  compat: Compat,
  { text, heading }: { text: string; heading?: string },
  at: Point,
): Promise<{ drawn: string[]; said: string }> {
  const other = compat.otherMermaidKind(text);
  if (other) throw new Error(`${other} can’t be imported yet. ${READERS}`);
  if (compat.isMermaidSequence(text)) {
    const { importMermaidSequence } = await import('./sequenceImport');
    const sequence = compat.parseMermaidSequence(text);
    const { drawn } = importMermaidSequence({ ...sequence, title: sequence.title ?? heading }, at);
    const messages = sequence.steps.filter((step) => step.type === 'message').length;
    return { drawn, said: `a sequence of ${plural(messages, 'message')}` };
  }
  const { importMermaidGraph } = await import('./mermaidImport');
  const graph = compat.parseMermaid(text);
  const title = graph.title ?? heading;
  const { drawn, diagrams } = await importMermaidGraph({ ...graph, title }, at);
  const n = graph.nodes.size;
  const shapes = compat.isMermaidClass(text)
    ? plural(n, 'class', 'classes')
    : plural(n, compat.isMermaidEr(text) ? 'table' : 'shape');
  const nested = diagrams > 0 ? ` and ${plural(diagrams, 'nested diagram')}` : '';
  return { drawn, said: `${shapes}${nested}` };
}

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Import Mermaid text into the active diagram, reporting the outcome. Of a
 * document with several diagrams, each goes beside the last, with the
 * heading it's under there.
 */
export async function importMermaidText(text: string, at: Point): Promise<boolean> {
  const store = useElementsStore.getState();
  const { activeDiagramId } = useDiagramStore.getState();
  const wasEmpty = Array.from(store.elements.values()).every(
    (el) => el.isDeleted || el.diagramId !== activeDiagramId,
  );
  try {
    const compat = await import('@mavisdraw/compat');
    const found = compat.mermaidDiagrams(text);
    if (found.length === 1) {
      const { drawn, said } = await importOne(compat, { text: found[0].text }, at);
      placeImported([drawn], at);
      toast(`Imported ${said} from Mermaid`, 'success', undoAction());
    } else {
      const imported: string[][] = [];
      const problems: string[] = [];
      store.beginHistoryBatch();
      try {
        for (const diagram of found) {
          try {
            imported.push((await importOne(compat, diagram, at)).drawn);
          } catch (err) {
            problems.push(`${diagram.heading ? `“${diagram.heading}”: ` : ''}${reasonOf(err)}`);
          }
        }
        placeImported(imported, at);
      } finally {
        store.endHistoryBatch();
      }
      if (imported.length === 0) throw new Error(problems[0]);
      selectAll(imported.flat());
      toast(`Imported ${plural(imported.length, 'diagram')} from Mermaid`, 'success', undoAction());
      if (problems.length > 0) {
        toast(`${plural(problems.length, 'diagram')} left out. ${problems[0]}`, 'error');
      }
    }
    getCanvasController()?.invalidate();
    // All of it: larger than the window, it ran off both sides. Beside what's
    // there, as close as that's looked at
    if (wasEmpty) zoomToFit();
    else revealSelection();
    return true;
  } catch (err) {
    toast(`Couldn't import Mermaid: ${reasonOf(err)}`, 'error');
    return false;
  }
}

/** Pick what came in, as each import does: its shapes, whose words and connectors come along. */
function selectAll(ids: string[]): void {
  const { elements } = useElementsStore.getState();
  const own = ids.filter((id) => {
    const el = elements.get(id);
    return el && !isLinear(el) && !(el.type === 'text' && el.containerId);
  });
  useSelectionStore.getState().selectMultiple(own);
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
