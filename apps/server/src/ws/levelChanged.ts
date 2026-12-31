import type { Hocuspocus } from '@hocuspocus/server';

/** Read by the editor (stores/collaborationStore.ts). */
export const LEVEL_MESSAGE = 'mavisdraw:level';

/** A diagram as it has just been stored. */
interface StoredLevel {
  id: string;
  projectId: string;
  updatedAt: Date;
  elements: unknown;
}

/** The diagrams its nested systems open: someone in one of them may not be on the map any more. */
function opens(elements: unknown): string[] {
  const levels = new Set<string>();
  for (const el of Array.isArray(elements) ? elements : []) {
    const { type, targetDiagramId, isDeleted } = (el ?? {}) as Record<string, unknown>;
    if (type === 'portal' && !isDeleted && typeof targetDiagramId === 'string') {
      levels.add(targetDiagramId);
    }
  }
  return Array.from(levels);
}

/**
 * Tell everyone on a project, whichever of its diagrams they have open, that
 * what's on this one changed: its own room tells only those in it, and the
 * others may show it on a card, copy it or export it. A stateless message, as
 * only the server can send, and nothing is stored in the rooms for it.
 */
export function levelChanged(server: Pick<Hocuspocus, 'documents'>, diagram: StoredLevel): void {
  if (server.documents.size === 0) return;
  const { id, projectId, updatedAt, elements } = diagram;
  const message = JSON.stringify({
    type: LEVEL_MESSAGE,
    id,
    updatedAt: updatedAt.toISOString(),
    opens: opens(elements),
  });
  server.documents.forEach((room) => {
    for (const { connection } of room.connections.values()) {
      const user = (connection.context as { user?: { projectId?: string } } | null)?.user;
      if (user?.projectId !== projectId) continue;
      room.broadcastStateless(message);
      return;
    }
  });
}
