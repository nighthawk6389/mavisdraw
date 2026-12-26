import type { LinearElement, MavisDrawScene, RectangleElement } from '@mavisdraw/types';
import {
  deserializeScene,
  getBoundText,
  labelDetails,
  indexComponents,
  parseLink,
  type ComponentInfo,
} from '@mavisdraw/llm';
import {
  SHAPE_NAMES,
  type LinkInfo,
  type ProposalRequest,
  type ShapeName,
} from './proposalInput.js';

/**
 * A map edited as Markdown (what read_architecture gave, changed), turned
 * into the proposals that would make the map say that: per diagram, what
 * to add (as the shape or pattern written), remove, restyle, connect and
 * disconnect. Renames can't be told from a removal and an addition here;
 * propose_update does those.
 */

const article = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

/** Names compared as the Markdown writes them: on one line, in single quotes. */
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/"/g, "'");

/** The connectors on a diagram between two of its components. */
export function linksOn(scene: MavisDrawScene, diagramId: string): LinkInfo[] {
  const links: LinkInfo[] = [];
  for (const el of scene.elements) {
    if (el.isDeleted || el.diagramId !== diagramId) continue;
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    const conn = el as LinearElement;
    if (!conn.startBinding || !conn.endBinding) continue;
    links.push({
      elementId: el.id,
      from: conn.startBinding.elementId,
      to: conn.endBinding.elementId,
    });
  }
  return links;
}

export interface LevelDiff {
  diagramId: string;
  /** Titles from the top-level map down to this diagram. */
  path: string[];
  request: ProposalRequest;
}

export interface MapDiff {
  levels: LevelDiff[];
  /** What the proposals can't do, for the agent to tell the person. */
  notes: string[];
}

function stencilOf(scene: MavisDrawScene, elementId: string): string | null {
  const el = scene.elements.find((e) => e.id === elementId);
  return el?.type === 'rectangle' ? ((el as RectangleElement).stencil ?? null) : null;
}

interface Edge {
  from: ComponentInfo;
  to: ComponentInfo;
  label?: string;
  elementId?: string;
}

/** The connectors between components of one diagram, by the components they join. */
function edgesOf(scene: MavisDrawScene, components: ComponentInfo[], diagramId: string): Edge[] {
  const here = new Map(
    components.filter((c) => c.diagramId === diagramId).map((c) => [c.elementId, c]),
  );
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const edges: Edge[] = [];
  for (const link of linksOn(scene, diagramId)) {
    const from = here.get(link.from);
    const to = here.get(link.to);
    if (!from || !to || from === to) continue;
    const label = getBoundText(byId.get(link.elementId)!, byId) ?? undefined;
    edges.push({ from, to, label: label?.trim() || undefined, elementId: link.elementId });
  }
  return edges;
}

/** The list under a component's name, comparable between a scene and one read from Markdown. */
function listOf(scene: MavisDrawScene, elementId: string): string {
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const el = byId.get(elementId);
  return key(labelDetails((el && getBoundText(el, byId)) ?? ''));
}

/** Where an element's link goes, comparable between a scene and one read from Markdown. */
function linkOf(scene: MavisDrawScene, elementId: string): string | null {
  const link = parseLink(scene.elements.find((el) => el.id === elementId)?.link);
  if (link?.kind !== 'diagram') return link?.url ?? null;
  const title = scene.diagrams.find((d) => d.id === link.id)?.title;
  return title === undefined ? null : `"${title}"`;
}

/**
 * What changes between the map (`scene`, from `rootId` down) and the same
 * map written as `markdown`. The Markdown's top level is `rootId`; its
 * nested sections are the diagrams its portals open into, matched by the
 * portal's name.
 */
export function diffMap(
  markdown: string,
  scene: MavisDrawScene,
  rootId: string,
  description: string,
): MapDiff {
  const desired = deserializeScene(markdown);
  const want = indexComponents(desired);
  const have = indexComponents(scene);
  const levels: LevelDiff[] = [];
  const notes: string[] = [];
  const seen = new Set<string>();

  const visit = (wantId: string, haveId: string) => {
    if (seen.has(haveId)) return;
    seen.add(haveId);
    const wantHere = want.filter((c) => c.diagramId === wantId);
    const haveHere = have.filter((c) => c.diagramId === haveId);
    const path = haveHere[0]?.path ?? [scene.diagrams.find((d) => d.id === haveId)?.title ?? ''];
    const haveByKey = new Map<string, ComponentInfo>();
    for (const c of haveHere) if (!haveByKey.has(key(c.label))) haveByKey.set(key(c.label), c);
    const wantKeys = new Set(wantHere.map((c) => key(c.label)));
    const inside: Array<[string, string]> = [];
    const request: ProposalRequest = {
      description,
      add: [],
      remove: [],
      restyle: [],
      connect: [],
      disconnect: [],
    };

    for (const w of wantHere) {
      const h = haveByKey.get(key(w.label));
      const pattern = stencilOf(desired, w.elementId);
      const link = linkOf(desired, w.elementId);
      if (link !== (h ? linkOf(scene, h.elementId) : null)) {
        notes.push(
          `"${w.label}" on ${path.join(' › ')}: a proposal can't ${link ? `set its link (${link})` : 'remove its link'}. Change it in the editor.`,
        );
      }
      const list = listOf(desired, w.elementId);
      if (list !== (h ? listOf(scene, h.elementId) : '')) {
        notes.push(
          `"${w.label}" on ${path.join(' › ')}: a proposal can't change the text under its name. Change it in the editor.`,
        );
      }
      if (!h) {
        if (w.type === 'portal') {
          request.add!.push({ name: w.label, kind: 'system' });
        } else {
          const shape = (SHAPE_NAMES as readonly string[]).includes(w.type)
            ? (w.type as ShapeName)
            : 'rectangle';
          request.add!.push({ name: w.label, shape, ...(pattern ? { pattern } : {}) });
        }
        continue;
      }
      if (h.type !== w.type) {
        notes.push(
          `"${h.label}" on ${path.join(' › ')} is ${article(h.type)}, written as ${article(w.type)}: a proposal can't change a shape's type. Change it in the editor, or remove it and add it again.`,
        );
      } else if (h.type === 'rectangle' && (stencilOf(scene, h.elementId) ?? null) !== pattern) {
        request.restyle!.push({ component: h.elementId, pattern });
      }
      // A system's insides: the section its portal opens into (after this level)
      if (w.type === 'portal' && w.drillsInto && h.drillsInto) {
        inside.push([w.drillsInto.diagramId, h.drillsInto.diagramId]);
      }
    }
    for (const w of wantHere) {
      if (w.type !== 'portal' || !w.drillsInto || haveByKey.has(key(w.label))) continue;
      if (want.some((c) => c.diagramId === w.drillsInto!.diagramId)) {
        notes.push(
          `"${w.label}" is new: its nested diagram is empty until the proposal adding it is applied. Then propose its contents (its "## ${w.drillsInto.title}" section) again.`,
        );
      }
    }
    for (const h of haveHere) {
      if (!wantKeys.has(key(h.label))) request.remove!.push({ component: h.elementId });
    }

    // Connectors, by the names they join (and their label)
    const edgeKey = (from: string, to: string) => `${key(from)}\u0000${key(to)}`;
    const haveEdges = edgesOf(scene, have, haveId);
    const wantEdges = edgesOf(desired, want, wantId);
    const unmatched = new Map<string, Edge[]>();
    for (const e of haveEdges) {
      const k = edgeKey(e.from.label, e.to.label);
      unmatched.set(k, [...(unmatched.get(k) ?? []), e]);
    }
    const removed = new Set(request.remove!.map((r) => r.component));
    for (const e of wantEdges) {
      const k = edgeKey(e.from.label, e.to.label);
      const same = unmatched.get(k) ?? [];
      const exact = same.findIndex((h) => key(h.label ?? '') === key(e.label ?? ''));
      if (exact >= 0) {
        same.splice(exact, 1);
        continue;
      }
      if (same.length > 0) {
        // The same connector, labelled differently: drawn again with its new label
        const old = same.shift()!;
        request.disconnect!.push({ from: old.from.elementId, to: old.to.elementId });
      }
      request.connect!.push({
        from: e.from.label,
        to: e.to.label,
        ...(e.label ? { label: e.label } : {}),
      });
    }
    for (const rest of unmatched.values()) {
      for (const e of rest) {
        // Going with a shape that's removed anyway
        if (removed.has(e.from.elementId) || removed.has(e.to.elementId)) continue;
        request.disconnect!.push({ from: e.from.elementId, to: e.to.elementId });
      }
    }

    const size =
      request.add!.length +
      request.remove!.length +
      request.restyle!.length +
      request.connect!.length +
      request.disconnect!.length;
    if (size > 0) levels.push({ diagramId: haveId, path, request });
    for (const [w, h] of inside) visit(w, h);
  };

  visit(desired.rootDiagramId, rootId);
  return { levels, notes };
}
