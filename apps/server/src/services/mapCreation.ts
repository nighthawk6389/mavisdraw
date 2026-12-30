import { nanoid } from 'nanoid';
import { and, asc, eq, gt, isNotNull } from 'drizzle-orm';
import type { Document } from '@hocuspocus/server';
import type { Diagram, MavisDrawScene } from '@mavisdraw/types';
import { remapScene } from '@mavisdraw/export/remap';
import { diagramTitle } from '@mavisdraw/llm';
import { db } from '../db/client.js';
import { diagrams, modelComponents, modelRelationships, projects, users } from '../db/schema.js';
import { getDiagramSummaries } from './diagramService.js';
import { loadProjectScene } from './projectService.js';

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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

interface NewMapInput {
  ownerId: string;
  name: string;
  workspaceId: string | null;
  scene: MavisDrawScene;
}

/** The rows of a new project holding `scene`: every id fresh, its top level the project's map. */
function newMap(input: NewMapInput, now: Date) {
  const projectId = nanoid();
  const rootDiagramId = nanoid();
  const fileRoot = input.scene.diagrams.find((d) => d.id === input.scene.rootDiagramId);
  const { diagrams: nested, elements } = remapScene(
    input.scene,
    { id: rootDiagramId, projectId, createdBy: input.ownerId },
    nanoid,
  );
  const row = (
    d: Pick<Diagram, 'id' | 'parentDiagramId' | 'parentPortalId' | 'title'> & Partial<Diagram>,
  ) => ({
    id: d.id,
    projectId,
    parentDiagramId: d.parentDiagramId,
    parentPortalId: d.parentPortalId,
    title: diagramTitle(d.title),
    elements: elements.filter((el) => el.diagramId === d.id),
    layers: d.layers?.length ? d.layers : DEFAULT_LAYERS,
    ...(d.renderMode ? { renderMode: d.renderMode } : {}),
    createdBy: input.ownerId,
    createdAt: now,
    updatedAt: now,
  });
  return {
    rootDiagramId,
    project: {
      id: projectId,
      name: input.name,
      ownerId: input.ownerId,
      workspaceId: input.workspaceId,
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    },
    diagrams: [
      // Its top level is called what the project is called (as a new project's is)
      row({
        ...fileRoot,
        id: rootDiagramId,
        parentDiagramId: null,
        parentPortalId: null,
        title: input.name,
      }),
      ...nested.map(row),
    ],
  };
}

async function insertMap(
  tx: Tx,
  map: ReturnType<typeof newMap>,
  extra: { createdByAgent?: string } = {},
) {
  await tx.insert(projects).values({ ...map.project, ...extra });
  await tx.insert(diagrams).values(map.diagrams);
  const [project] = await tx
    .update(projects)
    .set({ rootDiagramId: map.rootDiagramId })
    .where(eq(projects.id, map.project.id))
    .returning();
  return project;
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
  const now = new Date();
  const map = newMap(input, now);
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
    await insertMap(tx, map, { createdByAgent: input.agent.slice(0, 255) });
  });
  return { projectId: map.project.id, rootDiagramId: map.rootDiagramId };
}

/**
 * A copy of a project as it is now (open levels from their live rooms): the
 * whole map and what's written about its components, belonging to whoever
 * copies it. Not who it's shared with, its comments, versions, embed, tour
 * or linked repository: those are the original's.
 */
export async function duplicateProject(
  original: { id: string; name: string; rootDiagramId: string | null },
  copy: { ownerId: string; workspaceId: string | null },
  documents: Map<string, Document>,
) {
  const [scene, levels, components, relationships] = await Promise.all([
    loadProjectScene(original, documents),
    getDiagramSummaries(original.id),
    db.query.modelComponents.findMany({ where: eq(modelComponents.projectId, original.id) }),
    db.query.modelRelationships.findMany({ where: eq(modelRelationships.projectId, original.id) }),
  ]);
  const layersOf = new Map(levels.map((d) => [d.id, d.layers as Diagram['layers']]));
  // What's written about a component is found by its id, which a shape may
  // only have as its own: said outright, so the copy's shapes keep it
  const written = new Set([
    ...components.map((c) => c.id),
    ...relationships.flatMap((r) => [r.sourceId, r.targetId]),
  ]);
  const now = new Date();
  const map = newMap(
    {
      ...copy,
      name: `${original.name.slice(0, 248)} (copy)`,
      scene: {
        ...scene,
        diagrams: scene.diagrams.map((d) => ({ ...d, layers: layersOf.get(d.id) ?? [] })),
        elements: scene.elements
          .filter((el) => !el.isDeleted)
          .map((el) =>
            !el.componentId && written.has(el.id) ? { ...el, componentId: el.id } : el,
          ),
      },
    },
    now,
  );
  const mine = { projectId: map.project.id, updatedBy: copy.ownerId, updatedAt: now };
  return db.transaction(async (tx) => {
    const project = await insertMap(tx, map);
    if (components.length > 0) {
      await tx.insert(modelComponents).values(components.map((c) => ({ ...c, ...mine })));
    }
    if (relationships.length > 0) {
      await tx.insert(modelRelationships).values(relationships.map((r) => ({ ...r, ...mine })));
    }
    return project;
  });
}
