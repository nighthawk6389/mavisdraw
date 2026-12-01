import { nanoid } from 'nanoid';
import { eq } from 'drizzle-orm';
import type { Diagram, MavisDrawScene } from '@mavisdraw/types';
import { remapScene } from '@mavisdraw/export/remap';
import { db } from '../db/client.js';
import { diagrams, projects } from '../db/schema.js';

const DEFAULT_LAYERS = [
  { id: 'default', name: 'Default', isVisible: true, isLocked: false, opacity: 100, order: 0 },
];

/**
 * A new project holding a whole map (an agent's create_map): its top level
 * the project's map, its nested diagrams the project's, every id fresh, all
 * written at once so a half-made project is never seen. No room is open on
 * diagrams that didn't exist, so their contents are stored directly; the
 * first editor to open one seeds its live document from them.
 */
export async function createMapProject(input: {
  ownerId: string;
  name: string;
  workspaceId: string | null;
  scene: MavisDrawScene;
}): Promise<{ projectId: string; rootDiagramId: string }> {
  const projectId = nanoid();
  const rootDiagramId = nanoid();
  const now = new Date();
  const fileRoot = input.scene.diagrams.find((d) => d.id === input.scene.rootDiagramId);
  const { diagrams: nested, elements } = remapScene(
    input.scene,
    { id: rootDiagramId, projectId, createdBy: input.ownerId },
    nanoid,
  );
  const elementsOn = (diagramId: string) => elements.filter((el) => el.diagramId === diagramId);
  const row = (
    d: Pick<Diagram, 'id' | 'parentDiagramId' | 'parentPortalId' | 'title'> & Partial<Diagram>,
  ) => ({
    id: d.id,
    projectId,
    parentDiagramId: d.parentDiagramId,
    parentPortalId: d.parentPortalId,
    title: d.title.slice(0, 255),
    elements: elementsOn(d.id),
    layers: d.layers?.length ? d.layers : DEFAULT_LAYERS,
    ...(d.renderMode ? { renderMode: d.renderMode } : {}),
    createdBy: input.ownerId,
    createdAt: now,
    updatedAt: now,
  });

  await db.transaction(async (tx) => {
    await tx.insert(projects).values({
      id: projectId,
      name: input.name,
      ownerId: input.ownerId,
      workspaceId: input.workspaceId,
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    });
    // Its top level is called what the project is called (as a new project's is)
    await tx.insert(diagrams).values(
      row({
        ...fileRoot,
        id: rootDiagramId,
        parentDiagramId: null,
        parentPortalId: null,
        title: input.name,
      }),
    );
    if (nested.length > 0) await tx.insert(diagrams).values(nested.map(row));
    await tx.update(projects).set({ rootDiagramId }).where(eq(projects.id, projectId));
  });
  return { projectId, rootDiagramId };
}
