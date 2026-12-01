import { nanoid } from 'nanoid';
import { and, asc, eq, gt, isNotNull } from 'drizzle-orm';
import type { Diagram, MavisDrawScene } from '@mavisdraw/types';
import { remapScene } from '@mavisdraw/export/remap';
import { db } from '../db/client.js';
import { diagrams, projects, users } from '../db/schema.js';

const DEFAULT_LAYERS = [
  { id: 'default', name: 'Default', isVisible: true, isLocked: false, opacity: 100, order: 0 },
];

/** How many maps a person's coding agents may create in a day, all together. */
export const AGENT_MAPS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A person's agents have created as many maps as a day allows. */
export class AgentMapLimitError extends Error {
  /** The message is meant for the agent, to pass on. */
  readonly userFacing = true;
  constructor(readonly nextAt: Date) {
    super(
      `Your coding agents have created ${AGENT_MAPS_PER_DAY} maps in the last 24 hours, the most allowed in a day. ` +
        `The next can be created after ${nextAt.toISOString().slice(0, 16).replace('T', ' ')} UTC. ` +
        'Until then, write the map to a file for the person to import in MavisDraw (Import, Ctrl/⌘+O), or propose changes to a map that exists (propose_map).',
    );
  }
}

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
  /** The agent creating it (its token's name): counted against the daily limit. */
  agent: string;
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
    // One at a time per person, so two at once can't both take the last one
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.ownerId)).for('update');
    const today = await tx
      .select({ createdAt: projects.createdAt })
      .from(projects)
      .where(
        and(
          eq(projects.ownerId, input.ownerId),
          isNotNull(projects.createdByAgent),
          gt(projects.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      )
      .orderBy(asc(projects.createdAt));
    if (today.length >= AGENT_MAPS_PER_DAY) {
      // A day after the one that has to drop out of the window first
      const oldest = today[today.length - AGENT_MAPS_PER_DAY];
      throw new AgentMapLimitError(new Date(oldest.createdAt.getTime() + DAY_MS));
    }
    await tx.insert(projects).values({
      id: projectId,
      name: input.name,
      ownerId: input.ownerId,
      workspaceId: input.workspaceId,
      isPublic: false,
      createdByAgent: input.agent.slice(0, 255),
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
