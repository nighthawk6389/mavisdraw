import type { FrameElement } from '@mavisdraw/types';
import type { MermaidGraph, MermaidSubgraph } from '@mavisdraw/compat';
import { nameChange, nameRead } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';

/** The frames of a Mermaid map, each with the subgraph whose level it's on. */
export interface MermaidFrames {
  frames: Map<string, MermaidSubgraph>;
  /** The frame each thing is in, by its key on its level: a node, a frame, or `sg:<subgraph id>`. */
  frameOf: Map<string, string>;
}

/**
 * A graph whose frames aren't subgraphs any more: what's in one is on the
 * level the frame is on, and `frameOf` says it's in it.
 */
export function takeFrames(graph: MermaidGraph): MermaidGraph & MermaidFrames {
  const frames = new Map(Array.from(graph.subgraphs).filter(([, subgraph]) => subgraph.isFrame));
  const frameOf = new Map<string, string>();
  if (frames.size === 0) return { ...graph, frames, frameOf };
  /** The level something is on, given what it's in. */
  const levelOf = (id: string | null): string | null =>
    id !== null && frames.has(id) ? levelOf(frames.get(id)!.parent) : id;
  const put = (key: string, within: string | null) => {
    if (within !== null && frames.has(within)) frameOf.set(key, within);
  };
  const nodes = new Map(
    Array.from(graph.nodes, ([id, node]) => {
      put(id, node.subgraph);
      return [id, { ...node, subgraph: levelOf(node.subgraph) }];
    }),
  );
  const subgraphs = new Map<string, MermaidSubgraph>();
  for (const [id, subgraph] of graph.subgraphs) {
    put(frames.has(id) ? id : `sg:${id}`, subgraph.parent);
    const onLevel = { ...subgraph, parent: levelOf(subgraph.parent) };
    if (frames.has(id)) frames.set(id, onLevel);
    else subgraphs.set(id, onLevel);
  }
  return { ...graph, nodes, subgraphs, frames, frameOf };
}

/** A frame round what's laid out in it, called what the text calls it. */
export function frameFor(
  { title, runs, style }: MermaidSubgraph,
  diagramId: string,
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
): FrameElement {
  const store = useElementsStore.getState();
  const frame = {
    ...(store.createElement('frame', diagramId, x, y, width, height) as FrameElement),
    name: '',
  };
  if (style?.fill && style.fill !== 'none') {
    Object.assign(frame, { backgroundColor: style.fill, fillStyle: 'solid' });
  }
  if (style?.stroke) frame.strokeColor = style.stroke;
  if (style?.strokeWidth !== undefined) frame.strokeWidth = style.strokeWidth;
  if (style?.dashed !== undefined) frame.strokeStyle = style.dashed ? 'dashed' : 'solid';
  const named = title.trim()
    ? ({ ...frame, ...nameRead(frame, { text: title, runs }) } as FrameElement)
    : frame;
  return style?.color
    ? ({ ...named, ...nameChange(named, { strokeColor: style.color }) } as FrameElement)
    : named;
}
