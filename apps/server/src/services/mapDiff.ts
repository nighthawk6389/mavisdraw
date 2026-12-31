import type {
  Diagram,
  LinearElement,
  MavisDrawScene,
  PortalElement,
  RectangleElement,
} from '@mavisdraw/types';
import {
  connectorEnds,
  deserializeScene,
  diagramLink,
  findTarget,
  getBoundLabel,
  getBoundText,
  getElementLabel,
  hasName,
  heldLine,
  indexComponents,
  labelParts,
  lookLines,
  nameKey as key,
  nameSaid,
  parseLink,
  readLabel,
  readName,
  readWrittenLink,
  serializeScene,
  sameCell,
  shapeCalled,
  tableEdit,
  tableMarkdown,
  tableWords,
  trackName,
  writeTarget,
  writtenConnector,
  writtenDetails,
  writtenLabel,
  writtenLink,
  writtenOnConnection,
  type ComponentInfo,
  type TableMatch,
} from '@mavisdraw/llm';
import {
  SHAPE_NAMES,
  type LinkInfo,
  type LinksOut,
  type ProposalRequest,
  type ShapeName,
} from './proposalInput.js';
import { findRenames, type LevelSide } from './mapRenames.js';
import { tablesOn, type TableInfo } from './proposalTables.js';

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
    const { from, to } = connectorEnds(conn);
    if (!from || !to) continue;
    links.push({
      elementId: el.id,
      from: from.elementId,
      to: to.elementId,
      fromTrack: from.track,
      toTrack: to.track,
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

/** What an end of a connector is at: a component, or a table (at a row or column of it). */
interface End {
  elementId: string;
  label: string;
  component?: ComponentInfo;
  table?: TableInfo;
  /** The row or column: what it's called, and which it is. */
  track?: { name: string; axis: 'row' | 'column'; id: string };
}

interface Edge {
  from: End;
  to: End;
  label?: string;
  /** How it's drawn, as Markdown writes it. */
  arrow: string;
  elementId: string;
}

/** The connectors of one diagram between its components and tables, by what they join. */
function edgesOf(
  scene: MavisDrawScene,
  components: ComponentInfo[],
  tables: TableInfo[],
  diagramId: string,
): Edge[] {
  const here = new Map<string, End>(
    components
      .filter((c) => c.diagramId === diagramId)
      .map((c) => [c.elementId, { elementId: c.elementId, label: c.label, component: c }]),
  );
  for (const table of tables) {
    here.set(table.elementId, { elementId: table.elementId, label: table.label, table });
  }
  /** With the row it's at, if the Markdown can say which. */
  const endOf = (end: End, binding: LinearElement['startBinding']): End => {
    const track = end.table && binding?.track;
    const name = track && trackName(end.table!.table, track);
    return name ? { ...end, track: { name, axis: track.axis, id: track.id } } : end;
  };
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const edges: Edge[] = [];
  for (const link of linksOn(scene, diagramId)) {
    const from = here.get(link.from);
    const to = here.get(link.to);
    if (!from || !to) continue;
    const { fromTrack: a, toTrack: b } = link;
    // (Joined to itself: only a table is, from one row to another)
    if (from === to && !(from.table && a && b && a.id !== b.id)) continue;
    const conn = byId.get(link.elementId) as LinearElement;
    const ends = connectorEnds(conn);
    edges.push({
      from: endOf(from, ends.from),
      to: endOf(to, ends.to),
      label: getBoundText(conn, byId)?.trim() || undefined,
      arrow: writtenConnector(conn),
      elementId: link.elementId,
    });
  }
  return edges;
}

/** What a label says, in Markdown: its name, and each line under that. */
interface Said {
  name: string;
  under: string[];
}

/** What each shape and connector of a scene says. */
function saidIn(scene: MavisDrawScene): (elementId: string) => Said {
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  return (elementId) => {
    const el = byId.get(elementId);
    if (hasName(el)) return { name: writtenLabel(nameSaid(el)), under: [] };
    const label = el && getBoundLabel(el, byId);
    if (!label) return { name: '', under: [] };
    if (el.type === 'arrow' || el.type === 'line') {
      return { name: writtenOnConnection(label), under: [] };
    }
    return { name: writtenLabel(labelParts(label).name), under: writtenDetails(label) };
  };
}

/**
 * Words given other formats. Written without any, they're only named: that
 * says nothing about those they have on the map.
 */
const reformatted = (now: string, then: string): boolean => {
  const flat = (written: string) => written.replace(/\s+|<br>/g, ' ');
  return !!readLabel(then).runs && flat(now) !== flat(then);
};

/** What's under a name from now on, if that's something else: lines that stay keep their formats. */
function newLines(now: string[], then: string[]): string[] | null {
  const free = [...now];
  const words = (line: string) => readLabel(line).text;
  const lines = then.map((line) => {
    const at = free.findIndex((l) => words(l) === words(line));
    const [was] = at < 0 ? [] : free.splice(at, 1);
    return was !== undefined && !reformatted(was, line) ? was : line;
  });
  return lines.join('\n') === now.join('\n') ? null : lines;
}

/**
 * What a link written in the Markdown changes about an element's link:
 * nothing (`same`), a new one (null: none), or one to something that isn't
 * on the map yet (`missing`: as it's written, and what it is in the Markdown).
 */
type LinkChange = 'same' | { link: string | null } | Missing;
interface Missing {
  missing: string;
  to: { diagram: string; shape?: string };
}

function linkChanges(scene: MavisDrawScene, desired: MavisDrawScene, rootId: string) {
  const sides = [scene, desired].map(({ diagrams, elements }) => ({
    diagrams: new Map(diagrams.map((d) => [d.id, d])),
    elements: new Map(elements.map((el) => [el.id, el])),
  }));
  const [now, then] = sides;
  /** A link of the Markdown's, to the same diagram and shape on the map. */
  const onMap = (value: string): { link: string } | Missing => {
    const link = parseLink(value);
    // (To the web, or to a diagram of the map the Markdown doesn't have)
    if (link?.kind !== 'diagram' || !then.diagrams.has(link.id)) return { link: value };
    const missing: Missing = {
      missing: writtenLink(value, then.diagrams, then.elements) ?? '',
      to: { diagram: link.id, shape: link.shape },
    };
    const shape = then.elements.get(link.shape ?? '');
    const name = shape && getElementLabel(shape, then.elements);
    if (link.id === desired.rootDiagramId) {
      const there = name === undefined ? undefined : shapeCalled(scene, [rootId], name);
      return name === undefined || there ? { link: diagramLink(rootId, there?.id) } : missing;
    }
    const found = findTarget(scene, { title: then.diagrams.get(link.id)!.title, shape: name });
    return found?.shapeFound ? { link: found.link } : missing;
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
 * (which `read_architecture` lists, and reading it back makes text and boxes of).
 */
function asides(markdown: string): string[] {
  const lines = markdown.matchAll(/^\s*-\s+\[(?:text|image)\]\s+"([^"]+)"/gm);
  return Array.from(lines, (m) => readName(m[1]));
}

/**
 * Which of a diagram's tables each written one is: the one called the same,
 * or (its titles changed) the one it has most in common with.
 */
function pairTables(have: TableInfo[], want: TableInfo[]): Map<TableInfo, TableInfo> {
  const pairs = new Map<TableInfo, TableInfo>();
  const free = new Set(have);
  const wordsIn = (t: TableInfo) =>
    new Set(
      tableWords(t.table)
        .flat()
        .map((w) => key(w))
        .filter(Boolean),
    );
  /** How much of what either says both do, from 0 to 1. */
  const alike = (a: TableInfo, b: TableInfo) => {
    const [one, other] = [wordsIn(a), wordsIn(b)];
    const both = Array.from(one).filter((w) => other.has(w)).length;
    return both / Math.max(1, one.size + other.size - both);
  };
  const pair = (w: TableInfo, candidates: TableInfo[], least: number) => {
    let best: TableInfo | undefined;
    let most = least;
    for (const h of candidates) {
      const score = alike(h, w);
      if (score > most) [best, most] = [h, score];
    }
    if (!best) return;
    pairs.set(w, best);
    free.delete(best);
  };
  const called = (w: TableInfo) => Array.from(free).filter((h) => key(h.label) === key(w.label));
  for (const w of want) pair(w, called(w), -1);
  for (const w of want) if (!pairs.has(w)) pair(w, Array.from(free), 0.3);
  return pairs;
}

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
  const [saysNow, saysThen] = [saidIn(scene), saidIn(desired)];
  const have = indexComponents(scene);
  // Not components: free text, pictures, and shapes without a name (which
  // are written as "rectangle_1a2b3c"). They're left as they are
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const components = new Set(have.map((c) => c.elementId));
  const named = new Set(have.map((c) => key(c.label)));
  const besides = new Set(
    scene.elements
      .filter((el) => !el.isDeleted && !components.has(el.id))
      .filter((el) => el.type !== 'arrow' && el.type !== 'line' && el.type !== 'table')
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
    links: edges
      .filter((e) => e.from.component && e.to.component)
      .map((e) => ({ from: key(e.from.label), to: key(e.to.label) })),
    lookOf: (c) => `${c.type}:${stencilOf(from, c.elementId) ?? ''}`,
    insideOf: (c) =>
      new Set(all.filter((o) => o.diagramId === c.drillsInto?.diagramId).map((o) => key(o.label))),
  });
  const toldRenames = new Set(renamed ?? []);

  /** The levels it has (a section nothing opens into isn't one). */
  const allLevels = levelsFrom(desired, desired.rootDiagramId);
  const wantTablesOn = new Map(desired.diagrams.map((d) => [d.id, tablesOn(desired, d.id)]));
  const isShape = (diagramId: string, id: string) =>
    want.some((c) => c.elementId === id) ||
    !!wantTablesOn.get(diagramId)?.some((t) => t.elementId === id);

  /**
   * What's written inside a system that isn't on the map yet, to be added with
   * it; and where its links to the rest of the map go, as `goesTo` says.
   */
  const contentsOf = (
    w: ComponentInfo,
    goesTo: (what: string, change: LinkChange) => string | null,
  ): { contents?: string; links?: LinksOut } => {
    const section = insideOf(w);
    if (!section) return {};
    const inside = levelsFrom(desired, section);
    /** Titles in it: a link to a diagram of the same title elsewhere is written with another. */
    const taken = new Set(
      desired.diagrams.filter((d) => inside.has(d.id)).map((d) => key(d.title)),
    );
    const outside = new Map<string, Diagram>();
    const links: LinksOut = {};
    const elements = [...desired.elements, ...scene.elements];
    const all = new Map(elements.map((el) => [el.id, el]));
    const nameOf = (id?: string) => want.find((c) => c.elementId === id)?.label ?? 'it';
    const within = desired.elements
      .filter((el) => inside.has(el.diagramId))
      .map((el) => {
        const link = parseLink(el.link);
        if (link?.kind !== 'diagram' || inside.has(link.id)) return el;
        const conn = el.type === 'arrow' ? (el as LinearElement) : null;
        const name = conn
          ? `"${nameOf(conn.startBinding?.elementId)}" → "${nameOf(conn.endBinding?.elementId)}"`
          : `"${wantTablesOn.get(el.diagramId)?.find((t) => t.elementId === el.id)?.label ?? nameOf(el.id)}"`;
        const goes = goesTo(`${name} inside "${w.label}"`, linkChange(el.id, null));
        const to = [...desired.diagrams, ...scene.diagrams].find((d) => d.id === link.id);
        if (goes === null || !to) return { ...el, link: undefined };
        if (!outside.has(to.id)) {
          let title = to.title;
          for (let n = 2; taken.has(key(title)); n++) title = `${to.title} (${n})`;
          taken.add(key(title));
          outside.set(to.id, { ...to, title });
        }
        links[writtenLink(el.link, outside, all)!] = goes;
        return el;
      });
    const diagrams = desired.diagrams.filter((d) => inside.has(d.id));
    const contents = serializeScene(
      { diagrams, elements: within, rootDiagramId: section, looks: desired.looks },
      undefined,
      { diagrams: [...diagrams, ...outside.values()], elements },
    );
    return { contents, ...(outside.size > 0 ? { links } : {}) };
  };
  /** The diagram a system's inside is written on, if anything's on it. */
  const insideOf = (w: ComponentInfo): string | undefined => {
    const section = w.drillsInto?.diagramId;
    const written =
      want.some((c) => c.diagramId === section) || !!wantTablesOn.get(section ?? '')?.length;
    return written ? section : undefined;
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
    const [haveTables, wantTables] = [tablesOn(scene, haveId), wantTablesOn.get(wantId) ?? []];
    const tableWas = pairTables(haveTables, wantTables);
    const haveEdges = edgesOf(scene, have, haveTables, haveId);
    const wantEdges = edgesOf(desired, want, wantTables, wantId);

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
      relabel: [],
      tables: [],
      connect: [],
      disconnect: [],
      relink: [],
    };
    /** A box with a list under its name, which a system has no room for: it isn't made one. */
    const staysBox = (h: ComponentInfo) =>
      h.type !== 'portal' && saysNow(h.elementId).under.length > 0;
    /** The diagrams that come with this level's new systems, by what they'll be called. */
    const comeWith = new Map<string, string>();
    for (const w of wantHere) {
      const h = was(w);
      if (w.type !== 'portal' || h?.drillsInto || (h && staysBox(h))) continue;
      const section = insideOf(w);
      for (const id of section ? levelsFrom(desired, section) : []) {
        comeWith.set(id, desired.diagrams.find((d) => d.id === id)?.title ?? '');
      }
      if (section) comeWith.set(section, w.label);
      else if (!h && w.drillsInto) comeWith.set(w.drillsInto.diagramId, w.label);
    }
    /** A link to what isn't on the map by that name: to what this level's proposal makes, or is given its name. */
    const toMade = ({ missing, to }: Missing): string | null => {
      const { shape } = readWrittenLink(missing) ?? {};
      const title = comeWith.get(to.diagram);
      if (title !== undefined) return writeTarget({ title, shape });
      if (to.diagram !== wantId || !isShape(wantId, to.shape ?? '')) return null;
      const c = wantHere.find((o) => o.elementId === to.shape);
      const h = c ? was(c) : tableWas.get(wantTables.find((t) => t.elementId === to.shape)!);
      return h
        ? diagramLink(haveId, h.elementId)
        : writeTarget({ title: scene.diagrams.find((d) => d.id === haveId)?.title ?? '', shape });
    };
    /** Where a link goes; one to what another level's proposal makes is said, or to nothing. */
    const goesTo = (what: string, change: LinkChange): string | null => {
      if (change === 'same') return null;
      if (!('missing' in change)) return change.link;
      const made = toMade(change);
      if (made) return made;
      const { diagram, shape } = change.to;
      const later = allLevels.has(diagram) && (!shape || isShape(diagram, shape));
      const where = `${what} on ${path.join(' › ')}: its link goes to ${change.missing}, which`;
      if (!later) {
        notes.push(`${where} this doesn't add to the map either, so that was left out.`);
        return null;
      }
      notes.push(
        `${where} another of these proposals adds: it's made if that one is applied first, and left out if not.`,
      );
      request.later = [...(request.later ?? []), change.missing];
      return change.missing;
    };
    /** Something new's link. */
    const newLink = (what: string, change: LinkChange): { link?: string } => {
      const link = goesTo(what, change);
      return link === null ? {} : { link };
    };

    for (const [h, w] of renames) {
      request.rename!.push({ component: h.elementId, to: saysThen(w.elementId).name });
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
      const says = saysThen(w.elementId);
      const now = h && (h.type === 'portal') === (w.type === 'portal') && saysNow(h.elementId);
      // (One with a new name comes with its formats)
      if (now && !renames.has(h) && reformatted(now.name, says.name)) {
        request.rename!.push({ component: h.elementId, to: says.name });
      }
      if (now && h.type !== 'portal') {
        const lines = newLines(now.under, says.under);
        if (lines)
          request.relabel!.push({ component: h.elementId, text: lines.join('\n') || null });
      }
      if (!h) {
        if (w.type === 'portal') {
          request.add!.push({
            name: says.name,
            kind: 'system',
            ...contentsOf(w, goesTo),
            ...link,
          });
        } else {
          const shape = (SHAPE_NAMES as readonly string[]).includes(w.type)
            ? (w.type as ShapeName)
            : 'rectangle';
          request.add!.push({
            name: says.name,
            shape,
            ...(pattern ? { pattern } : {}),
            ...(says.under.length > 0 ? { text: says.under.join('\n') } : {}),
            ...link,
          });
        }
        continue;
      }
      const shape = (SHAPE_NAMES as readonly string[]).includes(w.type)
        ? (w.type as ShapeName)
        : null;
      if (w.type === 'portal' && !h.drillsInto) {
        // A box that's a system now, or a system nobody had opened yet
        if (staysBox(h)) {
          notes.push(
            `"${h.label}" on ${path.join(' › ')} has a list under its name, which a system has no room for: make it a system in the editor.`,
          );
        } else if (h.type !== 'portal' || insideOf(w)) {
          request.restyle!.push({
            component: h.elementId,
            shape: 'system',
            ...contentsOf(w, goesTo),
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

    // Tables, with the components in their cells
    /** One component of its name on each side: which cell it's in can be compared. */
    const single = (all: ComponentInfo[], c: ComponentInfo) =>
      all.filter((o) => key(o.label) === key(c.label)).length === 1;
    const matches = new Map<TableInfo, TableMatch>();
    let fresh = 0;
    for (const w of wantTables) {
      const h = tableWas.get(w);
      const looks = desired.looks?.get(w.elementId);
      const match = h && tableEdit(h.table, w.table, () => `new-${++fresh}`, looks);
      if (match) matches.set(w, match);
      const lines: string[] = [];
      for (const c of wantHere) {
        const to = w.held.get(c.elementId);
        const from = was(c);
        if (!to || (from && !(single(wantHere, c) && single(haveHere, from)))) continue;
        const now = from && h?.held.get(from.elementId);
        const [row, column] = [match?.rows.get(to.row), match?.columns.get(to.column)];
        if (now && row && column && sameCell(now, { row, column })) continue;
        lines.push(`  ${heldLine(w.table, to, [from?.elementId ?? c.label])}`);
      }
      // (Gone from its cells, not only into another table's)
      const out = Array.from(h?.held.keys() ?? []).filter((id) => {
        const c = wantHere.find((o) => was(o)?.elementId === id);
        return !!c && single(wantHere, c) && !wantTables.some((t) => t.held.has(c.elementId));
      });
      const change = linkChange(w.elementId, h?.elementId ?? null);
      const link = newLink(`The table "${w.label}"`, change);
      if (h && (link.link || (change !== 'same' && 'link' in change))) {
        request.relink!.push({ component: h.elementId, link: link.link ?? null });
      }
      if (h && !match!.edit && lines.length + out.length === 0) continue;
      request.tables!.push({
        ...(h ? { table: h.elementId } : link),
        markdown: [
          tableMarkdown(w.table),
          ...(looks ? lookLines(w.table, looks) : []),
          ...lines,
        ].join('\n'),
        ...(out.length > 0 ? { out } : {}),
      });
    }
    const stay = new Set(tableWas.values());
    for (const h of haveTables) {
      if (!stay.has(h)) request.remove!.push({ component: h.elementId });
    }

    // Connectors, by what they join (and their label)
    /** What an end is at, as the map has it: a component's name, a table and its row. */
    const endKey = (end: End, side: 'have' | 'want'): string => {
      const { component, table, track } = end;
      if (component)
        return key((side === 'want' ? (was(component) ?? component) : component).label);
      const h = side === 'want' ? tableWas.get(table!) : table;
      const match = side === 'want' ? matches.get(table!) : undefined;
      const ids = match && (track?.axis === 'row' ? match.rows : match.columns);
      const row = track ? `›${track.axis}:${ids?.get(track.id) ?? track.id}` : '';
      return `#${h?.elementId ?? table!.elementId}${row}`;
    };
    const edgeKey = (e: Edge, side: 'have' | 'want') =>
      `${endKey(e.from, side)}\u0000${endKey(e.to, side)}`;
    const unmatched = new Map<string, Edge[]>();
    for (const e of haveEdges) {
      const k = edgeKey(e, 'have');
      unmatched.set(k, [...(unmatched.get(k) ?? []), e]);
    }
    const removed = new Set(request.remove!.map((r) => r.component));
    /** How `connect` says an end: a component by the name it has, a table by its id. */
    const endOf = ({ component, table, label }: End): string =>
      component ? (was(component) ?? component).label : (tableWas.get(table!)?.elementId ?? label);
    const taken = (e: Edge) => ({
      from: e.from.elementId,
      to: e.to.elementId,
      elementId: e.elementId,
    });
    // Those drawn and labelled as they were first; one that says something else is
    // the same connector still
    const wasEdge = new Map<Edge, Edge>();
    const sameWords = (a: Edge, b: Edge) => key(a.label ?? '') === key(b.label ?? '');
    for (const alike of [
      (a: Edge, b: Edge) => a.arrow === b.arrow && sameWords(a, b),
      sameWords,
      () => true,
    ]) {
      for (const e of wantEdges) {
        const between = wasEdge.has(e) ? [] : (unmatched.get(edgeKey(e, 'want')) ?? []);
        const at = between.findIndex((h) => alike(h, e));
        if (at >= 0) wasEdge.set(e, between.splice(at, 1)[0]);
      }
    }
    for (const e of wantEdges) {
      const h = wasEdge.get(e);
      const nameOf = (end: End) =>
        `"${(end.component && was(end.component)?.label) ?? end.label}"${end.track ? ` › "${end.track.name}"` : ''}`;
      const called = `${nameOf(e.from)} → ${nameOf(e.to)}`;
      if (h) {
        const [now, says] = [saysNow(h.elementId).name, saysThen(e.elementId).name];
        if (h.arrow !== e.arrow) {
          notes.push(
            `${called}: how a connector that's there is drawn (\`${h.arrow}\`) can't be changed by a proposal, so \`${e.arrow}\` was left out.`,
          );
        }
        if (key(h.label ?? '') !== key(e.label ?? '') || reformatted(now, says)) {
          request.relabel!.push({ ...taken(h), text: says || null });
        }
        const change = linkChange(e.elementId, h.elementId);
        const { link } = newLink(called, change);
        if (link || (change !== 'same' && 'link' in change)) {
          request.relink!.push({ ...taken(h), link: link ?? null });
        }
        continue;
      }
      request.connect!.push({
        from: endOf(e.from),
        to: endOf(e.to),
        ...(e.from.track ? { fromRow: e.from.track.name } : {}),
        ...(e.to.track ? { toRow: e.to.track.name } : {}),
        ...(e.label ? { label: saysThen(e.elementId).name } : {}),
        ...(e.arrow !== '-->' ? { arrow: e.arrow } : {}),
        ...newLink(called, linkChange(e.elementId, null)),
      });
    }
    for (const rest of unmatched.values()) {
      for (const e of rest) {
        // Going with a shape that's removed anyway
        if (removed.has(e.from.elementId) || removed.has(e.to.elementId)) continue;
        request.disconnect!.push(taken(e));
      }
    }

    const size =
      request.add!.length +
      request.remove!.length +
      request.restyle!.length +
      request.rename!.length +
      request.relabel!.length +
      request.tables!.length +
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
