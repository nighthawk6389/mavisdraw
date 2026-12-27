import {
  deserializeScene,
  isStencilId,
  labelName,
  STENCIL_KIND,
  type ComponentInfo,
} from '@mavisdraw/llm';
import {
  catalogFor,
  entryLook,
  isDeadLetter,
  resourceLook,
  type ResourceLike,
} from '@mavisdraw/export/library';
import type { LinkResolver } from './proposalLinks.js';
import type {
  ModelComponent,
  PortalElement,
  ProjectModel,
  ProposedChange,
  ProposedChangeAdd,
  ProposedConnection,
  ProposedContents,
  TextElement,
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
}

export interface ProposalRequest {
  description: string;
  /** `codePath`: the repository folder a new system stands for (PR checks know it). */
  add?: Array<{
    name: string;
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
    /** What it opens (see LinkResolver). */
    link?: string;
  }>;
  connect?: Array<{ from: string; to: string; label?: string; link?: string }>;
  /**
   * What existing components, or the connections between them, open from now
   * on (null: nothing). `elementId`: that connector, of several between them.
   */
  relink?: Array<{
    component?: string;
    from?: string;
    to?: string;
    elementId?: string;
    link: string | null;
  }>;
  /** Connectors to take off this diagram, by the components they join. */
  disconnect?: Array<{ from: string; to: string }>;
  /**
   * Draw an existing component as a pattern (null: as a plain shape again),
   * as another shape, or make it a system that opens, with what's inside.
   */
  restyle?: Array<{
    component: string;
    pattern?: string | null;
    shape?: ShapeName | 'system';
    contents?: string;
  }>;
  rename?: Array<{ component: string; to: string }>;
  /** `everywhere`: every shape of it, on any diagram (it's gone from the code; checks only). */
  remove?: Array<{ component: string; everywhere?: boolean }>;
}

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
  remove: 30,
  relink: 60,
  link: 2048,
  name: 100,
  description: 1000,
} as const;

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The most a new system's contents may hold: a map of its own is created with create_map. */
export const MAX_CONTENTS = { diagrams: 30, elements: 2_000 } as const;

/** A new system's contents, checked, with what a reviewer is told of them; or what's wrong. */
function contentsOf(markdown: string | undefined): ProposedContents | string | undefined {
  if (!markdown?.trim()) return undefined;
  const scene = deserializeScene(markdown);
  const names = scene.elements.flatMap((el) => {
    if (el.type === 'portal') return [(el as PortalElement).label];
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
  return { markdown, shapes: names.slice(0, 12), total: names.length };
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
  readLink?: LinkResolver,
): { ok: true; proposal: BuiltProposal; notes?: string[] } | { ok: false; error: string } {
  const add = request.add ?? [];
  const connect = request.connect ?? [];
  const disconnect = request.disconnect ?? [];
  const restyle = request.restyle ?? [];
  const rename = request.rename ?? [];
  const remove = request.remove ?? [];
  const relink = request.relink ?? [];
  if (
    add.length +
      connect.length +
      disconnect.length +
      restyle.length +
      rename.length +
      remove.length +
      relink.length ===
    0
  ) {
    return {
      ok: false,
      error:
        'Nothing to propose: give at least one of add, connect, disconnect, restyle, rename, relink or remove.',
    };
  }

  const existing = new Map<string, ComponentInfo>();
  for (const c of components) {
    existing.set(c.elementId, c);
    if (!existing.has(key(c.label))) existing.set(key(c.label), c);
  }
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
    if (names.length === 0) return 'This diagram has no named components yet.';
    const shown = names.slice(0, 40).join(', ');
    return `Components in this diagram: ${shown}${names.length > 40 ? ', …' : ''}.`;
  };

  const errors: string[] = [];
  const notes: string[] = [];
  /** A link as it's kept; undefined for none, or one that's wrong (which is said). */
  const linkOf = (what: string, written: string | undefined): string | undefined => {
    if (!written?.trim()) return undefined;
    const read = readLink?.(written) ?? { error: "links can't be proposed here" };
    if ('link' in read) return read.link;
    errors.push(`${what}: ${read.error}.`);
    return undefined;
  };
  const changes: ProposedChange[] = [];
  /** Normalized name → the name as given in "add". */
  const added = new Map<string, string>();

  for (const a of add) {
    const name = a.name.trim();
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
    const contents = contentsOf(a.contents);
    if (typeof contents === 'string') {
      errors.push(`"${name}": ${contents}.`);
      continue;
    }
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
    }
    if (a.codePath || look.icon || look.stencil) {
      change.properties = {
        ...(a.codePath ? { codePath: a.codePath } : {}),
        ...(look.stencil ? { stencil: look.stencil } : {}),
        ...(look.icon ? { icon: look.icon } : {}),
      };
    }
    const link = linkOf(`The link of "${name}"`, a.link);
    if (link) change.link = link;
    changes.push(change);
  }

  /** A renamed component's new name → the name it has until the proposal is applied. */
  const renamed = new Map<string, string>();
  for (const r of rename) {
    const target = find(r.component);
    if (!target) {
      errors.push(`No component "${r.component}" to rename.`);
      continue;
    }
    changes.push({ action: 'modify', elementId: target.elementId, label: r.to.trim() });
    renamed.set(key(r.to), target.label);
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
    const contents = contentsOf(r.contents);
    if (typeof contents === 'string') {
      errors.push(`"${r.component}": ${contents}.`);
      continue;
    }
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
  for (const d of disconnect) {
    const from = find(d.from);
    const to = find(d.to);
    const joins = (a: string, b: string) => (l: LinkInfo) =>
      !taken.has(l.elementId) && l.from === a && l.to === b;
    // That way round first; else the other way
    const link =
      from && to
        ? (links.find(joins(from.elementId, to.elementId)) ??
          links.find(joins(to.elementId, from.elementId)))
        : undefined;
    if (link) taken.add(link.elementId);
    if (!link) {
      errors.push(`No connection between "${d.from}" and "${d.to}" on this diagram to disconnect.`);
      continue;
    }
    changes.push({ action: 'delete', elementId: link.elementId });
  }

  const linked = new Set<string>();
  for (const r of relink) {
    let target: { elementId: string; name: string } | undefined;
    if (r.component !== undefined) {
      const c = find(r.component);
      if (c) target = { elementId: c.elementId, name: `"${c.label}"` };
      else errors.push(`No component "${r.component}" to link.`);
    } else {
      const [from, to] = [find(r.from ?? ''), find(r.to ?? '')];
      const between = links.filter(
        (l) =>
          !taken.has(l.elementId) &&
          !linked.has(l.elementId) &&
          l.from === from?.elementId &&
          l.to === to?.elementId,
      );
      const on = r.elementId ? between.find((l) => l.elementId === r.elementId) : between[0];
      const name = `"${from?.label ?? r.from}" → "${to?.label ?? r.to}"`;
      if (on) target = { elementId: on.elementId, name };
      else errors.push(`No connection ${name} on this diagram to link.`);
    }
    if (!target) continue;
    linked.add(target.elementId);
    const link = r.link === null ? null : linkOf(`The link of ${target.name}`, r.link);
    if (link !== undefined) {
      changes.push({ action: 'modify', elementId: target.elementId, link });
    }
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
  const resolveEnd = (ref: string): { label: string; componentId?: string } | null => {
    const fresh = added.get(key(ref));
    if (fresh) return { label: fresh };
    const c = find(ref);
    if (c) return { label: c.label };
    const before = renamed.get(key(ref));
    if (before) return { label: before };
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
    if (key(from.label) === key(to.label)) {
      errors.push(`"${from.label}" can't connect to itself.`);
      continue;
    }
    const conn: ProposedConnection = { fromLabel: from.label, toLabel: to.label };
    const label = c.label?.trim();
    if (label) conn.label = label;
    const link = linkOf(`The link of "${from.label}" → "${to.label}"`, c.link);
    if (link) conn.link = link;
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
      if (link) {
        delete conn.link;
        notes.push(
          `"${from.label}" → "${to.label}" is recorded rather than drawn (one end is on another diagram), so it has no place for a link: that was left out.`,
        );
      }
    }
    connections.push(conn);
  }

  if (errors.length > 0) {
    const missingName = errors.some(
      (e) => e.startsWith('No component') || e.startsWith("Can't connect"),
    );
    return { ok: false, error: [...errors, ...(missingName ? [available()] : [])].join('\n') };
  }
  return {
    ok: true,
    proposal: { description: request.description.trim(), changes, connections },
    ...(notes.length > 0 ? { notes } : {}),
  };
}
