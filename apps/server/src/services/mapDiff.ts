import type {
  LinearElement,
  MavisDrawScene,
  PortalElement,
  RectangleElement,
} from '@mavisdraw/types';
import {
  deserializeScene,
  diagramLink,
  getBoundText,
  labelDetails,
  getElementLabel,
  indexComponents,
  isTable,
  parseLink,
  readWrittenLink,
  serializeScene,
  tableName,
  tableWords,
  writtenLink,
  type ComponentInfo,
} from '@mavisdraw/llm';
import {
  SHAPE_NAMES,
  type LinkInfo,
  type ProposalRequest,
  type ShapeName,
} from './proposalInput.js';
import { findTarget, nameKey as key, shapeCalled } from './proposalLinks.js';
import { findRenames, type LevelSide } from './mapRenames.js';

/**
 * A map edited as Markdown (what read_architecture gave, changed), turned
 * into the proposals that would make the map say that: per diagram, what
 * to add (as the shape or pattern written, a system with what's inside it),
 * remove, rename, draw differently, connect, disconnect and link.
 */

const article = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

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
  elementId: string;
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

/**
 * What a link written in the Markdown changes about an element's link:
 * nothing (`same`), a new one (null: none), or one to something that isn't
 * on the map yet (`missing`, as it's written).
 */
type LinkChange = 'same' | { link: string | null } | { missing: string };

function linkChanges(scene: MavisDrawScene, desired: MavisDrawScene, rootId: string) {
  const sides = [scene, desired].map(({ diagrams, elements }) => ({
    diagrams: new Map(diagrams.map((d) => [d.id, d])),
    elements: new Map(elements.map((el) => [el.id, el])),
  }));
  const [now, then] = sides;
  /** A link of the Markdown's, to the same diagram and shape on the map. */
  const onMap = (value: string): { link: string } | { missing: string } => {
    const link = parseLink(value);
    // (To the web, or to a diagram of the map the Markdown doesn't have)
    if (link?.kind !== 'diagram' || !then.diagrams.has(link.id)) return { link: value };
    const written = writtenLink(value, then.diagrams, then.elements) ?? '';
    const shape = then.elements.get(link.shape ?? '');
    const name = shape && getElementLabel(shape, then.elements);
    if (link.id === desired.rootDiagramId) {
      const there = name === undefined ? undefined : shapeCalled(scene, [rootId], name);
      return name === undefined || there
        ? { link: diagramLink(rootId, there?.id) }
        : { missing: written };
    }
    const found = findTarget(scene, { title: then.diagrams.get(link.id)!.title, shape: name });
    return found?.shapeFound ? { link: found.link } : { missing: written };
  };
  /** Whether the Markdown still has what a link of the map's goes to, by its name. */
  const stillWritten = (value: string): boolean => {
    const link = parseLink(value);
    if (link?.kind !== 'diagram') return true;
    const title = now.diagrams.get(link.id)?.title ?? '';
    const levels = desired.diagrams.filter((d) =>
      link.id === rootId ? d.id === desired.rootDiagramId : key(d.title) === key(title),
    );
    if (levels.length === 0) return false;
    const shape = now.elements.get(link.shape ?? '');
    if (!shape || shape.isDeleted) return true;
    return !!shapeCalled(
      desired,
      levels.map((d) => d.id),
      getElementLabel(shape, now.elements),
    );
  };

  return (wantId: string, haveId: string | null): LinkChange => {
    const want = then.elements.get(wantId)?.link;
    const have = haveId === null ? undefined : now.elements.get(haveId)?.link;
    const haveWritten = writtenLink(have, now.diagrams, now.elements);
    if (!want) return haveWritten === null ? 'same' : { link: null };
    if (writtenLink(want, then.diagrams, then.elements) === haveWritten) return 'same';
    const goes = onMap(want);
    if (!have || haveWritten === null) return goes;
    if ('link' in goes && goes.link === have) return 'same';
    const [a, b] = [parseLink(have), 'link' in goes ? parseLink(goes.link) : null];
    if (a?.kind === 'diagram') {
      // To the same shape, which the Markdown calls something else, or can't
      // tell from another of its name: it says the diagram, or nothing here
      const diagramOnly = b?.kind === 'diagram' && b.id === a.id && !b.shape;
      if (diagramOnly && a.shape && !readWrittenLink(haveWritten)?.shape) {
        return 'same';
      }
      if ((diagramOnly || !b) && !stillWritten(have)) return 'same';
    }
    return goes;
  };
}

/** Everything from a diagram down: itself, and what its systems open into. */
function levelsFrom(scene: MavisDrawScene, diagramId: string): Set<string> {
  const found = new Set([diagramId]);
  for (const id of found) {
    for (const el of scene.elements) {
      if (el.type !== 'portal' || el.isDeleted || el.diagramId !== id) continue;
      const target = (el as PortalElement).targetDiagramId;
      if (scene.diagrams.some((d) => d.id === target)) found.add(target);
    }
  }
  return found;
}

/**
 * What a map's Markdown says that isn't a component: free text and pictures
 * (which `read_architecture` lists, and reading it back makes boxes of).
 */
function asides(markdown: string): string[] {
  return Array.from(markdown.matchAll(/^\s*-\s+\[(?:text|image)\]\s+"([^"]+)"/gm), (m) => m[1]);
}

/** A level's tables: what they're called, and all they say. */
const tablesOn = (scene: MavisDrawScene, diagramId: string) =>
  scene.elements
    .filter((el) => el.diagramId === diagramId && !el.isDeleted)
    .filter(isTable)
    .map((el) => ({
      name: tableName(el),
      words: JSON.stringify(tableWords(el).map((row) => row.map((words) => words.trim()))),
    }));

/**
 * What changes between the map (`scene`, from `rootId` down) and the same
 * map written as `markdown`. The Markdown's top level is `rootId`; its
 * nested sections are the diagrams its portals open into, matched by the
 * portal's name.
 *
 * `renamed`: which components have a new name, when it's known. Without it
 * they're worked out (see findRenames) and said in the notes.
 */
export function diffMap(
  markdown: string,
  scene: MavisDrawScene,
  rootId: string,
  description: string,
  renamed?: Array<{ component: string; to: string }>,
): MapDiff {
  // (Written as part of a map, it can link to the rest of it)
  const desired = deserializeScene(markdown, (to) => findTarget(scene, to)?.link ?? null);
  const linkChange = linkChanges(scene, desired, rootId);
  const have = indexComponents(scene);
  // Not components: free text, pictures, and shapes without a name (which
  // are written as "rectangle_1a2b3c"). They're left as they are
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const components = new Set(have.map((c) => c.elementId));
  const named = new Set(have.map((c) => key(c.label)));
  const besides = new Set(
    scene.elements
      .filter((el) => !el.isDeleted && !components.has(el.id))
      .filter((el) => el.type !== 'arrow' && el.type !== 'line')
      .map((el) => key(getElementLabel(el, byId))),
  );
  const said = asides(markdown);
  const aside = new Set([...besides, ...said.map(key)].filter((k) => !named.has(k)));
  const want = indexComponents(desired).filter((c) => !aside.has(key(c.label)));
  const levels: LevelDiff[] = [];
  const notes: string[] = [];
  const seen = new Set<string>();
  for (const text of new Set(said)) {
    if (!besides.has(key(text)) && !named.has(key(text))) {
      notes.push(`"${text}": a proposal can't add free text. Write it in the editor.`);
    }
  }

  /** One level's components as they're written: shapes, then systems. */
  const sideOf = (
    from: MavisDrawScene,
    all: ComponentInfo[],
    here: ComponentInfo[],
    edges: Edge[],
  ): LevelSide => ({
    components: [
      ...here.filter((c) => c.type !== 'portal'),
      ...here.filter((c) => c.type === 'portal'),
    ],
    links: edges.map((e) => ({ from: key(e.from.label), to: key(e.to.label) })),
    lookOf: (c) => `${c.type}:${stencilOf(from, c.elementId) ?? ''}`,
    insideOf: (c) =>
      new Set(all.filter((o) => o.diagramId === c.drillsInto?.diagramId).map((o) => key(o.label))),
  });
  const toldRenames = new Set(renamed ?? []);

  /** What's written inside a system that isn't on the map yet, to be added with it. */
  const contentsOf = (w: ComponentInfo): string | undefined => {
    const section = w.drillsInto?.diagramId;
    if (!section || !want.some((c) => c.diagramId === section)) return undefined;
    const inside = levelsFrom(desired, section);
    for (const el of desired.elements) {
      const link = inside.has(el.diagramId) ? parseLink(el.link) : null;
      if (link?.kind !== 'diagram' || inside.has(link.id)) continue;
      const conn = el.type === 'arrow' ? (el as LinearElement) : null;
      const nameOf = (id?: string) => want.find((c) => c.elementId === id)?.label ?? 'it';
      const name = conn
        ? `${nameOf(conn.startBinding?.elementId)} → ${nameOf(conn.endBinding?.elementId)}`
        : nameOf(el.id);
      notes.push(
        `"${name}" inside "${w.label}": a proposal can't link it to a diagram outside "${w.label}". Set the link in the editor.`,
      );
    }
    return serializeScene({
      diagrams: desired.diagrams.filter((d) => inside.has(d.id)),
      elements: desired.elements.filter((el) => inside.has(el.diagramId)),
      rootDiagramId: section,
    });
  };

  const visit = (wantId: string, haveId: string) => {
    if (seen.has(haveId)) return;
    seen.add(haveId);
    const wantHere = want.filter((c) => c.diagramId === wantId);
    const haveHere = have.filter((c) => c.diagramId === haveId);
    const path = haveHere[0]?.path ?? [scene.diagrams.find((d) => d.id === haveId)?.title ?? ''];
    const haveByKey = new Map<string, ComponentInfo>();
    for (const c of haveHere) if (!haveByKey.has(key(c.label))) haveByKey.set(key(c.label), c);
    const wantKeys = new Set(wantHere.map((c) => key(c.label)));
    // Tables are for people to fill in: left as they are, whatever's written
    const asIs = new Set(tablesOn(scene, haveId).map((t) => t.words));
    for (const { name, words } of tablesOn(desired, wantId)) {
      if (asIs.has(words)) continue;
      notes.push(
        `${name ? `The table "${name}"` : 'A table'} on ${path.join(' › ')}: a proposal can't add or change a table. Do that in the editor.`,
      );
    }
    const haveEdges = edgesOf(scene, have, haveId);
    const wantEdges = edgesOf(desired, want, wantId);

    // The same component under a new name: as told, or as it looks
    const told = new Map<ComponentInfo, ComponentInfo>();
    for (const r of toldRenames) {
      const h = haveHere.find(
        (c) => c.elementId === r.component || key(c.label) === key(r.component),
      );
      const w = wantHere.find((c) => key(c.label) === key(r.to));
      if (!h || !w || wantKeys.has(key(h.label)) || haveByKey.has(key(w.label))) continue;
      told.set(h, w);
      toldRenames.delete(r);
    }
    const elsewhere = (all: ComponentInfo[], here: string, c: ComponentInfo) =>
      all.some((o) => o.diagramId !== here && key(o.label) === key(c.label));
    const renames = renamed
      ? told
      : findRenames(
          sideOf(scene, have, haveHere, haveEdges),
          sideOf(desired, want, wantHere, wantEdges),
          key,
          told,
          // A new name some other component has, or an old one still in use
          (c) => elsewhere(have, haveId, c) && elsewhere(want, wantId, c),
        );
    const renamedFrom = new Map(Array.from(renames, ([h, w]) => [w, h]));
    const was = (w: ComponentInfo) => haveByKey.get(key(w.label)) ?? renamedFrom.get(w);

    const inside: Array<[string, string]> = [];
    const request: ProposalRequest = {
      description,
      add: [],
      remove: [],
      restyle: [],
      rename: [],
      connect: [],
      disconnect: [],
      relink: [],
    };
    /** Something new's link; one that can't be made yet is said. */
    const newLink = (what: string, change: LinkChange): { link?: string } => {
      if (change === 'same') return {};
      if ('missing' in change) {
        notes.push(
          `${what} on ${path.join(' › ')}: its link goes to ${change.missing}, which isn't on the map until this is applied. Propose the link after that.`,
        );
        return {};
      }
      return change.link === null ? {} : { link: change.link };
    };

    for (const [h, w] of renames) {
      request.rename!.push({ component: h.elementId, to: w.label });
      if (!told.has(h)) {
        notes.push(
          `On ${path.join(' › ')}, "${h.label}" is proposed as renamed to "${w.label}". If "${w.label}" is another component in its place, have that proposal dismissed and call propose_map again with \`renamed: []\`.`,
        );
      }
    }

    for (const w of wantHere) {
      const h = was(w);
      const pattern = stencilOf(desired, w.elementId);
      const change = linkChange(w.elementId, h?.elementId ?? null);
      const link = newLink(`"${w.label}"`, change);
      if (h && (link.link || (change !== 'same' && 'link' in change))) {
        request.relink!.push({ component: h.elementId, link: link.link ?? null });
      }
      const list = listOf(desired, w.elementId);
      if (w.type !== 'portal' && list !== (h ? listOf(scene, h.elementId) : '')) {
        notes.push(
          `"${w.label}" on ${path.join(' › ')}: a proposal can't change the text under its name. Change it in the editor.`,
        );
      }
      if (!h) {
        if (w.type === 'portal') {
          const contents = contentsOf(w);
          request.add!.push({
            name: w.label,
            kind: 'system',
            ...(contents ? { contents } : {}),
            ...link,
          });
        } else {
          const shape = (SHAPE_NAMES as readonly string[]).includes(w.type)
            ? (w.type as ShapeName)
            : 'rectangle';
          request.add!.push({ name: w.label, shape, ...(pattern ? { pattern } : {}), ...link });
        }
        continue;
      }
      const shape = (SHAPE_NAMES as readonly string[]).includes(w.type)
        ? (w.type as ShapeName)
        : null;
      if (w.type === 'portal' && !h.drillsInto) {
        // A box that's a system now, or a system nobody had opened yet
        const contents = contentsOf(w);
        if (h.type !== 'portal' && listOf(scene, h.elementId)) {
          notes.push(
            `"${h.label}" on ${path.join(' › ')} has a list under its name, which a system has no room for: make it a system in the editor.`,
          );
        } else if (h.type !== 'portal' || contents) {
          request.restyle!.push({
            component: h.elementId,
            shape: 'system',
            ...(contents ? { contents } : {}),
          });
        }
      } else if (h.type === 'portal' && w.type !== 'portal') {
        notes.push(
          `"${h.label}" on ${path.join(' › ')} is a system, written as ${article(w.type)}: nothing would open its nested diagram, so that isn't proposed. Remove it and add it under another name, or change it in the editor.`,
        );
      } else if (shape && (h.type !== w.type || stencilOf(scene, h.elementId) !== pattern)) {
        request.restyle!.push({ component: h.elementId, shape, pattern });
      }
      // A system's insides: the section its portal opens into (after this level)
      if (w.type === 'portal' && w.drillsInto && h.drillsInto) {
        inside.push([w.drillsInto.diagramId, h.drillsInto.diagramId]);
      }
    }
    for (const h of haveHere) {
      if (!wantKeys.has(key(h.label)) && !renames.has(h))
        request.remove!.push({ component: h.elementId });
    }

    // Connectors, by the names they join (and their label)
    const edgeKey = (from: string, to: string) => `${key(from)}\u0000${key(to)}`;
    const unmatched = new Map<string, Edge[]>();
    for (const e of haveEdges) {
      const k = edgeKey(e.from.label, e.to.label);
      unmatched.set(k, [...(unmatched.get(k) ?? []), e]);
    }
    const removed = new Set(request.remove!.map((r) => r.component));
    for (const e of wantEdges) {
      const from = was(e.from) ?? e.from;
      const to = was(e.to) ?? e.to;
      const k = edgeKey(from.label, to.label);
      const same = unmatched.get(k) ?? [];
      const exact = same.findIndex((h) => key(h.label ?? '') === key(e.label ?? ''));
      const called = `"${from.label}" → "${to.label}"`;
      if (exact >= 0) {
        const [h] = same.splice(exact, 1);
        const change = linkChange(e.elementId, h.elementId);
        const { link } = newLink(called, change);
        if (link || (change !== 'same' && 'link' in change)) {
          request.relink!.push({
            from: h.from.elementId,
            to: h.to.elementId,
            elementId: h.elementId,
            link: link ?? null,
          });
        }
        continue;
      }
      if (same.length > 0) {
        // The same connector, labelled differently: drawn again with its new label
        const old = same.shift()!;
        request.disconnect!.push({ from: old.from.elementId, to: old.to.elementId });
      }
      request.connect!.push({
        from: from.label,
        to: to.label,
        ...(e.label ? { label: e.label } : {}),
        ...newLink(called, linkChange(e.elementId, null)),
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
      request.rename!.length +
      request.connect!.length +
      request.disconnect!.length +
      request.relink!.length;
    if (size > 0) levels.push({ diagramId: haveId, path, request });
    for (const [w, h] of inside) visit(w, h);
  };

  visit(desired.rootDiagramId, rootId);
  for (const r of toldRenames) {
    notes.push(
      `"${r.component}" → "${r.to}" in \`renamed\`: no diagram has "${r.component}" now and "${r.to}" in its place in the Markdown, so it was left out.`,
    );
  }
  return { levels, notes };
}
