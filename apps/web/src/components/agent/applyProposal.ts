import type {
  Diagram,
  DiagramProposal,
  ElementType,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { nameIn, renamedLabel } from '@mavisdraw/llm';
import { useElementsStore } from '../../stores/elementsStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { loadDiagramElements, registerNewDiagram } from '../../services/diagramSync';
import { flushPendingSaves } from '../../services/saveTracker';
import { computeLayout } from '../../layout/autoLayout';
import { spotBeside } from '../../layout/placement';
import { showChanges } from '../../editor/showChanges';
import { connectElements, makeLabel } from '../../editor/elementFactory';
import { colourNewShape, recolourFor } from '../../editor/patternStyle';
import { getCanvasController } from '../canvas/canvasController';
import { measureText } from '../../utils/fonts';
import { useModelStore } from '../../stores/modelStore';
import { apiSaveRelationship, ApiError } from '../../services/api';
import { iconById, stencilById } from '@mavisdraw/export/library';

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
  'cylinder',
  'queue',
  'portal',
]);

export interface ApplyResult {
  added: number;
  modified: number;
  deleted: number;
  connected: number;
  /** Relationships to components on other diagrams, recorded in the model. */
  recorded: number;
  /** The undo step it made (the history index right after it), to take it back exactly. */
  step: number;
}

function labelOf(el: MavisElement, elements: Map<string, MavisElement>): string | null {
  if (el.type === 'portal') return (el as PortalElement).label || null;
  for (const b of el.boundElements) {
    if (b.type !== 'text') continue;
    const t = elements.get(b.id) as TextElement | undefined;
    if (t && !t.isDeleted && t.text.trim()) return nameIn(el, t.text);
  }
  return null;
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
    if (label) byLabel.set(label.toLowerCase(), el);
  }
  const resolveExisting = (ref: string | undefined): MavisElement | undefined => {
    if (!ref) return undefined;
    const byId = elements.get(ref);
    if (byId && byId.diagramId === diagramId && !byId.isDeleted) return byId;
    return byLabel.get(ref.trim().toLowerCase());
  };

  // ── New shapes (built in memory, committed at the end) ──────────
  const created: MavisElement[] = [];
  const newByLabel = new Map<string, MavisElement>();
  const newShapes: MavisElement[] = [];

  for (const change of proposal.changes) {
    if (change.action !== 'add') continue;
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
      newByLabel.set(change.label.trim().toLowerCase(), already);
      continue;
    }
    const text = measureText(change.label, 20, 'hand-drawn', 1.25);
    const width = type === 'portal' ? 220 : Math.min(300, Math.max(140, text.width + 48));
    const height = type === 'portal' ? 130 : Math.max(70, text.height + 36);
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
    // Datastores, queues and patterns in their colours
    if (type !== 'portal') colourNewShape(shape, { type, stencil: stencil?.id });

    if (type === 'portal') {
      const portal = shape as PortalElement;
      portal.label = change.label;
      // A system proposed from the code (PR checks) stays linked to its folder
      const codePath = change.properties?.codePath;
      if (typeof codePath === 'string' && codePath.length <= 300) portal.codePath = codePath;
      const detail = change.detailDiagramId;
      if (change.componentId && detail && useDiagramStore.getState().diagrams.has(detail)) {
        // The same system opens into the same diagram
        portal.targetDiagramId = detail;
      } else {
        const child = useDiagramStore.getState().createDiagram(diagramId, portal.id, change.label);
        portal.targetDiagramId = child.id;
        newDiagrams.push(child);
      }
    } else {
      const label = makeLabel(diagramId, shape, change.label, 20);
      shape.boundElements = [{ id: label.id, type: 'text' }];
      created.push(label);
    }
    created.push(shape);
    newShapes.push(shape);
    newByLabel.set(change.label.trim().toLowerCase(), shape);
  }

  const resolve = (ref: string) =>
    newByLabel.get(ref.trim().toLowerCase()) ?? resolveExisting(ref);

  // ── Connections to components drawn only elsewhere: recorded in the model.
  // An end the proposal saw elsewhere may be here by now (an earlier proposal
  // showed it): then it's drawn like any other connection.
  const componentKey = (el: MavisElement) => el.componentId ?? el.id;
  const endHere = (label: string, componentId: string | undefined) => {
    const el = resolve(label);
    if (!el) return undefined;
    return !componentId || componentKey(el) === componentId ? el : undefined;
  };
  const drawable = (c: DiagramProposal['connections'][number]) =>
    !!endHere(c.fromLabel, c.fromComponentId) && !!endHere(c.toLabel, c.toComponentId);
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
      from: endHere(c.fromLabel, c.fromComponentId),
      to: endHere(c.toLabel, c.toComponentId),
    }))
    .filter((c): c is { conn: typeof c.conn; from: MavisElement; to: MavisElement } => !!c.from && !!c.to && c.from.id !== c.to.id);

  if (newShapes.length > 0) {
    const newIds = new Set(newShapes.map((s) => s.id));
    const positions = await computeLayout(
      newShapes.map((s) => ({ id: s.id, width: s.width, height: s.height })),
      connections
        .filter((c) => newIds.has(c.from.id) && newIds.has(c.to.id))
        .map((c) => ({ from: c.from.id, to: c.to.id, labelled: !!c.conn.label })),
      'LR',
    );

    // One new shape joined to one that's here: beside it, clear of the rest
    const alone = newShapes.length === 1 ? newShapes[0] : null;
    const partners = alone
      ? connections
          .filter((c) => c.from.id === alone.id || c.to.id === alone.id)
          .map((c) => (c.from.id === alone.id ? c.to : c.from))
          .filter((el) => !newIds.has(el.id))
      : [];
    const beside =
      alone && partners.length === 1
        ? spotBeside(
            partners[0],
            alone,
            existing.concat(
              Array.from(elements.values()).filter(
                (e) => e.diagramId === diagramId && !e.isDeleted && e.type === 'text',
              ),
            ),
            new Set([partners[0].id]),
          )
        : null;

    let originX: number;
    let originY: number;
    if (beside) {
      // (the cluster is this one shape, at 0,0 of its layout)
      originX = beside.x - positions.get(alone!.id)!.x;
      originY = beside.y - positions.get(alone!.id)!.y;
    } else if (existing.length > 0) {
      const maxX = Math.max(...existing.map((e) => e.x + e.width));
      // Line up with the existing shapes the new ones connect to, if any
      const anchors = connections
        .flatMap((c) => [c.from, c.to])
        .filter((el) => !newIds.has(el.id));
      const anchorY =
        anchors.length > 0
          ? anchors.reduce((sum, a) => sum + a.y + a.height / 2, 0) / anchors.length
          : Math.min(...existing.map((e) => e.y)) + 60;
      let clusterH = 0;
      for (const s of newShapes) clusterH = Math.max(clusterH, positions.get(s.id)!.y + s.height);
      originX = maxX + 160;
      originY = anchorY - clusterH / 2;
    } else {
      const at = getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
      let clusterW = 0;
      let clusterH = 0;
      for (const s of newShapes) {
        const p = positions.get(s.id)!;
        clusterW = Math.max(clusterW, p.x + s.width);
        clusterH = Math.max(clusterH, p.y + s.height);
      }
      originX = at.x - clusterW / 2;
      originY = at.y - clusterH / 2;
    }

    for (const s of newShapes) {
      const p = positions.get(s.id)!;
      s.x = Math.round(originX + p.x);
      s.y = Math.round(originY + p.y);
    }
    // Re-fit labels to the final positions
    for (const el of created) {
      if (el.type === 'text' && el.containerId) {
        const container = newShapes.find((s) => s.id === el.containerId);
        if (container) Object.assign(el, makeLabel(diagramId, container, el.text, el.fontSize), { id: el.id });
      }
    }
  }

  // ── Commit as one undo step ─────────────────────────────────────
  const result: ApplyResult = {
    added: newShapes.length,
    modified: 0,
    deleted: 0,
    connected: 0,
    recorded: 0,
    step: -1,
  };
  // Synchronous from here to the end of the batch: nothing else changes the
  // canvas meanwhile, so a failure can put it back exactly as it was
  const { elements: before, history, historyIndex } = useElementsStore.getState();
  store.beginHistoryBatch();
  try {
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const el of created) next.set(el.id, el);
      return { elements: next };
    });

    // Connections (existing shapes are updated through the store so their
    // back-references stay consistent)
    for (const { conn, from, to } of connections) {
      const fromNow = useElementsStore.getState().elements.get(from.id)!;
      const toNow = useElementsStore.getState().elements.get(to.id)!;
      const fromCopy = { ...fromNow, boundElements: [...fromNow.boundElements] };
      const toCopy = { ...toNow, boundElements: [...toNow.boundElements] };
      const arrow = connectElements(diagramId, fromCopy, toCopy);
      const toAdd: MavisElement[] = [arrow];
      if (conn.label) {
        const label = makeLabel(diagramId, arrow, conn.label, 16);
        arrow.boundElements = [{ id: label.id, type: 'text' }];
        toAdd.push(label);
      }
      useElementsStore.setState((prev) => {
        const next = new Map(prev.elements);
        for (const el of toAdd) next.set(el.id, el);
        next.set(fromCopy.id, { ...fromCopy, version: fromCopy.version + 1, updatedAt: Date.now() });
        next.set(toCopy.id, { ...toCopy, version: toCopy.version + 1, updatedAt: Date.now() });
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
        // Drawn as a pattern (or plain again), at least its own size, about its centre
        const asked = change.properties?.stencil;
        if (target.type === 'rectangle' && asked !== undefined) {
          const def = asked === null ? null : stencilById(asked);
          const now = (target as RectangleElement).stencil ?? null;
          if ((asked === null || def) && (def?.id ?? null) !== now) {
            const look = { stencil: def?.id ?? null, type: 'rectangle' };
            Object.assign(props, recolourFor(target, look));
            props.stencil = def?.id;
            if (def) {
              const width = Math.max(target.width, def.size.width);
              const height = Math.max(target.height, def.size.height);
              props.x = target.x - (width - target.width) / 2;
              props.y = target.y - (height - target.height) / 2;
              props.width = width;
              props.height = height;
            }
          }
        }
        if (Object.keys(props).length > 0) {
          useElementsStore.getState().updateElement(target.id, props as Partial<MavisElement>);
        }
        if (change.label) {
          if (target.type === 'portal') {
            useElementsStore.getState().updateElement(target.id, { label: change.label } as Partial<MavisElement>);
          } else {
            const labelRef = target.boundElements.find((b) => b.type === 'text');
            if (labelRef) {
              const { elements: now, updateElement } = useElementsStore.getState();
              const label = now.get(labelRef.id) as TextElement | undefined;
              // (The list under its name stays)
              const text = renamedLabel(label?.text ?? '', change.label);
              updateElement(labelRef.id, { text } as Partial<MavisElement>);
            }
          }
        }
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
  result.step = useElementsStore.getState().historyIndex;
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
