import type {
  ConnectorBinding,
  Diagram,
  DiagramProposal,
  ElementType,
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  ProposedChangeModify,
  ProposedContents,
  ProposedHold,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import {
  connectorLook,
  deserializeScene,
  findTarget,
  isNote,
  labelParts,
  namedAs,
  nameIn,
  nameKey,
  readConnector,
  readWrittenLink,
  relabelled,
  writeTarget,
  type LabelEdit,
} from '@mavisdraw/llm';
import {
  hasName,
  isTable,
  nameRead,
  tableName,
  trackNamed,
  type FormattedText,
} from '@mavisdraw/math';
import { shownLink } from '../../editor/links';
import { preferredFont, useElementsStore } from '../../stores/elementsStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { loadDiagramElements, registerNewDiagram } from '../../services/diagramSync';
import { flushPendingSaves } from '../../services/saveTracker';
import { computeLayout } from '../../layout/autoLayout';
import { spotAmong, type Partner } from '../../layout/placement';
import { showChanges } from '../../editor/showChanges';
import { connectElements, makeLabel } from '../../editor/elementFactory';
import { colourNewShape, recolourFor } from '../../editor/patternStyle';
import { drawnAs, grownTo, labelOfShape, PATTERN_SHAPES } from '../../editor/drawnAs';
import { fittedText, writtenChange } from '../../editor/textFormat';
import { lastStep } from '../../editor/undoAction';
import { isLinear, reglueArrowEndpoints, sizeToFitLabel } from '../../stores/elementBindings';
import { remapImport } from '../../import/remapImport';
import { getCanvasController } from '../canvas/canvasController';
import { measureText } from '../../utils/fonts';
import { useModelStore } from '../../stores/modelStore';
import {
  changeTable,
  closeUp,
  putHeld,
  tableToAdd,
  tableToChange,
  type Held,
  type TableChange,
} from './applyTables';
import { apiSaveRelationship, ApiError } from '../../services/api';
import { iconById, iconRoom, stencilById } from '@mavisdraw/export/library';

/**
 * A relationship to a shape this proposal just added: the server only knows
 * the shape once it has synced (instantly when live, after the autosave
 * otherwise), so a "not found" is retried for a few seconds.
 */
async function recordWhenKnown<T>(save: () => Promise<T>, attempts = 8): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await save();
    } catch (err) {
      if (!(err instanceof ApiError) || err.statusCode !== 404 || i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, 750));
    }
  }
}

/** Style properties the model may change; anything else is ignored. */
const MODIFIABLE = new Set([
  'strokeColor',
  'backgroundColor',
  'fillStyle',
  'strokeStyle',
  'strokeWidth',
  'opacity',
]);

const ADDABLE = new Set<ElementType>([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
  'table',
]);

/** A system's card, at least. */
const PORTAL_SIZE = { width: 220, height: 130 };

export interface ApplyResult {
  added: number;
  modified: number;
  deleted: number;
  connected: number;
  /** Relationships to components on other diagrams, recorded in the model. */
  recorded: number;
  /** The undo step it made, to take back exactly that (`undoStep`); null: it changed nothing. */
  step: object | null;
}

function labelOf(el: MavisElement, elements: Map<string, MavisElement>): string | null {
  if (el.type === 'portal') return (el as PortalElement).label || null;
  if (isTable(el)) return tableName(el);
  for (const b of el.boundElements) {
    if (b.type !== 'text') continue;
    const t = elements.get(b.id) as TextElement | undefined;
    if (t && !t.isDeleted && t.text.trim()) return nameIn(el, t.text);
  }
  return null;
}

/** What a proposal says about a label: its name, its formats and what's under it. */
function editOf(change: { label?: unknown; written?: unknown; under?: unknown }): LabelEdit {
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  return { name: text(change.label), written: text(change.written), under: text(change.under) };
}

/** The size most shapes' names are on a diagram; the usual one when it has none. */
function labelSizeOn(here: MavisElement[], elements: Map<string, MavisElement>): number {
  const sizes = new Map<number, number>();
  for (const el of here) {
    if (el.type !== 'text' || !el.containerId) continue;
    const holder = elements.get(el.containerId);
    if (!holder || holder.type === 'arrow' || holder.type === 'line') continue;
    sizes.set(el.fontSize, (sizes.get(el.fontSize) ?? 0) + 1);
  }
  const [most] = Array.from(sizes).sort((a, b) => b[1] - a[1]);
  return most?.[0] ?? 20;
}

/** Changes what a shape or a connector says, on the canvas: a label it hasn't got is made. */
function relabel(id: string, edit: LabelEdit, fontSize: number) {
  if (Object.values(edit).every((value) => value === undefined)) return;
  const { elements, createBoundText, updateElement, deleteElements } = useElementsStore.getState();
  const el = elements.get(id);
  if (!el) return;
  const had = labelOfShape(el, elements);
  const connector = isLinear(el);
  // (All that a note or a connector says is its name; a shape has one)
  const name = connector ? edit.name : edit.name || undefined;
  const says = relabelled(had ?? { text: '' }, { ...edit, name }, connector || isNote(el));
  if (!says.text.trim()) {
    if (had) deleteElements([had.id]);
    return;
  }
  const label = had ?? createBoundText(id, says.text);
  const change = writtenChange(label, says);
  if (!had && !connector) Object.assign(change, { fontSize });
  // Its shape grows for what doesn't fit, as it does when it's typed
  for (const { id: changed, changes } of fittedText(label, change)) updateElement(changed, changes);
}

/** What makes a shape a system that opens into `diagramId`: its name goes on its card. */
function asSystem(el: MavisElement, diagramId: string, elements: Map<string, MavisElement>) {
  if (el.type === 'portal') return { targetDiagramId: diagramId };
  const label = labelOfShape(el, elements);
  const system = {
    type: 'portal',
    targetDiagramId: diagramId,
    label: labelOf(el, elements) ?? 'System',
    thumbnailDataUrl: null,
    portalStyle: 'card',
    githubLink: null,
    ...((el as RectangleElement).stencil ? { stencil: null } : {}),
    ...recolourFor(el, { type: 'portal' }),
    ...grownTo(el, PORTAL_SIZE.width, PORTAL_SIZE.height),
  };
  // …in its formats
  const looks = label && nameRead({ ...el, ...system } as PortalElement, labelParts(label).name);
  return { ...system, ...looks };
}

/** Shapes in the groups their connections make. */
function connectedGroups(
  shapes: MavisElement[],
  links: Array<{ from: string; to: string }>,
): MavisElement[][] {
  const groupOf = new Map(shapes.map((s) => [s.id, [s]]));
  for (const { from, to } of links) {
    const [a, b] = [groupOf.get(from)!, groupOf.get(to)!];
    if (a === b) continue;
    a.push(...b);
    for (const s of b) groupOf.set(s.id, a);
  }
  return Array.from(new Set(groupOf.values()));
}

/**
 * Apply an AI proposal to the active diagram as a single undo step.
 * New shapes are laid out as a cluster beside the existing content (next to
 * the shapes they connect to), labels are resolved only within this diagram,
 * and portals the model adds get a real nested diagram to drill into.
 *
 * All or nothing: if it fails part-way, nothing of it is left behind (a
 * proposal half applied would be applied again in full by the next try).
 */
export async function applyProposal(
  proposal: DiagramProposal,
  /** The diagram it's for: refused if the editor is on another one by now. */
  options: { diagramId?: string } = {},
): Promise<ApplyResult> {
  const newDiagrams: Diagram[] = [];
  try {
    // Removing something everywhere it's drawn: every level must be here to see it
    if (proposal.changes.some((c) => c.action === 'delete' && c.everywhere)) {
      const ids = Array.from(useDiagramStore.getState().diagrams.keys());
      await Promise.all(ids.map((id) => loadDiagramElements(id).catch(() => undefined)));
    }
    // What it needs, loaded before the canvas is read: nothing to wait for after
    if (proposal.changes.some((c) => c.action !== 'delete' && c.contents)) {
      await import('@mavisdraw/export');
    }
    return await applyTo(proposal, newDiagrams, options.diagramId);
  } catch (err) {
    // Nested diagrams made for its portals: not on the server yet, and unused
    for (const d of newDiagrams) useDiagramStore.getState().deleteDiagram(d.id);
    throw err;
  }
}

async function applyTo(
  proposal: DiagramProposal,
  newDiagrams: Diagram[],
  expectedDiagramId?: string,
): Promise<ApplyResult> {
  const store = useElementsStore.getState();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  // The person may have moved on while the diagram was loading
  if (expectedDiagramId && diagramId !== expectedDiagramId) {
    throw new Error('the editor moved to another diagram first. Open it and apply again');
  }
  const elements = store.elements;

  // Existing shapes in this diagram, addressable by id or (case-insensitive) label
  const existing = Array.from(elements.values()).filter(
    (el) =>
      el.diagramId === diagramId &&
      !el.isDeleted &&
      el.type !== 'text' &&
      el.type !== 'arrow' &&
      el.type !== 'line' &&
      el.type !== 'frame',
  );
  const byLabel = new Map<string, MavisElement>();
  for (const el of existing) {
    const label = labelOf(el, elements);
    if (label) byLabel.set(nameKey(label), el);
  }
  const resolveExisting = (ref: string | undefined): MavisElement | undefined => {
    if (!ref) return undefined;
    const byId = elements.get(ref);
    if (byId && byId.diagramId === diagramId && !byId.isDeleted) return byId;
    return byLabel.get(nameKey(ref));
  };

  // ── New shapes (built in memory, committed at the end) ──────────
  const created: MavisElement[] = [];
  /** What goes inside the systems it makes, on diagrams of their own. */
  const nested: MavisElement[] = [];

  /**
   * A link that opens something (an address, or a diagram that's here still):
   * one written by names goes to what this proposal makes, else to what the
   * map has by now. Undefined for one that goes nowhere.
   */
  const linkTo = (link: string | null | undefined): string | undefined => {
    if (typeof link !== 'string') return undefined;
    const { diagrams } = useDiagramStore.getState();
    const to = readWrittenLink(link);
    if (!to) return shownLink(link, diagrams, elements) ? link : undefined;
    const made = new Set(newDiagrams.map((d) => d.id));
    const others = Array.from(diagrams.values()).filter((d) => !made.has(d.id));
    const target = findTarget(
      {
        diagrams: [...newDiagrams, ...others],
        elements: [...useElementsStore.getState().elements.values(), ...created, ...nested],
      },
      to,
    );
    return target?.link;
  };

  // What's new looks like what's there: its text as large, its connectors
  // at right angles where most of them are
  const here = Array.from(elements.values()).filter(
    (el) => el.diagramId === diagramId && !el.isDeleted,
  );
  const labelSize = labelSizeOn(here, elements);
  const joining = here.filter(
    (el): el is LinearElement => el.type === 'arrow' && !!el.startBinding && !!el.endBinding,
  );
  const rightAngled =
    joining.filter((el) => el.routingMode === 'elbow' && !el.autoRoute).length * 2 >
    joining.length;

  const newByLabel = new Map<string, MavisElement>();
  const newShapes: MavisElement[] = [];
  /** New tables, with what's to stand in their cells. */
  const newTables: { id: string; held: Held[] }[] = [];
  const resolve = (ref: string) => newByLabel.get(nameKey(ref)) ?? resolveExisting(ref);

  /** The nested diagram a new system opens into, with what the proposal puts in it. */
  const openInto = async (portalId: string, name: string, contents?: ProposedContents) => {
    const child = useDiagramStore.getState().createDiagram(diagramId, portalId, name);
    newDiagrams.push(child);
    if (typeof contents?.markdown === 'string') {
      // Laid out as importing the same Markdown lays it out, every level
      const { layoutScene } = await import('@mavisdraw/export');
      // (Its links to the rest of the map by their names: what they go to may
      // not be made yet)
      const scene = deserializeScene(contents.markdown, writeTarget);
      const inside = remapImport(layoutScene(scene), child);
      for (const el of inside.elements) {
        const goes = el.link === undefined ? undefined : contents.links?.[el.link];
        if (typeof goes === 'string') el.link = goes;
      }
      useDiagramStore.setState((prev) => {
        const next = new Map(prev.diagrams);
        for (const d of inside.diagrams) next.set(d.id, d);
        return { diagrams: next };
      });
      newDiagrams.push(...inside.diagrams);
      nested.push(...inside.elements);
    }
    return child.id;
  };

  const findHeld = ({ elementId, label }: ProposedHold) =>
    elementId ? resolveExisting(elementId) : label ? resolve(label) : undefined;

  // (Tables last: what's in their cells is made by then)
  const additions = proposal.changes.filter((c) => c.action === 'add');
  additions.sort((a, b) => Number(a.elementType === 'table') - Number(b.elementType === 'table'));
  for (const change of additions) {
    const type = change.elementType as ElementType;
    if (!ADDABLE.has(type)) continue;
    // Already on this diagram (by name, or the same component): that one is
    // used, not drawn twice; connections to it attach to it
    const already =
      resolveExisting(change.label) ??
      (change.componentId
        ? existing.find((el) => el.componentId === change.componentId)
        : undefined);
    if (already) {
      newByLabel.set(nameKey(change.label), already);
      continue;
    }
    if (type === 'table') {
      const made = tableToAdd(change.table, diagramId, findHeld);
      if (!made) continue;
      if (change.link) made.table.link = change.link;
      created.push(made.table);
      newShapes.push(made.table);
      newByLabel.set(nameKey(change.label), made.table);
      newTables.push({ id: made.table.id, held: made.held });
      continue;
    }
    const says = relabelled({ text: '' }, editOf(change));
    const text = measureText(says.text, labelSize, preferredFont(), 1.25, says.runs);
    const width =
      type === 'portal' ? PORTAL_SIZE.width : Math.min(300, Math.max(140, text.width + 48));
    const height = type === 'portal' ? PORTAL_SIZE.height : Math.max(70, text.height + 36);
    const shape = store.createElement(type, diagramId, 0, 0, width, height);

    // A component the map already has elsewhere: shown here too, not a new one
    if (change.componentId) shape.componentId = change.componentId;
    // Its icon (a datastore's, a payments provider's…), if it's one we have
    if (iconById(change.properties?.icon)) shape.icon = change.properties!.icon as string;
    // Its pattern (a topic, a cache…), at least its own size
    const stencil = type === 'rectangle' ? stencilById(change.properties?.stencil) : null;
    if (stencil) {
      (shape as RectangleElement).stencil = stencil.id;
      shape.width = Math.max(shape.width, stencil.size.width);
      shape.height = Math.max(shape.height, stencil.size.height);
    }
    // Its icon goes beside its name
    const room = type === 'portal' ? 0 : iconRoom(shape);
    if (room > 0) shape.width = Math.max(shape.width, Math.min(300, text.width + 48) + room);
    // Datastores, queues, patterns and nested systems in their colours
    colourNewShape(shape, { type, stencil: stencil?.id });

    if (type === 'portal') {
      const portal = shape as PortalElement;
      portal.label = change.label;
      // (A copy: names are kept by the element they're of, which never changes)
      Object.assign(portal, namedAs({ ...portal }, editOf(change)));
      // A system proposed from the code (PR checks) stays linked to its folder
      const codePath = change.properties?.codePath;
      if (typeof codePath === 'string' && codePath.length <= 300) portal.codePath = codePath;
      const detail = change.detailDiagramId;
      if (change.componentId && detail && useDiagramStore.getState().diagrams.has(detail)) {
        // The same system opens into the same diagram
        portal.targetDiagramId = detail;
      } else {
        portal.targetDiagramId = await openInto(portal.id, change.label, change.contents);
      }
    } else {
      const label = makeLabel(diagramId, shape, says.text, labelSize, says.runs);
      if (change.under) Object.assign(shape, sizeToFitLabel(shape, label));
      shape.boundElements = [{ id: label.id, type: 'text' }];
      created.push(label);
    }
    if (change.link) shape.link = change.link;
    created.push(shape);
    newShapes.push(shape);
    newByLabel.set(nameKey(change.label), shape);
  }

  /** Shapes it makes systems of → the diagram each opens into. */
  const madeSystems = new Map<string, string>();
  for (const change of proposal.changes) {
    if (change.action !== 'modify' || change.elementType !== 'portal') continue;
    const target = resolveExisting(change.elementId);
    if (!target || madeSystems.has(target.id)) continue;
    // One already, that opens: whatever's in there by now stays
    const inside = target.type === 'portal' && (target as PortalElement).targetDiagramId;
    if (inside && useDiagramStore.getState().diagrams.has(inside)) continue;
    if (target.type !== 'portal' && !PATTERN_SHAPES.has(target.type)) continue;
    // (By its new name, if it's given one too)
    const renamed = proposal.changes.find(
      (c) => c.action === 'modify' && c.label && resolveExisting(c.elementId) === target,
    ) as ProposedChangeModify | undefined;
    const name = renamed?.label ?? labelOf(target, elements) ?? 'System';
    madeSystems.set(target.id, await openInto(target.id, name, change.contents));
  }

  // ── What its tables become, with what's put in their cells ──────
  const tableChanges: TableChange[] = [];
  for (const change of proposal.changes) {
    if (change.action !== 'modify' || !change.table) continue;
    const table = resolveExisting(change.elementId);
    // (Two changes to one table: the first; the other was made for the table as it was)
    if (!isTable(table) || tableChanges.some((t) => t.id === table.id)) continue;
    const made = tableToChange(table, change.table, findHeld);
    if (!made) continue;
    tableChanges.push(made);
    // Its new titles are what it's called from now on
    const name = nameKey(tableName(made.table) ?? '');
    if (name && !byLabel.has(name)) byLabel.set(name, table);
  }
  const inCells = new Set([...newTables, ...tableChanges].flatMap((t) => t.held.map((h) => h.id)));

  // ── Connections to components drawn only elsewhere: recorded in the model.
  // An end the proposal saw elsewhere may be here by now (an earlier proposal
  // showed it): then it's drawn like any other connection.
  const componentKey = (el: MavisElement) => el.componentId ?? el.id;
  const endHere = (label: string, componentId: string | undefined, id?: string) => {
    const el = (id && resolveExisting(id)) || resolve(label);
    if (!el) return undefined;
    return !componentId || componentKey(el) === componentId ? el : undefined;
  };
  const drawable = (c: DiagramProposal['connections'][number]) =>
    !!endHere(c.fromLabel, c.fromComponentId, c.fromId) &&
    !!endHere(c.toLabel, c.toComponentId, c.toId);
  const elsewhere = proposal.connections.filter(
    (c) => (c.fromComponentId || c.toComponentId) && !drawable(c),
  );
  const recordedLater = elsewhere
    .map((c) => {
      const from = c.fromComponentId ?? (resolve(c.fromLabel) && componentKey(resolve(c.fromLabel)!));
      const to = c.toComponentId ?? (resolve(c.toLabel) && componentKey(resolve(c.toLabel)!));
      return from && to && from !== to ? { sourceId: from, targetId: to, label: c.label } : null;
    })
    .filter((r): r is { sourceId: string; targetId: string; label: string | undefined } => !!r);

  // ── Layout the new cluster beside what it connects to ───────────
  const connections = proposal.connections
    .filter((c) => !elsewhere.includes(c))
    .map((c) => ({
      conn: c,
      from: endHere(c.fromLabel, c.fromComponentId, c.fromId),
      to: endHere(c.toLabel, c.toComponentId, c.toId),
    }))
    .filter(
      (c): c is { conn: typeof c.conn; from: MavisElement; to: MavisElement } =>
        !!c.from &&
        !!c.to &&
        // (A table's row can point to another of its rows)
        (c.from.id !== c.to.id || !!(isTable(c.from) && c.conn.fromRow && c.conn.toRow)),
    );

  const goingAway = new Set(
    proposal.changes.flatMap((c) =>
      c.action === 'delete' ? [resolveExisting(c.elementId)?.id ?? c.elementId] : [],
    ),
  );
  // (What goes in a table's cell goes there; tables are as large as they'll be)
  const loose = newShapes.filter((s) => !inCells.has(s.id));
  const thenSize = new Map(tableChanges.map((t) => [t.id, t.table]));
  const boxThen = (el: MavisElement) => thenSize.get(el.id) ?? el;
  if (loose.length > 0) {
    const newIds = new Set(newShapes.map((s) => s.id));
    // What's new goes in by the groups its own connections make, each beside
    // the shapes here it connects to; the first shapes on an empty level go
    // together, in the middle of the view
    const links = connections.map((c) => ({
      from: c.from.id,
      to: c.to.id,
      labelled: !!c.conn.label,
    }));
    const inside = links.filter((l) => newIds.has(l.from) && newIds.has(l.to));
    const looseIds = new Set(loose.map((s) => s.id));
    const between = inside.filter((l) => looseIds.has(l.from) && looseIds.has(l.to));
    const groups = existing.length > 0 ? connectedGroups(loose, between) : [loose];
    /** …and which of the group it connects to */
    type NewPartner = Partner & { joins: string };
    const partnersOf = (group: MavisElement[]): NewPartner[] => {
      const ids = new Set(group.map((s) => s.id));
      const partners = new Map<string, NewPartner>();
      for (const c of connections) {
        const row = !!(c.conn.fromRow || c.conn.toRow);
        const pair = `${c.from.id} ${c.to.id}`;
        if (ids.has(c.to.id) && !newIds.has(c.from.id)) {
          partners.set(pair, { box: boxThen(c.from), flow: 'out', row, joins: c.to.id });
        } else if (ids.has(c.from.id) && !newIds.has(c.to.id)) {
          partners.set(pair, { box: boxThen(c.to), flow: 'in', row, joins: c.from.id });
        }
      }
      return Array.from(partners.values());
    };
    const placed = groups
      .map((shapes) => ({ shapes, partners: partnersOf(shapes) }))
      // Those with something to be beside first, the biggest of them first
      .sort(
        (p, q) =>
          Number(q.partners.length > 0) - Number(p.partners.length > 0) ||
          q.shapes.length - p.shapes.length,
      );
    const onLevel = Array.from(elements.values()).filter(
      (e) => e.diagramId === diagramId && !e.isDeleted,
    );
    // (What it takes away leaves its room)
    const taken: MavisElement[] = onLevel.map(boxThen).filter(
      (e) =>
        !goingAway.has(e.id) &&
        !(e.type === 'text' && e.containerId && goingAway.has(e.containerId)) &&
        !(
          (e.type === 'arrow' || e.type === 'line') &&
          [(e as LinearElement).startBinding, (e as LinearElement).endBinding].some(
            (end) => end && goingAway.has(end.elementId),
          )
        ),
    );
    const maxX = Math.max(...existing.map((e) => e.x + boxThen(e).width));
    const minY = Math.min(...existing.map((e) => e.y));
    // Room for what nothing here connects to: rows on the right of it all
    let row = { x: maxX + 160, y: minY, height: 0 };

    for (const { shapes, partners } of placed) {
      const ids = new Set(shapes.map((s) => s.id));
      const positions = await computeLayout(
        shapes.map((s) => ({ id: s.id, width: s.width, height: s.height })),
        between.filter((l) => ids.has(l.from)),
        'LR',
      );
      const size = { width: 0, height: 0 };
      for (const s of shapes) {
        const at = positions.get(s.id)!;
        size.width = Math.max(size.width, at.x + s.width);
        size.height = Math.max(size.height, at.y + s.height);
      }
      let origin: Point;
      if (existing.length === 0) {
        const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
        origin = { x: at.x - size.width / 2, y: at.y - size.height / 2 };
      } else {
        // Its connectors' labels have to fit between
        const labels = connections
          .filter((c) => c.conn.label && ids.has(c.from.id) !== ids.has(c.to.id))
          .map((c) => measureText(c.conn.label!, 16, preferredFont(), 1.25).width + 72);
        const gap = Math.min(260, Math.max(120, ...labels));
        const joining = partners.map((p) => {
          const s = shapes.find((shape) => shape.id === p.joins)!;
          return { ...p, to: { ...positions.get(s.id)!, width: s.width, height: s.height } };
        });
        const beside = joining.length > 0 ? spotAmong(size, joining, taken, gap) : null;
        if (beside) {
          origin = beside;
        } else {
          if (row.x > maxX + 160 && row.x + size.width > maxX + 160 + 760) {
            row = { x: maxX + 160, y: row.y + row.height + 60, height: 0 };
          }
          // (Something may have been put there, beside a shape on that side)
          for (let tries = 0; tries < 50; tries++) {
            const box = { x: row.x, y: row.y, ...size };
            const hit = newShapes.find(
              (s) =>
                taken.includes(s) &&
                s.x < box.x + box.width + 40 &&
                s.x + s.width + 40 > box.x &&
                s.y < box.y + box.height + 40 &&
                s.y + s.height + 40 > box.y,
            );
            if (!hit) break;
            row = { x: maxX + 160, y: hit.y + hit.height + 60, height: 0 };
          }
          origin = { x: row.x, y: row.y };
          row = {
            x: row.x + size.width + 60,
            y: row.y,
            height: Math.max(row.height, size.height),
          };
        }
      }
      for (const s of shapes) {
        const p = positions.get(s.id)!;
        s.x = Math.round(origin.x + p.x);
        s.y = Math.round(origin.y + p.y);
        taken.push(s);
      }
    }
    // Re-fit labels to the final positions
    for (const el of created) {
      if (el.type === 'text' && el.containerId) {
        const container = newShapes.find((s) => s.id === el.containerId);
        if (!container) continue;
        const { text, fontSize, runs, id } = el;
        Object.assign(el, makeLabel(diagramId, container, text, fontSize, runs), { id });
      }
    }
  }

  // ── Links, now that all they can go to is made ──────────────────
  for (const el of [...created, ...nested]) {
    if (el.link === undefined) continue;
    const link = linkTo(el.link);
    if (link) el.link = link;
    else delete el.link;
  }

  // ── Commit as one undo step ─────────────────────────────────────
  const result: ApplyResult = {
    added: newShapes.length,
    modified: 0,
    deleted: 0,
    connected: 0,
    recorded: 0,
    step: null,
  };
  // Synchronous from here to the end of the batch: nothing else changes the
  // canvas meanwhile, so a failure can put it back exactly as it was
  const { elements: before, history, historyIndex } = useElementsStore.getState();
  const stepBefore = lastStep();
  store.beginHistoryBatch();
  try {
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const el of created) next.set(el.id, el);
      for (const el of nested) next.set(el.id, el);
      for (const el of nested) {
        if (el.type === 'arrow' || el.type === 'line') reglueArrowEndpoints(next, el.id);
      }
      return { elements: next };
    });

    // Tables, before what joins their rows and columns
    for (const { id, held } of newTables) putHeld(id, held);
    for (const change of tableChanges) changeTable(change, goingAway);
    for (const el of goingAway.size > 0 ? existing : []) {
      if (!isTable(el) || tableChanges.some((t) => t.id === el.id)) continue;
      closeUp(el, before.values(), goingAway);
    }

    // Connections (existing shapes are updated through the store so their
    // back-references stay consistent)
    for (const { conn, from, to } of connections) {
      const fromNow = useElementsStore.getState().elements.get(from.id)!;
      const toNow = useElementsStore.getState().elements.get(to.id)!;
      const itself = fromNow === toNow;
      const fromCopy = { ...fromNow, boundElements: [...fromNow.boundElements] };
      const toCopy = itself ? fromCopy : { ...toNow, boundElements: [...toNow.boundElements] };
      const arrow = connectElements(diagramId, fromCopy, toCopy);
      if (rightAngled || itself) Object.assign(arrow, { routingMode: 'elbow', autoRoute: false });
      const look = conn.arrow ? readConnector(conn.arrow) : null;
      if (look) Object.assign(arrow, connectorLook(look));
      const link = linkTo(conn.link);
      if (link) arrow.link = link;
      const atRow = (binding: ConnectorBinding | null, table: MavisElement, row?: string) => {
        const track = row && isTable(table) ? trackNamed(table, row) : null;
        return binding && track ? { ...binding, track } : binding;
      };
      arrow.startBinding = atRow(arrow.startBinding, fromNow, conn.fromRow);
      arrow.endBinding = atRow(arrow.endBinding, toNow, conn.toRow);
      const toAdd: MavisElement[] = [arrow];
      if (conn.label) {
        const says = relabelled({ text: '' }, editOf(conn), true);
        const label = makeLabel(diagramId, arrow, says.text, 16, says.runs);
        arrow.boundElements = [{ id: label.id, type: 'text' }];
        toAdd.push(label);
      }
      useElementsStore.setState((prev) => {
        const next = new Map(prev.elements);
        for (const el of toAdd) next.set(el.id, el);
        next.set(fromCopy.id, { ...fromCopy, version: fromCopy.version + 1, updatedAt: Date.now() });
        next.set(toCopy.id, { ...toCopy, version: toCopy.version + 1, updatedAt: Date.now() });
        if (conn.fromRow || conn.toRow || rightAngled) reglueArrowEndpoints(next, arrow.id);
        return { elements: next };
      });
      result.connected++;
    }

    for (const change of proposal.changes) {
      if (change.action === 'modify') {
        const target = resolveExisting(change.elementId) ?? resolveExisting(change.label);
        if (!target) continue;
        const props: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(change.properties ?? {})) {
          if (MODIFIABLE.has(k)) props[k] = v;
        }
        // What it opens (nothing, for null); one that can't be opened changes nothing
        const link = linkTo(change.link);
        if (change.link === null || link) props.link = link;
        // Drawn as another shape or pattern (or plain again)
        const asked = change.properties?.stencil;
        const opensInto = madeSystems.get(target.id);
        if (opensInto) {
          Object.assign(props, asSystem(target, opensInto, elements));
        } else if (PATTERN_SHAPES.has(target.type)) {
          const type = PATTERN_SHAPES.has(change.elementType ?? '')
            ? change.elementType!
            : target.type;
          const def = asked === undefined || type !== 'rectangle' ? null : stencilById(asked);
          const now = (target as RectangleElement).stencil ?? null;
          // (A pattern it doesn't know changes nothing)
          const stencil = def ? def.id : asked === null || type !== 'rectangle' ? null : now;
          if (type !== target.type || stencil !== now) {
            const label = labelOfShape(target, elements);
            Object.assign(props, drawnAs(target, { type, stencil }, label));
          }
        }
        if (Object.keys(props).length > 0) {
          useElementsStore.getState().updateElement(target.id, props as Partial<MavisElement>);
        }
        const words = opensInto ? labelOfShape(target, elements) : undefined;
        if (words) useElementsStore.getState().deleteElements([words.id]);
        if (target.type === 'portal' || opensInto) {
          const { elements: now, updateElement } = useElementsStore.getState();
          const system = now.get(target.id);
          if (change.label && hasName(system)) {
            updateElement(target.id, namedAs(system, editOf(change)));
          }
        } else if (!isTable(target)) relabel(target.id, editOf(change), labelSize);
        result.modified++;
      } else if (change.action === 'delete') {
        const target = resolveExisting(change.elementId);
        if (!target) continue;
        const ids = [target.id];
        // Gone from the code: its shapes on other levels go too
        if (change.everywhere) {
          const component = target.componentId ?? target.id;
          for (const el of useElementsStore.getState().elements.values()) {
            if (el.id === target.id || el.isDeleted) continue;
            if (el.type === 'text' || el.type === 'arrow' || el.type === 'line') continue;
            if ((el.componentId ?? el.id) === component) ids.push(el.id);
          }
        }
        useElementsStore.getState().deleteElements(ids);
        result.deleted++;
      }
    }
  } catch (err) {
    useElementsStore.setState({ elements: before, history, historyIndex });
    throw err;
  } finally {
    store.endHistoryBatch();
  }
  // Read now: after the awaits below, the person may have made more steps
  const step = lastStep();
  result.step = step === stepBefore ? null : step;
  // Removed from other levels too: save those now, not after the editing pause
  if (proposal.changes.some((c) => c.action === 'delete' && c.everywhere)) {
    flushPendingSaves().catch(() => {});
  }

  for (const d of newDiagrams) registerNewDiagram(useDiagramStore.getState().diagrams.get(d.id) ?? d);

  // Record what can't be drawn here (the other end is on another diagram)
  const projectId = useModelStore.getState().projectId;
  if (projectId && recordedLater.length > 0) {
    const saved = await Promise.allSettled(
      recordedLater.map((r) =>
        recordWhenKnown(() =>
          apiSaveRelationship(projectId, {
            sourceId: r.sourceId,
            targetId: r.targetId,
            ...(r.label ? { description: r.label } : {}),
          }),
        ),
      ),
    );
    result.recorded = saved.filter((s) => s.status === 'fulfilled').length;
    void useModelStore.getState().refresh();
  }
  // What it did, outlined for a moment and in view (nothing selected: the
  // style panel would open over it)
  showChanges(
    diagramId,
    Array.from(before.values()).filter((e) => e.diagramId === diagramId),
  );
  getCanvasController()?.invalidate();
  return result;
}
