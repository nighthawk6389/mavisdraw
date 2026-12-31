import { Hocuspocus, type Document } from '@hocuspocus/server';
import { verifyAccessToken } from '../services/authService.js';
import {
  getDiagramMeta,
  getDiagramWithState,
  updateDiagram,
  checkProjectAccess,
} from '../services/diagramService.js';
import { withDiagramLock } from '../services/diagramLock.js';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { levelChanged } from './levelChanged.js';
import { trackPresence } from './presence.js';
import type * as Y from 'yjs';
import {
  applyState,
  encodeState,
  readLiveElements,
  seedElements,
  type ElementJSON,
} from './ydocElements.js';

export const DOCUMENT_PREFIX = 'diagram:';

export function documentNameFor(diagramId: string): string {
  return `${DOCUMENT_PREFIX}${diagramId}`;
}

/**
 * The live room for a diagram, if one is open and has finished loading. A
 * room is registered before its stored state is loaded into it: until then
 * it's empty, and the database row is what it will hold, so readers use that.
 */
export function loadedRoom(
  documents: Map<string, Document>,
  diagramId: string,
): Document | undefined {
  const doc = documents.get(documentNameFor(diagramId));
  return doc && !doc.isLoading ? doc : undefined;
}

/** Per-socket state shared with onAuthenticate through the connection context. */
export interface SocketGate {
  authenticated: boolean;
  /** Called once, when a document on the socket first authenticates. */
  onAuthenticated?: () => void;
  /** Documents authenticated on this socket (their messages aren't counted against the budget). */
  documents: Set<string>;
  /** Called each time a document on the socket authenticates. */
  onDocumentAuthenticated?: (documentName: string) => void;
}

type ProjectRole = 'owner' | 'admin' | 'editor' | 'viewer';

/**
 * Apply a permission change to connections that are already open (access is
 * otherwise only checked when a socket connects): someone removed from the
 * project is disconnected, someone downgraded to viewer stops being able to
 * write, and everyone in the project's rooms is told to refresh their role.
 */
export function applyAccessChange(
  server: Pick<Hocuspocus, 'documents'>,
  projectId: string,
  userId: string,
  access: ProjectRole | null,
): number {
  let affected = 0;
  server.documents.forEach((document) => {
    let inProject = false;
    document.connections.forEach(({ connection }) => {
      const user = (connection.context as { user?: { id?: string; projectId?: string } }).user;
      if (user?.projectId !== projectId) return;
      inProject = true;
      if (user.id !== userId) return;
      affected++;
      if (access === null) {
        // Connection.close() only detaches from the document (the client would
        // never know, and could keep sending): close the socket itself
        connection.close({ code: 4403, reason: 'Access revoked' });
        connection.webSocket.close(4403, 'Access revoked');
      } else {
        connection.readOnly = access === 'viewer';
      }
    });
    if (inProject) {
      const signals = document.getMap('signals');
      signals.set('permissions', Number(signals.get('permissions') ?? 0) + 1);
    }
  });
  return affected;
}

/**
 * The account was taken back (`endAccountAccess`): close every live socket
 * it has open. The editor then asks where it stands, its tokens are refused,
 * and it's signed out.
 */
export function disconnectUser(server: Pick<Hocuspocus, 'documents'>, userId: string): number {
  let closed = 0;
  server.documents.forEach((document) => {
    document.connections.forEach(({ connection }) => {
      const user = (connection.context as { user?: { id?: string } }).user;
      if (user?.id !== userId) return;
      closed++;
      connection.close({ code: 4403, reason: 'Signed out' });
      connection.webSocket.close(4403, 'Signed out');
    });
  });
  return closed;
}

/**
 * Something changed who can reach the whole project (it moved between
 * workspaces, or stopped being public): recompute access for everyone
 * connected to its rooms and apply it to their open sockets.
 */
export async function reapplyProjectAccess(
  server: Pick<Hocuspocus, 'documents'>,
  projectId: string,
  accessOf: (projectId: string, userId: string) => Promise<ProjectRole | null> = checkProjectAccess,
): Promise<void> {
  const connected = new Set<string>();
  server.documents.forEach((document) => {
    document.connections.forEach(({ connection }) => {
      const user = (connection.context as { user?: { id?: string; projectId?: string } }).user;
      if (user?.projectId === projectId && user.id) connected.add(user.id);
    });
  });
  for (const userId of connected) {
    applyAccessChange(server, projectId, userId, await accessOf(projectId, userId));
  }
}

/**
 * Nudge everyone in a diagram's live room that some side data changed
 * (e.g. comments), so they refetch it right away instead of polling.
 */
export function signalDocument(
  server: Pick<Hocuspocus, 'documents'>,
  diagramId: string,
  key: string,
): void {
  const doc = server.documents.get(documentNameFor(diagramId));
  if (!doc) return;
  const signals = doc.getMap('signals');
  signals.set(key, Number(signals.get(key) ?? 0) + 1);
}

/**
 * Write a live document to the database: readable JSON (REST, exports) plus
 * the CRDT state. Holds the diagram's lock, as a room may have closed by now:
 * one opening again meanwhile waits, then loads what this wrote.
 */
export async function persistDocument(documentName: string, document: Y.Doc) {
  const diagramId = documentName.replace(DOCUMENT_PREFIX, '');
  return withDiagramLock(diagramId, () =>
    updateDiagram(diagramId, {
      elements: readLiveElements(document),
      yjsState: encodeState(document),
    }),
  );
}

/**
 * Persist every open document now, bypassing the store debounce. Called on
 * shutdown so a deploy never drops the last few seconds of live edits.
 */
export async function persistOpenDocuments(server: Pick<Hocuspocus, 'documents'>): Promise<void> {
  const pending: Promise<unknown>[] = [];
  server.documents.forEach((document, name) => {
    // A document still loading holds nothing worth saving (and would overwrite)
    if (document.isLoading) return;
    pending.push(
      persistDocument(name, document).catch((err) => {
        console.error(`Failed to persist ${name} on shutdown:`, err);
      }),
    );
  });
  await Promise.all(pending);
}

/**
 * A room can be closed twice: when two people leave at once, the second to go
 * closes it while the first's save is still running, and the save closes it
 * again when it's done. Someone may be back by then, in a new room of the same
 * name, and Hocuspocus closes whichever has the name: the next person would
 * get yet another room, where neither sees the other or their edits. So a
 * room only ever closes itself.
 */
class LiveRooms extends Hocuspocus {
  override async unloadDocument(document: Document): Promise<void> {
    const { name } = document;
    const isOpen = () => this.documents.get(name) === document;
    if (!isOpen()) return;
    await this.hooks('beforeUnloadDocument', { instance: this, documentName: name });
    if (!isOpen() || document.getConnectionsCount() > 0) return;
    this.documents.delete(name);
    document.destroy();
    await this.hooks('afterUnloadDocument', { instance: this, documentName: name });
  }
}

export function createHocuspocusServer(): Hocuspocus {
  const server = new LiveRooms({
    port: 0, // Don't listen on its own port — we attach to Fastify

    async onAuthenticate({ token, documentName, connection, context }) {
      if (!token) {
        throw new Error('Authentication required');
      }

      const payload = verifyAccessToken(token);

      const diagramId = documentName.replace(DOCUMENT_PREFIX, '');
      const diagram = await getDiagramMeta(diagramId);
      if (!diagram) {
        throw new Error('Diagram not found');
      }

      const access = await checkProjectAccess(diagram.projectId, payload.userId);
      if (!access) {
        throw new Error('Access denied');
      }

      // Viewers can watch live but their updates are rejected server-side
      connection.readOnly = access === 'viewer';
      // The socket may now send this document's data freely (see the pre-auth budget)
      const gate = (context as { gate?: SocketGate }).gate;
      if (gate) {
        gate.documents.add(documentName);
        gate.onDocumentAuthenticated?.(documentName);
        if (!gate.authenticated) {
          gate.authenticated = true;
          gate.onAuthenticated?.();
        }
      }

      // The name others see comes from here, not from what the client says
      const person = await db.query.users.findFirst({
        where: eq(users.id, payload.userId),
        columns: { name: true },
      });

      return {
        user: {
          id: payload.userId,
          email: payload.email,
          name: person?.name ?? '',
          role: access,
          projectId: diagram.projectId,
        },
      };
    },

    async onDisconnect({ documentName, context }) {
      // Opening it again on this socket has to authenticate again first
      (context as { gate?: SocketGate }).gate?.documents.delete(documentName);
    },

    async onLoadDocument({ document, documentName }) {
      const diagramId = documentName.replace(DOCUMENT_PREFIX, '');
      // A save or restore writing the stored state right now finishes first,
      // so the room starts from what it wrote (services/diagramContents.ts)
      const diagram = await withDiagramLock(diagramId, () => getDiagramWithState(diagramId));
      if (!diagram) return document;

      if (diagram.yjsState) {
        // Resume the CRDT exactly where the last session left it
        applyState(document, diagram.yjsState);
      } else if (Array.isArray(diagram.elements)) {
        seedElements(document, diagram.elements as ElementJSON[]);
      }

      const appState = document.getMap('appState');
      appState.set('viewBackgroundColor', diagram.viewBackgroundColor);
      appState.set('gridEnabled', diagram.gridEnabled);
      appState.set('gridSize', diagram.gridSize);
      appState.set('renderMode', diagram.renderMode);

      return document;
    },

    // Who's in the room, as the server signed them in (ws/presence.ts)
    async afterLoadDocument({ document }) {
      trackPresence(document);
    },

    async onStoreDocument({ documentName, document }) {
      const diagram = await persistDocument(documentName, document);
      if (diagram) levelChanged(server, diagram);
    },

    // Debounce persistence to avoid too many writes
    debounce: 2000,
    maxDebounce: 10000,
  });

  return server;
}
