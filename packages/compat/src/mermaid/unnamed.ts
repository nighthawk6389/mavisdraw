import type { MermaidEdge, MermaidGraph, MermaidSubgraph } from './parse';

const goesAcross = (direction: string) => direction === 'LR' || direction === 'RL';

/**
 * A group with no name (`subgraph left[" "]`) is only there to put things
 * beside each other: what's in it belongs right where the group is, not on a
 * level of its own that nobody could tell from its card. Opens those up. One
 * that something's joined to has to be there, and is called what the text
 * calls it.
 */
export function openUnnamedGroups(graph: MermaidGraph): void {
  const { nodes, subgraphs } = graph;
  const drawnTo = new Set(
    graph.edges.filter((e) => !e.layoutOnly).flatMap(({ from, to }) => [from, to]),
  );
  const opened = new Map<string, MermaidSubgraph>();
  for (const group of subgraphs.values()) {
    if (group.title.trim() || group.isFrame) continue;
    if (!drawnTo.has(group.id)) opened.set(group.id, group);
    else group.title = /^subgraph(_\d+)?$/.test(group.id) ? 'Group' : group.id;
  }
  if (opened.size === 0) return;

  const groupOf = (id: string) => nodes.get(id)?.subgraph ?? subgraphs.get(id)?.parent ?? null;
  const contents = new Map<string, string[]>(Array.from(opened.keys(), (id) => [id, []]));
  for (const id of [...nodes.keys(), ...subgraphs.keys()])
    contents.get(groupOf(id) ?? '')?.push(id);
  /** What stands for something once those are opened: itself, or all that's in it. */
  const standsFor = (id: string): string[] => contents.get(id)?.flatMap(standsFor) ?? [id];
  /** The nearest group around that stays. */
  const outside = (id: string | null): string | null =>
    id !== null && opened.has(id) ? outside(opened.get(id)!.parent) : id;
  const flowIn = (id: string | null) => (id && subgraphs.get(id)?.direction) || graph.direction;

  graph.edges = graph.edges.flatMap((edge): MermaidEdge[] => {
    if (!edge.layoutOnly) return [edge];
    const group = groupOf(edge.from);
    // In a group that goes the other way it said "under this": here that's
    // beside it in the same row, which is where it is with nothing between them
    const isTurned =
      group !== null &&
      opened.has(group) &&
      group === groupOf(edge.to) &&
      goesAcross(flowIn(group)) !== goesAcross(flowIn(outside(group)));
    if (isTurned) return [];
    if (!opened.has(edge.from) && !opened.has(edge.to)) return [edge];
    const [before, after] = [standsFor(edge.from), standsFor(edge.to)];
    if (before.length === 0 || after.length === 0) return [];
    return [
      ...before.map((from) => ({ ...edge, from, to: after[0] })),
      ...after.slice(1).map((to) => ({ ...edge, from: before[0], to })),
    ];
  });
  for (const node of nodes.values()) node.subgraph = outside(node.subgraph);
  for (const group of subgraphs.values()) group.parent = outside(group.parent);
  for (const id of opened.keys()) subgraphs.delete(id);
}
