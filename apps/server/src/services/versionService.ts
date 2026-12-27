import { and, count, eq, inArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { diagrams, diagramSnapshots } from '../db/schema.js';
import { replaceElements, readLiveElements, type ElementJSON } from '../ws/ydocElements.js';
import { changeDiagramElements, openRoom, type Rooms } from './diagramContents.js';
import { createSnapshot, getDiagramElements, updateDiagram } from './diagramService.js';

/**
 * Versions of a diagram together with the levels nested in it. A level on its
 * own is half a map: bringing back only the top one leaves the systems inside
 * it as they are now. So a version someone saves, and the backup a restore
 * takes, cover every level from there down, as snapshots sharing a set id.
 */

type Snapshot = typeof diagramSnapshots.$inferSelect;

/** The diagrams nested in this one, at any depth (not itself), outer ones first. */
export async function levelsUnder(diagramId: string): Promise<{ id: string; title: string }[]> {
  const found = new Map<string, string>();
  for (let parents = [diagramId]; parents.length > 0;) {
    const children = await db
      .select({ id: diagrams.id, title: diagrams.title })
      .from(diagrams)
      .where(inArray(diagrams.parentDiagramId, parents));
    const fresh = children.filter((c) => c.id !== diagramId && !found.has(c.id));
    for (const c of fresh) found.set(c.id, c.title);
    parents = fresh.map((c) => c.id);
  }
  return Array.from(found, ([id, title]) => ({ id, title }));
}

/** A diagram's elements now: what its room holds, or what's stored. */
async function elementsNow(rooms: Rooms, diagramId: string): Promise<unknown[]> {
  const live = await openRoom(rooms, diagramId);
  return live ? readLiveElements(live) : getDiagramElements(diagramId);
}

/** The diagrams the shapes in these elements open. */
export function opensInto(elements: unknown[]): string[] {
  return elements.flatMap((el) => {
    const { type, isDeleted, targetDiagramId } = el as Record<string, unknown>;
    return type === 'portal' && !isDeleted && typeof targetDiagramId === 'string'
      ? [targetDiagramId]
      : [];
  });
}

/**
 * Save a named version of a diagram and of every level nested in it that a
 * shape still opens (a deleted component's level stays in the project, so
 * that undoing the delete brings it back), and of any others in `also`.
 */
export async function saveVersionWithLevels(
  rooms: Rooms,
  diagramId: string,
  userId: string,
  label?: string,
  also: string[] = [],
): Promise<Snapshot> {
  const nested = new Set((await levelsUnder(diagramId)).map((l) => l.id));
  const setId = nested.size > 0 ? nanoid() : undefined;
  const save = (id: string, elements: unknown[]) =>
    createSnapshot(id, userId, 'manual', label, elements, setId);

  const own = await elementsNow(rooms, diagramId);
  const saved = new Set([diagramId]);
  const queue = [...opensInto(own), ...also];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (saved.has(id) || !nested.has(id)) continue;
    saved.add(id);
    const elements = await elementsNow(rooms, id);
    await save(id, elements);
    queue.push(...opensInto(elements));
  }
  // Last: once the diagram's own version is there, so is the rest
  return save(diagramId, own);
}

/** The versions of nested levels saved with this one: of those still nested in its diagram. */
export async function versionLevels(
  snapshot: Pick<Snapshot, 'diagramId' | 'setId'>,
): Promise<{ id: string; diagramId: string; title: string }[]> {
  if (!snapshot.setId) return [];
  const under = new Map(
    (await levelsUnder(snapshot.diagramId)).map((l) => [l.id, l.title] as const),
  );
  if (under.size === 0) return [];
  const rows = await db
    .select({
      id: diagramSnapshots.id,
      diagramId: diagramSnapshots.diagramId,
      appState: diagramSnapshots.appState,
    })
    .from(diagramSnapshots)
    .where(
      and(
        eq(diagramSnapshots.setId, snapshot.setId),
        inArray(diagramSnapshots.diagramId, Array.from(under.keys())),
      ),
    );
  const byDiagram = new Map(rows.map((r) => [r.diagramId, r]));
  return Array.from(under).flatMap(([id, title]) => {
    const row = byDiagram.get(id);
    if (!row) return [];
    // Called what it was then
    const then = (row.appState as { title?: unknown } | null)?.title;
    return [{ id: row.id, diagramId: id, title: typeof then === 'string' ? then : title }];
  });
}

/** How many nested levels each of these versions of a diagram holds, by set id. */
export async function countVersionLevels(
  diagramId: string,
  snapshots: Pick<Snapshot, 'setId'>[],
): Promise<Map<string, number>> {
  const sets = snapshots.flatMap((s) => (s.setId ? [s.setId] : []));
  if (sets.length === 0) return new Map();
  const levels = await levelsUnder(diagramId);
  if (levels.length === 0) return new Map();
  const rows = await db
    .select({ setId: diagramSnapshots.setId, levels: count() })
    .from(diagramSnapshots)
    .where(
      and(
        inArray(diagramSnapshots.setId, sets),
        inArray(
          diagramSnapshots.diagramId,
          levels.map((l) => l.id),
        ),
      ),
    )
    .groupBy(diagramSnapshots.setId);
  return new Map(rows.map((r) => [r.setId!, r.levels]));
}

/**
 * Put a diagram back to a version, with the nested levels saved with it
 * (unless `nested` is false). What was there is saved first, as a version of
 * its own, so a restore can be undone. Returns the diagrams that changed, the
 * asked for one first, or null if it's gone.
 */
export async function restoreVersion(
  rooms: Rooms,
  snapshot: Snapshot,
  userId: string,
  { nested = true }: { nested?: boolean } = {},
): Promise<string[] | null> {
  const levels = nested ? await versionLevels(snapshot) : [];
  // Kept as a named version (automatic ones get pruned)
  const backup = `Before restoring “${snapshot.label ?? `version ${snapshot.version}`}”`.slice(
    0,
    255,
  );
  if (levels.length > 0) {
    await saveVersionWithLevels(
      rooms,
      snapshot.diagramId,
      userId,
      backup,
      levels.map((l) => l.diagramId),
    );
  } else {
    const elements = await elementsNow(rooms, snapshot.diagramId);
    await createSnapshot(snapshot.diagramId, userId, 'manual', backup, elements);
  }

  const putBack = async (version: Snapshot, isLevel: boolean) => {
    // In a live room everyone connected sees it at once. Otherwise it goes
    // through the stored CRDT state: what the version doesn't have is
    // deleted there, so a tab with an older copy can't bring it back.
    const restored = await changeDiagramElements(rooms, version.diagramId, (doc) =>
      replaceElements(doc, version.elements as ElementJSON[]),
    );
    if (!restored) return null;
    const appState = version.appState as Record<string, unknown>;
    await updateDiagram(version.diagramId, {
      viewBackgroundColor: appState.viewBackgroundColor as string | undefined,
      gridEnabled: appState.gridEnabled as boolean | undefined,
      gridSize: appState.gridSize as number | undefined,
      renderMode: appState.renderMode as string | undefined,
      layers: appState.layers as unknown[] | undefined,
      // A level is called what the shape that opens it is, which came back
      // too. The diagram itself keeps its name: the shape that opens it is
      // on the level above, and that isn't touched
      ...(isLevel && typeof appState.title === 'string' ? { title: appState.title } : {}),
    });
    return restored;
  };

  const changed: string[] = [];
  for (const level of levels) {
    // One at a time: a version can be large
    const version = await db.query.diagramSnapshots.findFirst({
      where: eq(diagramSnapshots.id, level.id),
    });
    if (version && (await putBack(version, true))) changed.push(level.diagramId);
  }
  const restored = await putBack(snapshot, false);
  if (!restored) return null;
  await createSnapshot(
    snapshot.diagramId,
    userId,
    'auto',
    `Restored from version ${snapshot.version}`,
    restored.live ? readLiveElements(restored.live) : undefined,
  );
  return [snapshot.diagramId, ...changed];
}
