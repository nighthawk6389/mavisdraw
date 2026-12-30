import { isMermaidClass, parseMermaidClass } from './class';
import { isMermaidEr, parseMermaidEr } from './er';
import { parseMermaidFlowchart } from './flow';
import type { MermaidGraph } from './parse';
import { isMermaidState, parseMermaidState } from './state';

/** Any kind of Mermaid diagram that's things joined to each other: a flowchart, a data model… */
export function parseMermaid(text: string): MermaidGraph {
  if (isMermaidState(text)) return parseMermaidState(text);
  if (isMermaidClass(text)) return parseMermaidClass(text);
  return isMermaidEr(text) ? parseMermaidEr(text) : parseMermaidFlowchart(text);
}
