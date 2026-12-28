import { isMermaidEr, parseMermaidEr } from './er';
import { parseMermaidFlowchart, type MermaidGraph } from './parse';

/** Either kind of Mermaid diagram there is a reader for: a flowchart, or a data model. */
export function parseMermaid(text: string): MermaidGraph {
  return isMermaidEr(text) ? parseMermaidEr(text) : parseMermaidFlowchart(text);
}
