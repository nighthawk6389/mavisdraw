import type { FastifyInstance } from 'fastify';
import { getDiagramIds } from '../services/diagramService.js';
import { signalDocument } from './hocuspocus.js';

/** Hundreds of levels created one after the other make one signal every so often. */
const GATHER_MS = 150;
const waiting = new Map<string, Set<string>>();

/**
 * Nudge everyone on a project, whichever of its diagrams they have open, that
 * something about all of it changed (its model, its levels), so they refetch
 * that. Nobody waits for it, and it never fails what it's called after.
 */
export function signalProject(app: FastifyInstance, projectId: string, keys: string[]): void {
  const gathered = waiting.get(projectId);
  if (gathered) {
    for (const key of keys) gathered.add(key);
    return;
  }
  const all = new Set(keys);
  waiting.set(projectId, all);
  setTimeout(() => {
    waiting.delete(projectId);
    // (Only rooms somebody has open: with none, there's nobody to tell)
    if (app.hocuspocus.documents.size === 0) return;
    getDiagramIds(projectId)
      .then((list) => {
        for (const d of list) for (const key of all) signalDocument(app.hocuspocus, d.id, key);
      })
      .catch((err) => app.log.error(err, 'Failed to signal project change'));
  }, GATHER_MS).unref();
}
