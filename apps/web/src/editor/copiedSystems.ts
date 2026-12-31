import { nanoid } from 'nanoid';
import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';
import { componentKeyOf } from '@mavisdraw/llm';
import { remapScene } from '@mavisdraw/export/remap';
import {
  catchUp,
  forgetNewDiagram,
  isUpToDate,
  refreshDiagramList,
  registerNewDiagram,
} from '../services/diagramSync';
import { levelsUnder, type CopiedLevels } from '../stores/copiedLevels';
import { useDiagramStore } from '../stores/diagramStore';
import {
  onceSettled,
  onSystemsCopied,
  useElementsStore,
  withoutHistory,
  type ClipboardEnvelope,
  type CopiedSystems,
} from '../stores/elementsStore';
import { toast } from '../stores/toastStore';

/**
 * A copied nested system is a new one, with a copy of all that's in it, at
 * every level. Its parts are new components too. What lives elsewhere on the
 * map and is only shown or opened in there (a database several systems use,
 * a neighbour) stays the one it is.
 */

const systemInto = (id: string) =>
  ({ id: '', type: 'portal', label: '', targetDiagramId: id }) as PortalElement;

/**
 * The levels under these diagrams (themselves too) nobody has opened yet, or
 * that a teammate has changed since: fetched.
 */
async function loadLevelsUnder(ids: string[]): Promise<void> {
  await refreshDiagramList();
  const taken = new Set<string>();
  for (;;) {
    const next = levelsBelow(ids).filter((d) => !taken.has(d.id) && !isUpToDate(d.id));
    if (next.length === 0) return;
    await Promise.all(next.map((d) => catchUp(d.id)));
    for (const d of next) taken.add(d.id);
  }
}

const levelsBelow = (ids: string[]): Diagram[] =>
  levelsUnder(
    ids.map(systemInto),
    useDiagramStore.getState().diagrams,
    useElementsStore.getState().elements,
  ).diagrams;

const allLoaded = (ids: string[]) => levelsBelow(ids).every((d) => isUpToDate(d.id));

/**
 * What's in these systems of the project (by the diagrams they open), and
 * which of the parts shown there are elsewhere on the map too. A system in
 * them is part of them where its diagram is under theirs; otherwise it lives
 * somewhere else, and isn't gone into.
 */
export function insideOf(
  ids: string[],
  diagrams: ReadonlyMap<string, Diagram>,
  elements: Map<string, MavisElement>,
): CopiedLevels & { shared: ReadonlySet<string> } {
  const livesInside = (id: string): boolean => {
    const seen = new Set<string>();
    for (let at: string | null | undefined = id; at && !seen.has(at);) {
      if (ids.includes(at)) return true;
      seen.add(at);
      at = diagrams.get(at)?.parentDiagramId;
    }
    return false;
  };
  const inside = levelsUnder(ids.map(systemInto), diagrams, elements, (el) =>
    livesInside(el.targetDiagramId),
  );
  const levels = new Set(inside.diagrams.map((d) => d.id));
  const elsewhere = new Set<string>();
  for (const el of elements.values()) {
    const key = levels.has(el.diagramId) ? null : componentKeyOf(el, elements);
    if (key) elsewhere.add(key);
  }
  const shared = new Set<string>();
  const parts = new Set<string>();
  for (const el of inside.elements) {
    const key = componentKeyOf(el, elements);
    if (!key) continue;
    // (One that isn't gone into still opens what it did: it's still that one)
    if (el.type === 'portal') (levels.has(el.targetDiagramId) ? parts : shared).add(key);
    else if (elsewhere.has(key)) shared.add(key);
  }
  // (A part of them is that wherever its neighbours show it)
  for (const key of parts) shared.delete(key);
  return { ...inside, shared };
}

/** Where the copies go, among the diagrams they're copied from. */
const HERE = 'where-the-copies-go';

/** The levels copied, each in one of the others or where the copies go. */
function placed({ diagrams, elements }: CopiedLevels, tops: ReadonlySet<string>): Diagram[] {
  const copied = new Set(diagrams.map((d) => d.id));
  return diagrams.map((d) => {
    if (d.parentDiagramId && copied.has(d.parentDiagramId)) return d;
    if (tops.has(d.id)) return { ...d, parentDiagramId: HERE, parentPortalId: null };
    // One that lives elsewhere in the project it's from: where it's opened from
    const door = elements.find((el) => el.type === 'portal' && el.targetDiagramId === d.id);
    const parentDiagramId = door?.diagramId ?? HERE;
    return { ...d, parentDiagramId, parentPortalId: door?.id ?? null };
  });
}

/** Give new systems a copy of what's in those they were copied from. */
function fill({ systems, components, pasted, levels }: CopiedSystems, record: boolean): void {
  const store = useElementsStore.getState();
  const { diagrams } = useDiagramStore.getState();
  // (Gone, or opened and given a level of its own, while the contents loaded)
  const empty = systems.filter(({ id }) => {
    const card = store.elements.get(id);
    return card?.type === 'portal' && !card.isDeleted && !card.targetDiagramId;
  });
  const here = diagrams.get(store.elements.get(empty[0]?.id)?.diagramId ?? '');
  if (!here) return;
  const tops = new Set(empty.map(({ of }) => of));
  const within = empty.every(({ of }) => diagrams.has(of));
  const before = new Map(store.elements);
  for (const id of pasted) before.delete(id);
  const inside: (CopiedLevels & { shared?: ReadonlySet<string> }) | undefined = within
    ? insideOf([...tops], diagrams, before)
    : levels;
  if (!inside || inside.diagrams.length === 0) return;

  const byId = within ? store.elements : new Map(inside.elements.map((el) => [el.id, el]));
  const from = placed(inside, tops);
  const copy = remapScene(
    {
      diagrams: [{ ...here, id: HERE, parentDiagramId: null }, ...from],
      elements: inside.elements,
      rootDiagramId: HERE,
    },
    here,
    nanoid,
    {
      fresh: true,
      within,
      known: (el) => {
        const key = componentKeyOf(el, byId);
        return key && (components.get(key) ?? (inside.shared?.has(key) ? key : null));
      },
    },
  );
  // (In the order they were given)
  const copyOf = new Map(from.map((d, i) => [d.id, copy.diagrams[i]]));
  const cards = empty.flatMap(({ id, of }) => {
    const level = copyOf.get(of);
    return level ? [{ card: store.elements.get(id) as PortalElement, level }] : [];
  });
  for (const { card, level } of cards) {
    if (level.parentDiagramId !== here.id || level.parentPortalId) continue;
    level.parentPortalId = card.id;
    level.title = card.label || level.title;
  }

  useDiagramStore.setState((prev) => {
    const next = new Map(prev.diagrams);
    for (const d of copy.diagrams) next.set(d.id, d);
    return { diagrams: next };
  });
  const put = () =>
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const el of copy.elements) next.set(el.id, el);
      for (const { card, level } of cards) {
        const now = next.get(card.id) as PortalElement;
        next.set(card.id, { ...now, targetDiagramId: level.id, version: now.version + 1 });
      }
      return { elements: next };
    });
  if (record) store.amendLastHistoryEntry(put);
  else withoutHistory(put);

  onceSettled(() => {
    const { elements, discardElements } = useElementsStore.getState();
    if (cards.some(({ card }) => elements.has(card.id))) {
      for (const d of copy.diagrams) registerNewDiagram(d);
      return;
    }
    // An Alt-drag that was called off: the copies it made are gone, and this goes with them
    discardElements(copy.elements.map((el) => el.id));
    for (const { id } of copy.diagrams.reverse()) {
      useDiagramStore.getState().deleteDiagram(id);
      void forgetNewDiagram(id);
    }
  });
}

export async function fillCopiedSystems(copies: CopiedSystems): Promise<void> {
  const ids = copies.systems.map(({ of }) => of);
  const { diagrams } = useDiagramStore.getState();
  if (!ids.every((id) => diagrams.has(id)) || allLoaded(ids)) {
    fill(copies, true);
    return;
  }
  // Part of the paste's undo step, unless something else has been done by then
  const { markHistory } = useElementsStore.getState();
  const step = markHistory();
  try {
    await loadLevelsUnder(ids);
  } catch {
    toast('Couldn’t copy what’s inside: it didn’t load', 'error');
    return;
  }
  fill(copies, useElementsStore.getState().markHistory() === step);
}

/** How long after a copy the clipboard is still taken to hold it. */
const JUST_COPIED = 4000;

/**
 * A copy of systems with levels this tab doesn't have (as they are now): once
 * those have loaded, they're in it too, for pasting in another project.
 */
export async function completeCopy(envelope: ClipboardEnvelope): Promise<void> {
  const into = envelope.elements.flatMap((el) =>
    el.type === 'portal' && el.targetDiagramId ? [el.targetDiagramId] : [],
  );
  if (allLoaded(into)) return;
  const copied = useElementsStore.getState().clipboard;
  const at = performance.now();
  try {
    await loadLevelsUnder(into);
  } catch {
    return; // (Offline: with what's here)
  }
  const { clipboard, elements } = useElementsStore.getState();
  if (!copied || clipboard !== copied) return;
  const levels = levelsUnder(envelope.elements, useDiagramStore.getState().diagrams, elements);
  useElementsStore.setState({ clipboard: { ...copied, levels } });
  if (performance.now() - at > JUST_COPIED) return;
  await navigator.clipboard
    ?.writeText(JSON.stringify({ ...envelope, levels }))
    .catch(() => undefined);
}

/** Copied systems have their contents while the editor is open. */
export const installCopiedSystems = (): (() => void) =>
  onSystemsCopied((copies) => void fillCopiedSystems(copies));
