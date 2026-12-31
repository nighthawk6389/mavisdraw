import { nanoid } from 'nanoid';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  diagrams,
  diagramSnapshots,
  projects,
  projectPermissions,
  workspaceMembers,
} from '../db/schema.js';
import type { PermissionRole, WorkspaceRole } from '../db/schema.js';

export interface CreateDiagramInput {
  /** Client-chosen id (validated by the route); generated when omitted. */
  id?: string;
  projectId: string;
  parentDiagramId?: string | null;
  parentPortalId?: string | null;
  title?: string;
  userId: string;
}

export interface UpdateDiagramInput {
  title?: string;
  elements?: unknown[];
  viewBackgroundColor?: string;
  gridEnabled?: boolean;
  gridSize?: number;
  renderMode?: string;
  layers?: unknown[];
  yjsState?: string | null;
  parentDiagramId?: string;
  parentPortalId?: string | null;
}

export async function createDiagram(input: CreateDiagramInput) {
  const id = input.id ?? nanoid();
  const now = new Date();

  const [diagram] = await db
    .insert(diagrams)
    .values({
      id,
      projectId: input.projectId,
      parentDiagramId: input.parentDiagramId ?? null,
      parentPortalId: input.parentPortalId ?? null,
      title: input.title ?? 'Untitled Diagram',
      elements: [],
      layers: [
        {
          id: nanoid(),
          name: 'Layer 1',
          isVisible: true,
          isLocked: false,
          opacity: 100,
          order: 0,
        },
      ],
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return diagram;
}

/**
 * A diagram's row, without its CRDT state: that grows with every edit ever
 * made (tombstones included) and only a live room starting needs it.
 */
export async function getDiagram(id: string) {
  return db.query.diagrams.findFirst({
    where: eq(diagrams.id, id),
    columns: { yjsState: false },
  });
}

/** The whole row, CRDT state included: for a live room starting from it. */
export async function getDiagramWithState(id: string) {
  return db.query.diagrams.findFirst({ where: eq(diagrams.id, id) });
}

/** A diagram without its contents: enough to check access, title it or cache it. */
export async function getDiagramMeta(id: string) {
  return db.query.diagrams.findFirst({
    where: eq(diagrams.id, id),
    columns: { elements: false, yjsState: false },
  });
}

/** Just a diagram's stored elements. */
export async function getDiagramElements(id: string): Promise<unknown[]> {
  const row = await db.query.diagrams.findFirst({
    where: eq(diagrams.id, id),
    columns: { elements: true },
  });
  return (row?.elements as unknown[] | undefined) ?? [];
}

/** The stored elements of some of a project's diagrams, together. */
export async function getElementsOf(projectId: string, ids: string[]): Promise<unknown[]> {
  if (ids.length === 0) return [];
  const rows = await db.query.diagrams.findMany({
    where: and(eq(diagrams.projectId, projectId), inArray(diagrams.id, ids)),
    columns: { elements: true },
  });
  return rows.flatMap((row) => (row.elements as unknown[] | null) ?? []);
}

/** Every diagram of a project with its elements (not its CRDT state). */
export async function getDiagramsByProject(projectId: string) {
  return db.query.diagrams.findMany({
    where: eq(diagrams.projectId, projectId),
    columns: { yjsState: false },
  });
}

/**
 * The project's diagram hierarchy without contents: elements and the CRDT
 * state can be megabytes per diagram and are loaded per diagram on open.
 */
/** Just the ids (e.g. to signal a project's rooms): never the contents. */
export async function getDiagramIds(projectId: string): Promise<Array<{ id: string }>> {
  return db.query.diagrams.findMany({
    where: eq(diagrams.projectId, projectId),
    columns: { id: true },
  });
}

export async function getDiagramSummaries(projectId: string) {
  return db.query.diagrams.findMany({
    where: eq(diagrams.projectId, projectId),
    columns: { elements: false, yjsState: false },
  });
}

export async function updateDiagram(id: string, updates: UpdateDiagramInput) {
  const [diagram] = await db
    .update(diagrams)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(eq(diagrams.id, id))
    .returning();

  return diagram;
}

/**
 * Whether a nested diagram can go in another: one of its project, that isn't
 * in it. (The project's own diagram is in no other.)
 */
export async function canMoveTo(
  diagram: { id: string; projectId: string; parentDiagramId: string | null },
  parentId: string,
): Promise<boolean> {
  if (!diagram.parentDiagramId) return false;
  const rows = await db.query.diagrams.findMany({
    where: eq(diagrams.projectId, diagram.projectId),
    columns: { id: true, parentDiagramId: true },
  });
  const parentOf = new Map(rows.map((d) => [d.id, d.parentDiagramId]));
  const above = new Set<string>();
  for (let at: string | null | undefined = parentId; at; at = parentOf.get(at)) {
    if (at === diagram.id || above.has(at) || !parentOf.has(at)) return false;
    above.add(at);
  }
  return true;
}

/**
 * Delete a diagram and every level nested in it (their contents, versions and
 * comments go with them): a nested level means nothing without the one it's
 * in. Comments on shapes that were moved off them stay, on the shapes.
 * Returns how many diagrams were deleted.
 */
export async function deleteDiagram(id: string): Promise<number> {
  return db.transaction(async (tx) => {
    const doomed = [id];
    for (let level = [id]; level.length > 0; ) {
      const children = await tx
        .select({ id: diagrams.id })
        .from(diagrams)
        .where(inArray(diagrams.parentDiagramId, level));
      level = children.map((c) => c.id).filter((c) => !doomed.includes(c));
      doomed.push(...level);
    }
    await commentsToMovedShapes(tx, doomed);
    await tx.delete(diagrams).where(inArray(diagrams.id, doomed));
    return doomed.length;
  });
}

/**
 * A shape that went to another diagram is a new one there, which remembers the
 * ids it had (`was`): put the comments on it there, before the diagram it came
 * from goes with those still on it.
 */
async function commentsToMovedShapes(tx: Pick<typeof db, 'execute'>, from: string[]) {
  const leaving = sql.join(
    from.map((id) => sql`${id}`),
    sql`, `,
  );
  await tx.execute(sql`
    UPDATE comment_threads AS thread
    SET diagram_id = moved.diagram_id, element_id = moved.element_id
    FROM (
      SELECT d.id AS diagram_id, d.project_id, el ->> 'id' AS element_id, el -> 'was' AS was
      FROM diagrams AS d,
        jsonb_array_elements(
          CASE WHEN jsonb_typeof(d.elements) = 'array' THEN d.elements ELSE '[]' END
        ) AS el
      WHERE d.project_id IN (SELECT project_id FROM diagrams WHERE id IN (${leaving}))
        AND d.id NOT IN (${leaving})
        AND el ? 'was'
        AND el ->> 'isDeleted' IS DISTINCT FROM 'true'
    ) AS moved
    WHERE thread.diagram_id IN (${leaving})
      AND thread.project_id = moved.project_id
      AND moved.was ? thread.element_id
  `);
}

export async function createSnapshot(
  diagramId: string,
  userId: string,
  trigger: 'auto' | 'manual' = 'auto',
  label?: string,
  /** Live elements (from an open collaboration document), if fresher than the DB. */
  liveElements?: unknown[],
  /** The versions saved with it, of the levels round it (see versionService). */
  setId?: string,
) {
  const diagram = await getDiagram(diagramId);
  if (!diagram) throw new Error('Diagram not found');

  // Version numbers are max+1 per diagram (unique). Two people saving a
  // version at the same moment race for the same number: retry, don't 500.
  let snapshot: typeof diagramSnapshots.$inferSelect | undefined;
  for (let attempt = 0; !snapshot; attempt++) {
    const latestSnapshot = await db.query.diagramSnapshots.findFirst({
      where: eq(diagramSnapshots.diagramId, diagramId),
      orderBy: [desc(diagramSnapshots.version)],
      columns: { version: true },
    });
    try {
      [snapshot] = await db
        .insert(diagramSnapshots)
        .values({
          id: nanoid(),
          diagramId,
          version: (latestSnapshot?.version ?? 0) + 1,
          elements: liveElements ?? diagram.elements,
          appState: {
            title: diagram.title,
            viewBackgroundColor: diagram.viewBackgroundColor,
            gridEnabled: diagram.gridEnabled,
            gridSize: diagram.gridSize,
            renderMode: diagram.renderMode,
            layers: diagram.layers,
          },
          createdBy: userId,
          trigger,
          label: label ?? null,
          setId: setId ?? null,
        })
        .returning();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== '23505' || attempt >= 4) throw err;
    }
  }

  // Keep the history useful: automatic snapshots are capped per diagram
  if (trigger === 'auto') await pruneAutoSnapshots(diagramId);

  return snapshot;
}

export async function getSnapshots(diagramId: string, limit = 50, offset = 0) {
  return db.query.diagramSnapshots.findMany({
    where: eq(diagramSnapshots.diagramId, diagramId),
    orderBy: [desc(diagramSnapshots.version)],
    limit,
    offset,
  });
}

export async function getSnapshot(snapshotId: string) {
  return db.query.diagramSnapshots.findFirst({
    where: eq(diagramSnapshots.id, snapshotId),
  });
}

export type ProjectAccess = PermissionRole | 'owner';

const RANK: Record<ProjectAccess, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

/** What a workspace role means for the workspace's projects. */
export function accessFromWorkspace(role: WorkspaceRole | null | undefined): PermissionRole | null {
  if (!role) return null;
  return role === 'member' ? 'editor' : 'admin';
}

/**
 * Someone's effective role in a project: the owner; otherwise the highest of
 * their direct share and what their workspace membership grants; otherwise
 * viewer for a public project.
 */
export function combineAccess(input: {
  isOwner: boolean;
  projectRole: PermissionRole | null | undefined;
  workspaceRole: WorkspaceRole | null | undefined;
  isPublic: boolean;
}): ProjectAccess | null {
  if (input.isOwner) return 'owner';
  const candidates = [input.projectRole ?? null, accessFromWorkspace(input.workspaceRole)].filter(
    (r): r is PermissionRole => r !== null,
  );
  if (candidates.length > 0) {
    return candidates.reduce((best, r) => (RANK[r] > RANK[best] ? r : best));
  }
  return input.isPublic ? 'viewer' : null;
}

export async function checkProjectAccess(
  projectId: string,
  userId: string,
): Promise<ProjectAccess | null> {
  const project = await db.query.projects.findFirst({
    where: eq(projects.id, projectId),
  });

  if (!project) return null;
  if (project.ownerId === userId) return 'owner';

  const permission = await db.query.projectPermissions.findFirst({
    where: and(
      eq(projectPermissions.projectId, projectId),
      eq(projectPermissions.userId, userId),
    ),
  });
  const membership = project.workspaceId
    ? await db.query.workspaceMembers.findFirst({
        where: and(
          eq(workspaceMembers.workspaceId, project.workspaceId),
          eq(workspaceMembers.userId, userId),
        ),
      })
    : undefined;

  return combineAccess({
    isOwner: false,
    projectRole: permission?.role,
    workspaceRole: membership?.role,
    isPublic: project.isPublic,
  });
}

const MAX_AUTO_SNAPSHOTS = 50;

async function pruneAutoSnapshots(diagramId: string): Promise<void> {
  const autos = await db.query.diagramSnapshots.findMany({
    where: and(eq(diagramSnapshots.diagramId, diagramId), eq(diagramSnapshots.trigger, 'auto')),
    orderBy: [desc(diagramSnapshots.version)],
    columns: { id: true },
  });
  const stale = autos.slice(MAX_AUTO_SNAPSHOTS).map((s) => s.id);
  if (stale.length > 0) await db.delete(diagramSnapshots).where(inArray(diagramSnapshots.id, stale));
}
