import {
  ARROWS_HELP,
  deserializeScene,
  isStencilId,
  isTable,
  labelName,
  nameKey as key,
  readConnector,
  readLabel,
  STENCIL_KIND,
  tableName,
  trackNamed,
  withBullets,
  writeTarget,
  writtenLabel,
  writtenName,
  writtenTitle,
  type ComponentInfo,
} from '@mavisdraw/llm';
import {
  catalogFor,
  entryLook,
  isDeadLetter,
  resourceLook,
  type ResourceLike,
} from '@mavisdraw/export/library';
import type { ProposalLinks } from './proposalLinks.js';
import { buildTable, trackProblem, type TableInfo, type TableRequest } from './proposalTables.js';
import type {
  ModelComponent,
  PortalElement,
  ProjectModel,
  ProposedChange,
  ProposedChangeAdd,
  ProposedChangeModify,
  ProposedConnection,
  ProposedContents,
  TableElement,
  TextElement,
  TrackBinding,
} from '@mavisdraw/types';

/**
 * What a coding agent asks for, in the terms it sees in read_architecture
 * (names, not ids), turned into the proposal format the editor applies
 * (the same one the in-app AI assistant produces).
 */
export type ComponentKind = 'component' | 'datastore' | 'queue' | 'system' | 'external';

/** A shape asked for by name, as MavisDraw's Markdown writes it (`[cylinder]`). */
export type ShapeName = 'rectangle' | 'ellipse' | 'diamond' | 'triangle' | 'cylinder' | 'queue';
export const SHAPE_NAMES: readonly ShapeName[] = [
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
];

/** A connector on the diagram, by the components it joins (for disconnect). */
export interface LinkInfo {
  elementId: string;
  from: string;
  to: string;
  /** The table rows or columns its ends are at, if they are at any. */
  fromTrack?: TrackBinding;
  toTrack?: TrackBinding;
}

/** A connector there is, as a request says it: between these, at these rows if they're tables. */
interface LinkRef {
  from?: string;
  to?: string;
  fromRow?: string;
  toRow?: string;
  elementId?: string;
}

export interface ProposalRequest {
  description: string;
  /** `codePath`: the repository folder a new system stands for (PR checks know it). */
  add?: Array<{
    /** In Markdown, as every name: `Orders **API**`. */
    name: string;
    /** What's under its name, as lines of Markdown. */
    text?: string;
    kind?: ComponentKind;
    codePath?: string;
    /**
     * PR checks: the resource found in the code, so it's drawn as a map from
     * code draws it (a topic on RabbitMQ as a topic). Not offered to agents.
     */
    resource?: ResourceLike;
    /** Drawn as this shape (MavisDraw Markdown's `[cylinder]`), whatever its kind. */
    shape?: ShapeName;
    /** Drawn as this pattern (a topic, a gateway, a cache…): a rectangle that says what it is. */
    pattern?: string;
    /** What's inside a new system, in MavisDraw's Markdown: it's applied with it. */
    contents?: string;
    links?: LinksOut;
    /** What it opens (see LinkResolver). */
    link?: string;
  }>;
  /** Tables to add, or to change into what's written. */
  tables?: TableRequest[];
  /**
   * `fromRow`, `toRow`: the row (or column) of a table that end is at.
   * `arrow`: how it's drawn, as Markdown writes it.
   */
  connect?: Array<{
    from: string;
    to: string;
    fromRow?: string;
    toRow?: string;
    label?: string;
    arrow?: string;
    link?: string;
  }>;
  /**
   * What existing components, or the connections between them, open from now
   * on (null: nothing). `elementId`: that connector, of several between them.
   */
  relink?: Array<LinkRef & { component?: string; link: string | null }>;
  /** Connectors to take off this diagram, by the components they join (`elementId`: that one). */
  disconnect?: Array<LinkRef & { from: string; to: string }>;
  /**
   * Draw an existing component as a pattern (null: as a plain shape again),
   * as another shape, or make it a system that opens, with what's inside.
   */
  restyle?: Array<{
    component: string;
    pattern?: string | null;
    shape?: ShapeName | 'system';
    contents?: string;
    links?: LinksOut;
  }>;
  rename?: Array<{ component: string; to: string }>;
  /** What's under a component's name, or what a connection says, from now on (null: nothing). */
  relabel?: Array<LinkRef & { component?: string; text: string | null }>;
  /** `everywhere`: every shape of it, on any diagram (it's gone from the code; checks only). */
  remove?: Array<{ component: string; everywhere?: boolean }>;
  /**
   * Links here, as they're written, to what another proposal of the same map
   * makes: kept that way, for when that's applied. Not offered to agents.
   */
  later?: string[];
}

/**
 * Where links out of a system's contents go, by how those write them, when
 * it's known better than by name (propose_map). Not offered to agents.
 */
export type LinksOut = Record<string, string>;

export interface BuiltProposal {
  description: string;
  changes: ProposedChange[];
  connections: ProposedConnection[];
}

/** How each kind is drawn: datastores as cylinders, queues on their side, systems as drillable portals. */
const ELEMENT_TYPE: Record<ComponentKind, string> = {
  component: 'rectangle',
  datastore: 'cylinder',
  queue: 'queue',
  system: 'portal',
  external: 'rectangle',
};

/**
 * The shape and icon for something new, by what it's called: "Postgres" is
 * a database, "Stripe" takes payments (the shape library's catalog), else
 * by its kind.
 */
function lookOf(
  name: string,
  kind: ComponentKind,
  resource?: ResourceLike,
): { elementType: string; stencil?: string; icon?: string } {
  if (kind === 'system') return { elementType: 'portal' };
  if (resource) {
    const look = resourceLook(resource);
    return { elementType: look.type, stencil: look.stencil, icon: look.icon };
  }
  // Where messages that couldn't be handled go
  if (kind === 'queue' && isDeadLetter(name))
    return { elementType: 'rectangle', stencil: 'dead-letter' };
  const entry = catalogFor(name);
  if (entry) {
    const look = entryLook(entry);
    return { elementType: look.shape, stencil: look.stencil, icon: look.icon };
  }
  // Someone else's system (a vendor, another team's service): drawn as one
  if (kind === 'external')
    return { elementType: ELEMENT_TYPE.external, stencil: 'external-system' };
  if (kind === 'datastore') return { elementType: ELEMENT_TYPE.datastore, icon: 'database' };
  if (kind === 'queue') return { elementType: ELEMENT_TYPE.queue, icon: 'list-ordered' };
  return { elementType: ELEMENT_TYPE.component };
}

/**
 * The shape asked for: a pattern is a rectangle that says what it is; a
 * shape is that shape, with the icon of what its name says (Postgres's)
 * when the catalog draws it that way too.
 */
function explicitLook(
  name: string,
  shape: ShapeName | undefined,
  pattern: string | undefined,
): { elementType: string; stencil?: string; icon?: string } {
  if (pattern) return { elementType: 'rectangle', stencil: pattern };
  const elementType = shape ?? 'rectangle';
  const entry = catalogFor(name);
  const look = entry ? entryLook(entry) : null;
  if (look && look.shape === elementType && !look.stencil && look.icon) {
    return { elementType, icon: look.icon };
  }
  return { elementType };
}

export const PROPOSAL_LIMITS = {
  add: 30,
  connect: 60,
  disconnect: 60,
  restyle: 30,
  rename: 30,
  relabel: 60,
  remove: 30,
  relink: 60,
  tables: 20,
  link: 2048,
  name: 100,
  /** A name with its formats, in Markdown. */
  written: 400,
  /** What's under a name. */
  text: 2_000,
  description: 1000,
} as const;

/** A name as a proposal says it: the words alone, and in Markdown when it's more than those. */
function named(written: string): { label: string; written?: string } {
  const read = readLabel(written);
  const label = read.text.replace(/\s+/g, ' ').trim() || written.trim();
  return read.runs || read.text.includes('\n') ? { label, written: writtenLabel(read) } : { label };
}

/** The most a new system's contents may hold: a map of its own is created with create_map. */
export const MAX_CONTENTS = { diagrams: 30, elements: 2_000 } as const;

/**
 * A new system's contents, checked, with what a reviewer is told of them; or
 * what's wrong. `out`: their links to anything that isn't in them, as written.
 */
function contentsOf(
  markdown: string | undefined,
): { contents: ProposedContents; out: string[] } | string | undefined {
  if (!markdown?.trim()) return undefined;
  const out = new Set<string>();
  const scene = deserializeScene(markdown, (to) => {
    out.add(writeTarget(to));
    return null;
  });
  const names = scene.elements.flatMap((el) => {
    if (el.type === 'portal') return [(el as PortalElement).label];
    if (isTable(el)) return [tableName(el) ?? 'Table'];
    // A shape by its words, which are bound to it (a connector's aren't a shape)
    const text = el.type === 'text' ? (el as TextElement) : null;
    const holder = text && scene.elements.find((e) => e.id === text.containerId);
    return holder && holder.type !== 'arrow' ? [labelName(text!.text)] : [];
  });
  if (names.length === 0) {
    return 'its contents have no shapes. Write them as MavisDraw Markdown: an "### Elements" list (- [rectangle] "Name") and a "### Connections" list (- "A" --> "B")';
  }
  if (
    scene.diagrams.length > MAX_CONTENTS.diagrams ||
    scene.elements.length > MAX_CONTENTS.elements
  ) {
    return `its contents are too big for one proposal (${scene.diagrams.length} diagrams, ${scene.elements.length} elements; at most ${MAX_CONTENTS.diagrams} and ${MAX_CONTENTS.elements}). Propose the outline first, then its levels`;
  }
  const contents = { markdown, shapes: names.slice(0, 12), total: names.length };
  return { contents, out: Array.from(out) };
}

const PATTERNS = `Patterns: ${Object.keys(STENCIL_KIND).join(', ')}.`;

/**
 * Build a proposal against the components of one diagram, or explain what's
 * wrong in terms the agent can act on (which names exist).
 *
 * With the project's `model`, names and component ids can also refer to
 * components drawn on other diagrams: adding one shows it here (another
 * appearance, not a duplicate), and connecting to one records the
 * relationship in the model, since there's no shape here to draw an arrow to.
 */
export function buildProposal(
  request: ProposalRequest,
  components: ComponentInfo[],
  model?: ProjectModel,
  links: LinkInfo[] = [],
  /** How links are read; without it, none can be proposed. */
  readLinks?: ProposalLinks,
  /** The diagram's tables: not components, but proposals change, connect and remove them too. */
  tables: TableInfo[] = [],
): { ok: true; proposal: BuiltProposal; notes?: string[] } | { ok: false; error: string } {
  const add = request.add ?? [];
  const connect = request.connect ?? [];
  const disconnect = request.disconnect ?? [];
  const restyle = request.restyle ?? [];
  const rename = request.rename ?? [];
  const relabel = request.relabel ?? [];
  const remove = request.remove ?? [];
  const relink = request.relink ?? [];
  const written = request.tables ?? [];
  if (
    add.length +
      connect.length +
      disconnect.length +
      restyle.length +
      rename.length +
      relabel.length +
      remove.length +
      relink.length +
      written.length ===
    0
  ) {
    return {
      ok: false,
      error:
        'Nothing to propose: give at least one of add, tables, connect, disconnect, restyle, rename, relabel, relink or remove.',
    };
  }

  const existing = new Map<string, ComponentInfo>();
  for (const c of components) {
    existing.set(c.elementId, c);
    if (!existing.has(key(c.label))) existing.set(key(c.label), c);
  }
  // Tables by their titles, when no component is called that
  for (const { elementId, label } of tables) {
    const at = { elementId, label, diagramId: '', path: [], type: 'table' } as const;
    const info: ComponentInfo = { ...at, path: [], outgoing: [], incoming: [] };
    existing.set(elementId, info);
    if (!existing.has(key(label))) existing.set(key(label), info);
  }
  const tableAt = (id: string) => tables.find((t) => t.elementId === id);
  const findHere = (ref: string) => existing.get(ref) ?? existing.get(key(ref));
  // A model component by id, or by a name only one component has
  const inModel = (ref: string): ModelComponent | undefined => {
    if (!model) return undefined;
    const byId = model.components.find((c) => c.id === ref.trim());
    if (byId) return byId;
    const named = model.components.filter((c) => key(c.name) === key(ref));
    return named.length === 1 ? named[0] : undefined;
  };
  // Its shape on this diagram, if it's drawn here
  const hereOf = (mc: ModelComponent) =>
    components.find((c) => mc.appearances.some((a) => a.elementId === c.elementId));
  const find = (ref: string) => {
    const here = findHere(ref);
    if (here) return here;
    const mc = inModel(ref);
    return mc ? hereOf(mc) : undefined;
  };
  /** A component drawn only on other diagrams (or recorded, not drawn). */
  const elsewhere = (ref: string) => {
    const mc = inModel(ref);
    return mc && !hereOf(mc) ? mc : undefined;
  };
  const componentIdOf = (c: ComponentInfo) =>
    model?.components.find((m) => m.appearances.some((a) => a.elementId === c.elementId))?.id;
  const available = () => {
    const names = components.map((c) => `"${c.label}"`);
    const its = tables.map((t) => `"${t.label}"`).slice(0, 20);
    const also = its.length > 0 ? ` Tables: ${its.join(', ')}.` : '';
    if (names.length === 0) return `This diagram has no named components yet.${also}`;
    const shown = names.slice(0, 40).join(', ');
    return `Components in this diagram: ${shown}${names.length > 40 ? ', …' : ''}.${also}`;
  };

  const errors: string[] = [];
  const notes: string[] = [];
  /** Its links, read once it's known all that it makes: they can go to that. */
  const toLink: Array<{ what: string; written: string; on: { link?: string | null } }> = [];
  const linkOf = (what: string, written: string | undefined, on: { link?: string | null }) => {
    if (written?.trim()) toLink.push({ what, written, on });
  };
  /** The formats of a system's name: it's the system that can have a link, not words in its name. */
  const titled = (written: string, label: string) => {
    if (readLabel(written).runs?.some((run) => run.link)) {
      notes.push(
        `"${label}" is a system, and words in a system's name can't be links: that was left out. The system itself can have one (\`link\`, or \`relink\`).`,
      );
    }
    return writtenTitle(written);
  };
  const toLinkOut: Array<{
    name: string;
    contents: ProposedContents;
    out: string[];
    to?: LinksOut;
  }> = [];
  const changes: ProposedChange[] = [];
  /** Normalized name → the name as given in "add". */
  const added = new Map<string, string>();

  for (const a of add) {
    const { label: name, written: formats } = named(a.name);
    if (!name) {
      errors.push('A component to add has an empty name.');
      continue;
    }
    if (find(name)) {
      errors.push(`"${name}" is already on this diagram; connect to it instead of adding it.`);
      continue;
    }
    if (a.pattern !== undefined && !isStencilId(a.pattern)) {
      errors.push(`"${name}": there's no pattern "${a.pattern}". ${PATTERNS}`);
      continue;
    }
    const read = contentsOf(a.contents);
    if (typeof read === 'string') {
      errors.push(`"${name}": ${read}.`);
      continue;
    }
    const contents = read?.contents;
    if (contents && a.kind !== 'system') {
      errors.push(`"${name}": only a system has contents. Add it with kind "system".`);
      continue;
    }
    const other = elsewhere(name);
    const label = other ? other.name : name;
    if (added.has(key(label))) continue;
    added.set(key(label), label);
    if (other) added.set(key(name), label);
    const look = other
      ? other.detailDiagramId || contents
        ? { elementType: 'portal' }
        : lookOf(
            label,
            other.kind === 'datastore'
              ? 'datastore'
              : other.kind === 'queue'
                ? 'queue'
                : 'component',
          )
      : (a.shape || a.pattern) && a.kind !== 'system'
        ? explicitLook(name, a.shape, a.pattern)
        : lookOf(name, a.kind ?? 'component', a.resource);
    const change: ProposedChangeAdd = { action: 'add', elementType: look.elementType, label };
    const isSystem = look.elementType === 'portal';
    const looks = formats && isSystem ? titled(formats, label) : formats;
    if (looks && key(label) === key(name)) change.written = looks;
    if (a.text?.trim() && !isSystem) change.under = withBullets(a.text).trimEnd();
    else if (a.text?.trim()) {
      notes.push(
        `"${label}" is a system, which has no room for text under its name: that was left out. Its description, or a note beside it, can say it.`,
      );
    }
    if (other) {
      // The same component, shown here too
      change.componentId = other.id;
      if (other.appearances[0]) change.drawnOn = other.appearances[0].path.join(' › ');
      if (other.detailDiagramId) change.detailDiagramId = other.detailDiagramId;
    }
    if (contents && other?.detailDiagramId) {
      notes.push(
        `"${label}" is on the map already (${change.drawnOn ?? 'elsewhere'}) with a nested diagram of its own, which it opens here too: what's written inside it wasn't proposed. Propose that on its own diagram.`,
      );
    } else if (contents) {
      change.contents = contents;
      toLinkOut.push({ name: label, contents, out: read!.out, to: a.links });
    }
    if (a.codePath || look.icon || look.stencil) {
      change.properties = {
        ...(a.codePath ? { codePath: a.codePath } : {}),
        ...(look.stencil ? { stencil: look.stencil } : {}),
        ...(look.icon ? { icon: look.icon } : {}),
      };
    }
    linkOf(`The link of "${name}"`, a.link, change);
    changes.push(change);
  }

  /** The new name of a component (or table) that's there → its id. */
  const renamed = new Map<string, string>();
  for (const r of rename) {
    const target = find(r.component);
    if (!target) {
      errors.push(`No component "${r.component}" to rename.`);
      continue;
    }
    if (tableAt(target.elementId)) {
      errors.push(
        `"${target.label}" is a table, called by its titles: change those in \`tables\`.`,
      );
      continue;
    }
    const to = named(r.to);
    // (Written again as it's called already, its formats are what changes)
    const same = target.label.replace(/\s+/g, ' ') === to.label;
    const looks =
      to.written && target.type === 'portal' ? titled(to.written, target.label) : to.written;
    const formats = looks ?? (same ? writtenName(to.label) : undefined);
    changes.push({
      action: 'modify',
      elementId: target.elementId,
      label: to.label,
      ...(formats ? { written: formats } : {}),
    });
    renamed.set(key(r.to), target.elementId);
  }

  /** Tables as they'll be, by their ids or (new ones) their names. */
  const tablesThen = new Map<string, TableElement>(tables.map((t) => [t.elementId, t.table]));
  const shapeIn = (ref: string) => {
    const fresh = added.get(key(ref));
    if (fresh) return { label: fresh };
    const c = find(ref) ?? find(renamed.get(key(ref)) ?? '');
    return c && { elementId: c.elementId, label: c.label, isTable: !!tableAt(c.elementId) };
  };
  for (const t of written) {
    const have = t.table === undefined ? undefined : tableAt(find(t.table)?.elementId ?? '');
    if (t.table !== undefined && !have) {
      errors.push(`No table "${t.table}" on this diagram. ${available()}`);
      continue;
    }
    const built = buildTable(t, have, (ref) => shapeIn(ref) ?? null);
    if ('errors' in built) {
      errors.push(...built.errors);
      continue;
    }
    const { change, label } = built;
    if (have) {
      tablesThen.set(have.elementId, built.table);
      if (key(label) !== key(have.label)) renamed.set(key(label), have.elementId);
      if (!change && request.tables!.length === 1) {
        notes.push(`The table "${have.label}" says that already.`);
      }
    } else if (find(label) || added.has(key(label))) {
      errors.push(
        `"${label}" is already on this diagram: to change it, give its name as \`table\`.`,
      );
      continue;
    } else {
      tablesThen.set(key(label), built.table);
      added.set(key(label), label);
    }
    if (change?.action === 'add') linkOf(`The link of "${label}"`, t.link, change);
    if (change) changes.push(change);
  }

  for (const r of restyle) {
    const target = find(r.component);
    if (!target) {
      errors.push(`No component "${r.component}" to restyle.`);
      continue;
    }
    if (r.pattern != null && !isStencilId(r.pattern)) {
      errors.push(`"${r.component}": there's no pattern "${r.pattern}". ${PATTERNS}`);
      continue;
    }
    if (r.pattern === undefined && r.shape === undefined) {
      errors.push(`"${r.component}": say what to draw it as, a shape or a pattern.`);
      continue;
    }
    if (r.pattern && r.shape !== undefined && r.shape !== 'rectangle') {
      errors.push(`"${r.component}": a pattern is drawn on a rectangle, not as a ${r.shape}.`);
      continue;
    }
    const read = contentsOf(r.contents);
    if (typeof read === 'string') {
      errors.push(`"${r.component}": ${read}.`);
      continue;
    }
    const contents = read?.contents;
    if (r.shape === 'system') {
      if (target.type === 'portal' && target.drillsInto) {
        errors.push(
          `"${target.label}" is a system already: propose changes to its nested diagram, "${target.drillsInto.title}".`,
        );
        continue;
      }
      changes.push({
        action: 'modify',
        elementId: target.elementId,
        elementType: 'portal',
        ...(contents ? { contents } : {}),
      });
      if (read) toLinkOut.push({ name: target.label, ...read, to: r.links });
      continue;
    }
    if (contents) {
      errors.push(`"${r.component}": only a system has contents. Give it shape "system".`);
      continue;
    }
    if (!(SHAPE_NAMES as readonly string[]).includes(target.type)) {
      errors.push(
        target.type === 'portal'
          ? `"${target.label}" is a system with a nested diagram, which nothing would open if it were drawn as something else. Remove it and add it again as that instead.`
          : `"${target.label}" is a ${target.type}, which can't be drawn as something else.`,
      );
      continue;
    }
    const shape = r.shape ?? 'rectangle';
    changes.push({
      action: 'modify',
      elementId: target.elementId,
      ...(shape === target.type ? {} : { elementType: shape }),
      ...(shape === 'rectangle' ? { properties: { stencil: r.pattern ?? null } } : {}),
    });
  }

  const taken = new Set<string>();
  /** The connectors from one to another, at the rows given if any. */
  const joining = ({ from, to, fromRow, toRow }: LinkRef): LinkInfo[] => {
    const [a, b] = [find(from ?? ''), find(to ?? '')];
    if (!a || !b) return [];
    const at = (id: string, row: string | undefined, track: TrackBinding | undefined) => {
      if (!row?.trim()) return true;
      const table = tableAt(id)?.table;
      const named = table && trackNamed(table, row);
      return !!named && named.id === track?.id;
    };
    return links.filter(
      (l) =>
        !taken.has(l.elementId) &&
        l.from === a.elementId &&
        l.to === b.elementId &&
        at(l.from, fromRow, l.fromTrack) &&
        at(l.to, toRow, l.toTrack),
    );
  };
  /** How an end of one is said: "orders" › "customer_id". */
  const endSaid = (name: string | undefined, row: string | undefined) =>
    `"${name ?? ''}"${row?.trim() ? ` › "${row.trim()}"` : ''}`;
  for (const d of disconnect) {
    // That way round first; else the other way
    const known = links.find((l) => l.elementId === d.elementId && !taken.has(l.elementId));
    const back = { from: d.to, to: d.from, fromRow: d.toRow, toRow: d.fromRow };
    const link = known ?? joining(d)[0] ?? joining(back)[0];
    if (link) taken.add(link.elementId);
    if (!link) {
      errors.push(
        `No connection between ${endSaid(d.from, d.fromRow)} and ${endSaid(d.to, d.toRow)} on this diagram to disconnect.`,
      );
      continue;
    }
    changes.push({ action: 'delete', elementId: link.elementId });
  }

  /** The connection a request means, of those not in `had`, and how it's said. */
  const connectionOf = (r: LinkRef, had: Set<string>) => {
    const [from, to] = [find(r.from ?? ''), find(r.to ?? '')];
    const between = joining(r).filter((l) => !had.has(l.elementId));
    const on = r.elementId ? between.find((l) => l.elementId === r.elementId) : between[0];
    const name = `${endSaid(from?.label ?? r.from, r.fromRow)} → ${endSaid(to?.label ?? r.to, r.toRow)}`;
    if (on) had.add(on.elementId);
    return { elementId: on?.elementId, name };
  };

  const relabelled = new Set<string>();
  for (const r of relabel) {
    if (r.component === undefined) {
      const { elementId, name } = connectionOf(r, relabelled);
      if (!elementId) errors.push(`No connection ${name} on this diagram to label.`);
      else changes.push({ action: 'modify', elementId, ...named(r.text ?? '') });
      continue;
    }
    const target = find(r.component);
    if (!target) {
      errors.push(`No component "${r.component}" to change the text of.`);
      continue;
    }
    if (tableAt(target.elementId) || target.type === 'portal') {
      errors.push(
        target.type === 'portal'
          ? `"${target.label}" is a system, which has no room for text under its name.`
          : `"${target.label}" is a table: change what its cells say in \`tables\`.`,
      );
      continue;
    }
    const under = withBullets(r.text ?? '').trimEnd();
    // (With its new name, if it's given one)
    const edit = changes.find(
      (c) => c.action === 'modify' && c.elementId === target.elementId && c.label !== undefined,
    ) as ProposedChangeModify | undefined;
    if (edit) edit.under = under;
    else changes.push({ action: 'modify', elementId: target.elementId, under });
  }

  const linked = new Set<string>();
  for (const r of relink) {
    let target: { elementId: string; name: string } | undefined;
    if (r.component !== undefined) {
      const c = find(r.component);
      if (c) target = { elementId: c.elementId, name: `"${c.label}"` };
      else errors.push(`No component "${r.component}" to link.`);
    } else {
      const { elementId, name } = connectionOf(r, linked);
      if (elementId) target = { elementId, name };
      else errors.push(`No connection ${name} on this diagram to link.`);
    }
    if (!target) continue;
    linked.add(target.elementId);
    const change: ProposedChangeModify = { action: 'modify', elementId: target.elementId };
    if (r.link === null) change.link = null;
    else if (r.link.trim()) linkOf(`The link of ${target.name}`, r.link, change);
    else continue;
    changes.push(change);
  }

  for (const r of remove) {
    const target = find(r.component);
    if (!target) {
      errors.push(`No component "${r.component}" to remove.`);
      continue;
    }
    changes.push({
      action: 'delete',
      elementId: target.elementId,
      ...(r.everywhere ? { everywhere: true } : {}),
    });
  }

  /** An end: its label here, or (drawn elsewhere) its name and component id. */
  const resolveEnd = (
    ref: string,
  ): { label: string; componentId?: string; table?: string } | null => {
    const fresh = added.get(key(ref));
    if (fresh)
      return { label: fresh, ...(tablesThen.has(key(fresh)) ? { table: key(fresh) } : {}) };
    const before = renamed.get(key(ref));
    const c = find(ref) ?? find(before ?? '');
    if (c) return { label: c.label, ...(tableAt(c.elementId) ? { table: c.elementId } : {}) };
    const other = elsewhere(ref);
    return other ? { label: other.name, componentId: other.id } : null;
  };
  const nowhere = model
    ? 'it isn\'t on this diagram, in "add", or anywhere in the map'
    : 'it isn\'t on this diagram or in "add"';
  const connections: ProposedConnection[] = [];
  for (const c of connect) {
    const from = resolveEnd(c.from);
    const to = resolveEnd(c.to);
    if (!from) errors.push(`Can't connect from "${c.from}": ${nowhere}.`);
    if (!to) errors.push(`Can't connect to "${c.to}": ${nowhere}.`);
    if (!from || !to) continue;
    const table = from.table && from.table === to.table ? tablesThen.get(from.table) : undefined;
    if (table) {
      // Another of its rows, as a table of a database can
      const [a, b] = [c.fromRow, c.toRow].map((row) => row?.trim() && trackNamed(table, row));
      if (!c.fromRow?.trim() || !c.toRow?.trim() || (a && b && a.id === b.id)) {
        errors.push(
          `"${from.label}" can only connect to itself from one row to another: give both, as fromRow and toRow.`,
        );
        continue;
      }
    } else if (key(from.label) === key(to.label)) {
      errors.push(`"${from.label}" can't connect to itself.`);
      continue;
    }
    const conn: ProposedConnection = { fromLabel: from.label, toLabel: to.label };
    const { label, written: formats } = named(c.label ?? '');
    if (label) Object.assign(conn, { label }, formats && { written: formats });
    const arrow = c.arrow?.trim() || '-->';
    if (!readConnector(arrow)) {
      errors.push(
        `"${from.label}" → "${to.label}": "${arrow}" isn't a way to draw a connector. ${ARROWS_HELP}`,
      );
    } else if (arrow !== '-->') conn.arrow = arrow;
    for (const [end, name, id, row] of [
      [from, c.fromRow, 'fromId', 'fromRow'],
      [to, c.toRow, 'toId', 'toRow'],
    ] as const) {
      if (end.table && tableAt(end.table)) conn[id] = end.table;
      if (!name?.trim()) continue;
      const problem = end.table
        ? trackProblem(end.label, tablesThen.get(end.table)!, name)
        : `"${end.label}" isn't a table, so it has no row "${name}".`;
      if (problem) errors.push(problem);
      else conn[row] = name.trim();
    }
    if ((from.table && to.componentId) || (to.table && from.componentId)) {
      errors.push(
        `"${from.label}" → "${to.label}": one is a table and the other is on another diagram. Add it here first ("add").`,
      );
      continue;
    }
    // Drawn elsewhere: recorded in the model, so both ends need their ids
    if (from.componentId || to.componentId) {
      const here = (end: { label: string; componentId?: string }) => {
        if (end.componentId) return end.componentId;
        const shape = findHere(end.label);
        return shape ? componentIdOf(shape) : undefined; // a new shape: known once applied
      };
      const fromId = here(from);
      const toId = here(to);
      if (fromId) conn.fromComponentId = fromId;
      if (toId) conn.toComponentId = toId;
      if (c.link?.trim()) {
        notes.push(
          `"${from.label}" → "${to.label}" is recorded rather than drawn (one end is on another diagram), so it has no place for a link: that was left out.`,
        );
      }
    } else {
      linkOf(`The link of "${from.label}" → "${to.label}"`, c.link, conn);
    }
    connections.push(conn);
  }

  const readLink = readLinks?.(changes);
  const later = new Set(request.later);
  const goes = (written: string) =>
    readLink?.(written) ?? { error: "links can't be proposed here", instead: undefined };
  for (const { what, written, on } of toLink) {
    const read = goes(written);
    if ('link' in read) on.link = read.link;
    else if (later.has(written)) on.link = written;
    else errors.push(`${what}: ${read.error}.`);
  }
  for (const { name, contents, out, to } of toLinkOut) {
    const links: Record<string, string> = {};
    for (const written of out) {
      const known = to?.[written] ?? written;
      const read = goes(known);
      if ('link' in read) links[written] = read.link;
      else if (later.has(known)) links[written] = known;
      else {
        if (read.instead) links[written] = read.instead;
        notes.push(
          `A link inside "${name}" goes to ${written}: ${read.error}, so ${read.instead ? 'it opens the diagram' : 'that was left out'}.`,
        );
      }
    }
    if (Object.keys(links).length > 0) contents.links = links;
  }

  if (errors.length > 0) {
    const missingName = errors.some(
      (e) => e.startsWith('No component') || e.startsWith("Can't connect"),
    );
    return { ok: false, error: [...errors, ...(missingName ? [available()] : [])].join('\n') };
  }
  if (changes.length + connections.length === 0) {
    return { ok: false, error: `Nothing to propose. ${notes.join(' ')}`.trim() };
  }
  return {
    ok: true,
    proposal: { description: request.description.trim(), changes, connections },
    ...(notes.length > 0 ? { notes } : {}),
  };
}
