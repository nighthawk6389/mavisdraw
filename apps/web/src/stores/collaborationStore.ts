import { create } from 'zustand';
import type { CellRef } from '@mavisdraw/math';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { useElementsStore, applyRemoteChanges, tableGridFor } from './elementsStore';
import { diffElementMaps, withOwnChanges } from './history';
import { docVersion, readElement, writeElement } from '../collab/ydocElements';
import { useCommentsStore } from './commentsStore';
import { useProposalsStore } from './proposalsStore';
import { useModelStore } from './modelStore';
import { usePresentStore } from './presentStore';
import { useDiagramStore } from './diagramStore';
import {
  levelChanged,
  refreshDiagramList,
  scheduleListRefresh,
  type ChangedLevel,
} from '../services/diagramSync';
import { acknowledge } from '../services/offlineJournal';
import { recordReceived } from '../services/saveTracker';
import { threadsOnLevel } from '../components/comments/movedThreads';
import { followNestedLevels } from '../editor/preloadLevels';
import { useNotificationStore } from './notificationStore';
import type { CellSelection } from './cellStore';
import { putBackInCells } from './cellShapes';
import { withoutOrphans } from './orphans';
import { fitTable } from '../utils/tableFit';

/** True while remote changes are being written into the store (no echo back). */
let applyingRemote = false;

/** True when the diagram's elements are persisted by the live collaboration room. */
export function isLiveSynced(diagramId: string): boolean {
  const s = useCollaborationStore.getState();
  return (
    s.connectionStatus === 'connected' &&
    s.syncedDiagramId === diagramId &&
    s.provider?.isAuthenticated === true
  );
}

/** Words and arrows a teammate's change left without their shape (not a step to undo). */
function putRight(changed: ReadonlySet<string>): void {
  applyRemoteChanges(() =>
    useElementsStore.setState((state) => {
      const next = new Map(state.elements);
      return withoutOrphans(next, changed).length > 0 ? { elements: next } : state;
    }),
  );
}

const MAX_AUTH_RETRIES = 3;

/**
 * Re-read our role in the open project (after a permission change or a
 * refused connection). Removed from the project: say so and leave.
 */
async function refreshProjectRole(): Promise<boolean> {
  const projectId = useCommentsStore.getState().projectId;
  if (!projectId) return true;
  try {
    const { project } = await apiGetProject(projectId);
    usePermissionStore.getState().setRole((project.role as ProjectRole | undefined) ?? 'viewer');
    return true;
  } catch (err) {
    if (err instanceof ApiError && (err.statusCode === 403 || err.statusCode === 404)) {
      useCollaborationStore.getState().disconnect();
      toast('You no longer have access to this project.', 'error');
      navigate('/');
      return false;
    }
    return true; // offline or a server hiccup: keep trying
  }
}
import {
  ApiError,
  apiGetProject,
  forceRefreshAccessToken,
  getFreshAccessToken,
} from '../services/api';
import { canEdit, usePermissionStore, type ProjectRole } from './permissionStore';
import { toast } from './toastStore';
import { navigate } from '../routing';
import type { LinearElement, MavisElement, Viewport, ConnectionStatus } from '@mavisdraw/types';
import { stencilById } from '@mavisdraw/export/library';
import { isTable, newGrid } from '@mavisdraw/math';
import { personColor } from '../utils/personColor';

/**
 * WebSocket endpoint of the collaboration server. Accepts VITE_WS_URL or
 * VITE_API_URL in any form (http(s)/ws(s), with or without the path) and
 * always returns ws(s)://host/collaboration — the server's route. Both empty
 * (the API shares this origin, behind the self-hosted proxy): this page's host.
 */
export function collaborationUrl(
  wsUrl: string | undefined = import.meta.env.VITE_WS_URL,
  apiUrl: string | undefined = import.meta.env.VITE_API_URL,
  pageOrigin: string = typeof window === 'undefined' ? '' : window.location.origin,
): string {
  const sameOrigin = (wsUrl ?? '') === '' && apiUrl !== undefined && apiUrl.trim() === '';
  const url = new URL(sameOrigin ? pageOrigin : wsUrl || apiUrl || 'http://localhost:3001');
  url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
  if (!url.pathname.replace(/\/+$/, '').endsWith('/collaboration')) {
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/collaboration`;
  }
  return url.toString();
}

const WS_URL = collaborationUrl();

/**
 * The live connection's socket. Made here rather than by the provider: a
 * provider destroyed while its own socket is still opening (the editor
 * mounting twice in a row, a quick room switch) leaves that socket open,
 * never authenticated, until the server gives up on it.
 */
let liveSocket: HocuspocusProviderWebsocket | null = null;
/** How long a room we've left stays connected, so what we said on leaving gets through. */
const LEAVE_GRACE_MS = 500;
/** Stops listening for the browser going offline and online (one connection at a time). */
let stopWatchingNetwork: (() => void) | null = null;

type AwarenessStates = Array<Record<string, unknown> & { clientId: number }>;

export interface PresenceIdentity {
  userId: string;
  name: string;
}

/**
 * The server's list of who each awareness client is (its "mavisdraw:presence"
 * stateless message), or null for any other message.
 */
export function presenceClients(payload: string): Map<number, PresenceIdentity> | null {
  let message: unknown;
  try {
    message = JSON.parse(payload);
  } catch {
    return null;
  }
  const { type, clients } = (message ?? {}) as { type?: unknown; clients?: unknown };
  if (type !== 'mavisdraw:presence' || !clients || typeof clients !== 'object') return null;
  const identities = new Map<number, PresenceIdentity>();
  for (const [id, who] of Object.entries(clients as Record<string, unknown>)) {
    const { userId, name } = (who ?? {}) as { userId?: unknown; name?: unknown };
    if (!/^\d+$/.test(id) || typeof userId !== 'string' || !userId) continue;
    identities.set(Number(id), { userId, name: typeof name === 'string' ? name : '' });
  }
  return identities;
}

/**
 * The server says a diagram of the project was changed, in its own room or by
 * a save (its "mavisdraw:level" message). Null for any other message.
 */
export function changedLevel(payload: string): ChangedLevel | null {
  let message: unknown;
  try {
    message = JSON.parse(payload);
  } catch {
    return null;
  }
  const { type, id, updatedAt, opens } = (message ?? {}) as Record<string, unknown>;
  if (type !== 'mavisdraw:level' || typeof id !== 'string' || typeof updatedAt !== 'string') {
    return null;
  }
  const levels = Array.isArray(opens) ? opens : [];
  return { id, updatedAt, opens: levels.filter((level) => typeof level === 'string') };
}

export interface RemoteCursor {
  x: number;
  y: number;
  userId: string;
  userName: string;
  userColor: string;
  /** Previous position for interpolation */
  prevX: number;
  prevY: number;
  /** Timestamp when we received this update */
  timestamp: number;
  selectedElementIds: string[];
}

export interface CollaborationUser {
  id: string;
  name: string;
  color: string;
  cursor: { x: number; y: number } | null;
  selectedElementIds: string[];
  viewport: Viewport | null;
  diagramId: string | null;
  /** The shape (or text) whose words they're typing, if any. */
  editingElementId?: string | null;
  /** The shape they're drawing right now (not yet in the diagram), if any. */
  drawing?: MavisElement | null;
  /** The cells they've picked in the table they're in, if any. */
  pickedCells?: CellSelection | null;
}

const DRAWN_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'arrow',
  'line',
  'freedraw',
  'frame',
  'table',
]);
const MAX_DRAWING_POINTS = 2000;

function drawnGrid(width: number, height: number) {
  let n = 0;
  const grid = tableGridFor(width, height);
  return newGrid(() => `n${n++}`, grid, grid);
}

/**
 * Someone's shape in the making, as they sent it: kept only if it's a shape
 * we can draw, with just the fields drawing it needs (it's another person's
 * data, never trusted as is).
 */
export function drawingFrom(value: unknown): MavisElement | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  if (typeof v.type !== 'string' || !DRAWN_TYPES.has(v.type)) return null;
  if (![v.x, v.y, v.width, v.height].every(finite)) return null;
  const str = (s: unknown, fallback: string) =>
    typeof s === 'string' && s.length <= 32 ? s : fallback;
  const points = Array.isArray(v.points)
    ? v.points
        .slice(0, MAX_DRAWING_POINTS)
        .filter((p): p is [number, number] => Array.isArray(p) && finite(p[0]) && finite(p[1]))
        .map(([x, y]) => [x, y] as [number, number])
    : undefined;
  return {
    id: `drawing:${str(v.id, 'x')}`,
    type: v.type,
    x: v.x,
    y: v.y,
    width: v.width,
    height: v.height,
    angle: 0,
    strokeColor: str(v.strokeColor, '#1e1e1e'),
    backgroundColor: str(v.backgroundColor, 'transparent'),
    fillStyle: str(v.fillStyle, 'none'),
    strokeWidth: finite(v.strokeWidth) ? Math.min(20, Math.max(0, v.strokeWidth as number)) : 2,
    strokeStyle: str(v.strokeStyle, 'solid'),
    roughness: finite(v.roughness) ? (v.roughness as number) : 1,
    opacity: 100,
    seed: finite(v.seed) ? (v.seed as number) : 1,
    roundness: finite(v.roundness) ? (v.roundness as number) : 0,
    // A pattern or a sticky note; one we don't know is a box
    stencil: stencilById(v.stencil)?.id ?? null,
    points: points ?? [],
    // (Its rows and columns follow from its size)
    ...(v.type === 'table' ? drawnGrid(v.width as number, v.height as number) : {}),
    startBinding: null,
    endBinding: null,
    routingMode: str(v.routingMode, 'straight'),
    startArrowhead: str(v.startArrowhead, 'none'),
    endArrowhead: str(v.endArrowhead, v.type === 'arrow' ? 'arrow' : 'none'),
    groupIds: [],
    boundElements: [],
    isDeleted: false,
    isLocked: false,
    layerId: 'default',
    diagramId: '',
    version: 0,
    updatedAt: 0,
  } as unknown as MavisElement;
}

/** How often, at most, a burst of local changes (a drag) is sent to the room. */
export const WRITE_INTERVAL_MS = 33;

/**
 * What the canvas shows of other people besides their cursors (what each
 * has selected, who is in which diagram), as a string: the canvas
 * re-renders when that changes, not on every pointer move of theirs.
 */
export function othersOnCanvasKey(users: CollaborationUser[]): string {
  return JSON.stringify(
    users.map((u) => [
      u.id,
      u.name,
      u.color,
      u.selectedElementIds,
      u.diagramId,
      u.editingElementId ?? null,
      // Whether their cursor is shown (it carries their name), not where it is
      u.cursor !== null,
      u.pickedCells ?? null,
    ]),
  );
}

/** The cells someone says they've picked, or null: theirs is another program's word. */
export function pickedFrom(value: unknown): CellSelection | null {
  if (!value || typeof value !== 'object') return null;
  const { tableId, from, to, whole } = value as Record<string, unknown>;
  const id = (v: unknown): v is string => typeof v === 'string' && v.length <= 64;
  const cell = (v: unknown): CellRef | null => {
    const { row, column } = (v ?? {}) as Record<string, unknown>;
    return id(row) && id(column) ? { row, column } : null;
  };
  const [a, b] = [cell(from), cell(to)];
  if (!id(tableId) || !a || !b) return null;
  return { tableId, from: a, to: b, whole: whole === 'row' || whole === 'column' ? whole : null };
}

/**
 * Where the person being followed has gone, when it isn't the diagram
 * `here`: they say which diagram they're on, and say where they're going
 * just before they leave a room for another level.
 */
export function followedElsewhere(
  users: CollaborationUser[],
  userId: string | null,
  here: string,
): string | null {
  if (!userId) return null;
  const there = users.find((u) => u.id === userId)?.diagramId;
  return there && there !== here ? there : null;
}

/** The viewport of the person being followed, as a string (stable while it doesn't move). */
export function followedViewportKey(users: CollaborationUser[], userId: string | null): string {
  if (!userId) return '';
  const viewport = users.find((u) => u.id === userId)?.viewport;
  return viewport ? JSON.stringify(viewport) : '';
}

interface CollaborationState {
  connectionStatus: ConnectionStatus;
  provider: HocuspocusProvider | null;
  doc: Y.Doc | null;
  currentDiagramId: string | null;
  connectedUsers: CollaborationUser[];
  remoteCursors: Map<string, RemoteCursor>;
  /** ID of the user we're following (syncing viewport with) */
  followingUserId: string | null;
  /** A level the person we follow has gone to: the editor goes there too. */
  followTarget: string | null;
  /** Local user ID, set during connect */
  localUserId: string | null;
  /** Unsubscribe function for elementsStore listener */
  _elementsUnsubscribe: (() => void) | null;
  /** Diagram whose room has completed its initial sync (Y.js persists it). */
  syncedDiagramId: string | null;

  // Actions
  connect: (diagramId: string, userId: string, userName: string) => void;
  /** Leave the room; `lingerMs`: close the connection that much later (see `connect`). */
  disconnect: (lingerMs?: number) => void;
  switchRoom: (newDiagramId: string) => void;
  updateCursor: (x: number, y: number) => void;
  updateSelection: (elementIds: string[]) => void;
  /** Show the others the cells picked in a table (null: none). */
  updatePickedCells: (picked: CellSelection | null) => void;
  /** Tell the others whose words we're typing (null: done). */
  updateEditing: (elementId: string | null) => void;
  /** Show the others the shape being drawn (null: finished or dropped). */
  updateDrawing: (element: MavisElement | null) => void;
  updateViewport: (viewport: Viewport) => void;
  followUser: (userId: string | null) => void;
  syncElementToYjs: (element: MavisElement) => void;
  deleteElementFromYjs: (elementId: string) => void;
  getRemoteSelectionsForElement: (elementId: string) => CollaborationUser[];
  getActiveUsersInDiagram: (diagramId: string) => CollaborationUser[];
}


/**
 * Pointer moves and pans fire up to 60+ times a second; every awareness
 * change is broadcast to (and re-rendered by) everyone in the room. Send at
 * most ~20 per second per field, always ending with the latest value.
 */
const AWARENESS_INTERVAL_MS = 50;
const pendingAwareness = new Map<
  string,
  { value: unknown; timer: ReturnType<typeof setTimeout> | null; last: number }
>();

function throttledAwareness(provider: HocuspocusProvider, field: string, value: unknown): void {
  const entry = pendingAwareness.get(field) ?? { value, timer: null, last: 0 };
  entry.value = value;
  pendingAwareness.set(field, entry);
  const wait = AWARENESS_INTERVAL_MS - (Date.now() - entry.last);
  if (wait <= 0 && !entry.timer) {
    entry.last = Date.now();
    provider.setAwarenessField(field, value);
    return;
  }
  if (entry.timer) return;
  entry.timer = setTimeout(
    () => {
      entry.timer = null;
      entry.last = Date.now();
      provider.setAwarenessField(field, entry.value);
    },
    Math.max(0, wait),
  );
}

export const useCollaborationStore = create<CollaborationState>((set, get) => ({
  connectionStatus: 'disconnected',
  provider: null,
  doc: null,
  currentDiagramId: null,
  connectedUsers: [],
  remoteCursors: new Map(),
  followingUserId: null,
  followTarget: null,
  localUserId: null,
  _elementsUnsubscribe: null,
  syncedDiagramId: null,

  connect: (diagramId: string, userId: string, userName: string) => {
    const state = get();
    // Going where the person we follow went: still following them there
    // (going anywhere else on our own stops it, as panning does)
    const following = state.followTarget === diagramId ? state.followingUserId : null;
    if (state.provider) {
      // Anyone following us sees where we're going before we leave: the old
      // room's connection stays open a moment, so the server passes that on
      // before it sees us go (it can relay a state after the leaving has
      // already removed it)
      state.provider.setAwarenessField('diagramId', diagramId);
      state.disconnect(LEAVE_GRACE_MS);
    }

    set({
      connectionStatus: 'connecting',
      localUserId: userId,
      followingUserId: following,
      followTarget: null,
    });

    const doc = new Y.Doc();
    const userColor = personColor(userId);
    // Local edits are written to the doc only after the first sync: writing
    // into a fresh, empty doc would duplicate every element already on the
    // server. Reconnects keep writing (the doc holds the state; Y merges).
    let initialSyncDone = false;
    let authFailures = 0;

    // People in the room: awareness states, named by the server's presence list
    let verified = new Map<number, PresenceIdentity>();
    let lastStates: AwarenessStates = [];
    const showPeople = () => {
      const users: CollaborationUser[] = [];
      const cursors = new Map<string, RemoteCursor>();
      const existingCursors = get().remoteCursors;

      for (const state of lastStates) {
        const who = verified.get(state.clientId);
        if (!who || who.userId === userId) continue;
        const name = who.name || 'Someone';
        const color = personColor(who.userId);

        const cursor = state.cursor as { x?: number; y?: number } | undefined;
        const selectedIds = (state.selectedElementIds as string[]) ?? [];
        const viewport = state.viewport as Viewport | undefined;
        const remoteDiagramId = state.diagramId as string | undefined;
        const editing = typeof state.editingElementId === 'string' ? state.editingElementId : null;
        const drawing = drawingFrom(state.drawing);

        users.push({
          id: who.userId,
          name,
          color,
          cursor: cursor?.x != null && cursor?.y != null ? { x: cursor.x, y: cursor.y } : null,
          selectedElementIds: selectedIds,
          viewport: viewport ?? null,
          diagramId: remoteDiagramId ?? null,
          editingElementId: editing,
          drawing,
          pickedCells: pickedFrom(state.pickedCells),
        });

        if (cursor?.x != null && cursor?.y != null) {
          const existing = existingCursors.get(who.userId);
          cursors.set(who.userId, {
            x: cursor.x,
            y: cursor.y,
            prevX: existing?.x ?? cursor.x,
            prevY: existing?.y ?? cursor.y,
            timestamp: Date.now(),
            userId: who.userId,
            userName: name,
            userColor: color,
            selectedElementIds: selectedIds,
          });
        }
      }

      // The person we follow went to another level: we go too
      const went = followedElsewhere(users, get().followingUserId, diagramId);
      set({
        connectedUsers: users,
        remoteCursors: cursors,
        ...(went && went !== get().followTarget ? { followTarget: went } : {}),
      });
    };

    liveSocket = new HocuspocusProviderWebsocket({ url: WS_URL });
    const provider = new HocuspocusProvider({
      websocketProvider: liveSocket,
      name: `diagram:${diagramId}`,
      document: doc,
      // Asked for on every (re)connect, so a long session never presents an
      // expired token after a server restart or a network drop
      token: async () => (await getFreshAccessToken()) ?? '',

      onConnect() {
        if (get().provider !== provider) return;
        // The socket is open; we're not live until authenticated and synced
        set({ connectionStatus: 'connecting' });
      },

      onAuthenticationFailed() {
        if (get().provider !== provider) return;
        set({ connectionStatus: 'disconnected', syncedDiagramId: null });
        // The provider gives up after a rejection. Either we lost access to
        // the project (then leave), or our token went stale (then refresh it
        // and rejoin, a few times with backoff).
        void refreshProjectRole().then((stillMember) => {
          if (!stillMember || authFailures >= MAX_AUTH_RETRIES) return;
          authFailures += 1;
          const delay = 250 * 2 ** authFailures;
          void forceRefreshAccessToken().then(() => {
            setTimeout(() => {
              if (get().provider === provider) void provider.connect();
            }, delay);
          });
        });
      },

      onDisconnect() {
        if (get().provider !== provider) return;
        set({ connectionStatus: 'disconnected', syncedDiagramId: null });
      },

      onClose({ event }) {
        if (get().provider !== provider) return;
        set({ connectionStatus: 'disconnected', syncedDiagramId: null });
        // 4403: the server closed us because our access changed. The provider
        // won't retry on its own; find out where we stand.
        if (event?.code === 4403) {
          void refreshProjectRole().then((stillMember) => {
            if (stillMember && get().provider === provider) void provider.connect();
          });
        }
      },

      onSynced() {
        if (get().provider !== provider) return;
        authFailures = 0;
        // Two-way initial sync, newest version wins per element:
        // remote → store, then local-only / newer local → doc
        const yElements = doc.getMap('elements');
        applyingRemote = true;
        try {
          applyRemoteChanges(() =>
            useElementsStore.setState((prev) => {
              const next = new Map(prev.elements);
              let changed = false;
              yElements.forEach((value, id) => {
                const remote = readElement(value);
                if (!remote) return;
                recordReceived(diagramId, id, remote.isDeleted ? null : remote.version);
                const local = next.get(id);
                if (!local || local.version < remote.version) {
                  next.set(id, remote);
                  changed = true;
                }
              });
              return changed ? { elements: next } : prev;
            }),
          );
        } finally {
          applyingRemote = false;
        }
        doc.transact(() => {
          for (const el of useElementsStore.getState().elements.values()) {
            if (el.diagramId !== diagramId) continue;
            if (el.version > docVersion(yElements, el.id)) writeElement(yElements, el);
          }
        });
        initialSyncDone = true;
        set({ connectionStatus: 'connected', syncedDiagramId: diagramId });
      },

      // Who's who comes from the server (it knows who each client is), never
      // from the name a client puts in its own awareness state
      onStateless({ payload }: { payload: string }) {
        if (get().provider !== provider) return;
        // A level's own room tells only those in it: the cards here say what's there too
        const level = changedLevel(payload);
        if (level) {
          if (levelChanged(level)) followNestedLevels();
          threadsOnLevel(level.id);
        }
        const clients = presenceClients(payload);
        if (!clients) return;
        verified = clients;
        showPeople();
      },

      onAwarenessUpdate({ states }: { states: AwarenessStates }) {
        if (get().provider !== provider) return;
        lastStates = states;
        showPeople();
      },
    });

    // The browser knows the network is gone long before the socket does (the
    // provider gives up only after 30 s without a message): close it then, as
    // the provider would, so the editor stops saying it's live (edits stay in
    // the offline journal). Back online, connect at once, not at the next retry.
    const socket = liveSocket;
    const wentOffline = () => {
      if (get().provider !== provider || socket.status === 'disconnected') return;
      socket.onClose({ event: { code: 4408, reason: 'offline' } });
      set({ connectionStatus: 'disconnected', syncedDiagramId: null });
    };
    const cameBack = () => {
      if (get().provider === provider) void socket.connect();
    };
    stopWatchingNetwork?.();
    window.addEventListener('offline', wentOffline);
    window.addEventListener('online', cameBack);
    stopWatchingNetwork = () => {
      window.removeEventListener('offline', wentOffline);
      window.removeEventListener('online', cameBack);
    };

    // Everything we sent has been acknowledged: those edits are safe on the
    // server, so they no longer need the on-device journal
    provider.on('unsyncedChanges', (count: number) => {
      if (count === 0 && initialSyncDone && get().provider === provider) acknowledge(diagramId);
    });

    // Set local awareness fields
    provider.setAwarenessField('user', {
      id: userId,
      name: userName,
      color: userColor,
    });
    provider.setAwarenessField('diagramId', diagramId);

    // Remote → store: observe nested changes too (property-level updates)
    const elementsMap = doc.getMap('elements');
    elementsMap.observeDeep((events, transaction) => {
      if (transaction.local) return;
      const changed = new Set<string>();
      /** Tables whose rows or columns changed. */
      const relaid = new Set<string>();
      for (const event of events) {
        const [id, field] = event.path;
        if (event.target === elementsMap) {
          event.changes.keys.forEach((_change, key) => changed.add(key));
        } else if (typeof id === 'string') {
          changed.add(id);
          if (field === 'rows' || field === 'columns') relaid.add(id);
        }
      }
      if (changed.size === 0) return;
      // A teammate drew a portal: fetch the nested diagram behind it
      const diagrams = useDiagramStore.getState().diagrams;
      for (const id of changed) {
        const target = (elementsMap.get(id) as Y.Map<unknown> | undefined)?.get?.(
          'targetDiagramId',
        );
        if (typeof target === 'string' && target && !diagrams.has(target)) {
          void refreshDiagramList();
          break;
        }
      }
      // The room's contents arriving on joining: onSynced merges them, newest
      // version per element, so an unsaved local edit (one brought back from
      // the offline journal) isn't overwritten by the older copy it replaces
      if (!initialSyncDone) return;
      const before = useElementsStore.getState().elements;
      /** Those we changed too, before we had this: they don't know of ours. */
      const together: string[] = [];
      const grown: { id: string; changes: Partial<MavisElement> }[] = [];
      applyingRemote = true;
      try {
        applyRemoteChanges(() =>
          useElementsStore.setState((state) => {
            const next = new Map(state.elements);
            for (const id of changed) {
              const element = readElement(elementsMap.get(id));
              recordReceived(diagramId, id, element && !element.isDeleted ? element.version : null);
              if (!element) {
                next.delete(id);
                continue;
              }
              // What we did to it and haven't sent yet stays, where they didn't
              const merged = withOwnChanges(element, pending.get(id), next.get(id));
              if (!isTable(merged)) {
                next.set(id, merged);
                continue;
              }
              // (Two people's words in one row: as high as the longer)
              const fitted = fitTable(merged, { growOnly: true });
              next.set(id, fitted);
              const had = state.elements.get(id);
              if (!had || element.version > had.version) continue;
              if (relaid.has(id)) together.push(id);
              if (fitted.rows !== merged.rows) grown.push({ id, changes: { rows: fitted.rows } });
            }
            return { elements: next };
          }),
        );
        // (A viewer has no say in what's put right, but sees it so)
        if (!canEdit()) putRight(changed);
      } finally {
        applyingRemote = false;
      }
      if (canEdit()) putRight(changed);
      // Both of ours is what's sent from here on, with what's in the cells in
      // its place (not a step of ours to undo)
      const now = useElementsStore.getState().elements;
      const fixes = [...grown, ...together.flatMap((id) => putBackInCells(before, now, id))];
      if (fixes.length > 0) {
        applyRemoteChanges(() => useElementsStore.getState().updateElementsSilent(fixes));
      }
    });

    // Side-channel nudges from the server (e.g. a comment was posted)
    doc.getMap('signals').observe((event, transaction) => {
      if (transaction.local) return;
      if (event.keysChanged.has('comments')) {
        void useCommentsStore.getState().refresh();
        void useNotificationStore.getState().load();
      }
      if (event.keysChanged.has('proposals')) void useProposalsStore.getState().refresh();
      if (event.keysChanged.has('tour')) void usePresentStore.getState().loadTour();
      if (event.keysChanged.has('presentation')) void usePresentStore.getState().refreshRemote();
      // Someone's access to the project changed (maybe ours)
      if (event.keysChanged.has('permissions')) void refreshProjectRole();
      // The architecture model changed (details, a rename that retitled a level)
      if (event.keysChanged.has('model')) void useModelStore.getState().refresh();
      if (event.keysChanged.has('diagrams')) scheduleListRefresh();
    });

    // Store → Y.js: write only the elements (and properties) that changed.
    // A lone change goes out at once; a burst (a drag: a change every frame)
    // at most every WRITE_INTERVAL_MS, with the latest state of everything
    // it touched (fewer transactions to send, apply and persist)
    const pending = new Map<string, MavisElement | undefined>(); // id → as it was before
    let lastWrite = 0;
    let writeTimer: ReturnType<typeof setTimeout> | null = null;
    const writePending = () => {
      if (writeTimer) clearTimeout(writeTimer);
      writeTimer = null;
      lastWrite = Date.now();
      if (pending.size === 0) return;
      const elements = useElementsStore.getState().elements;
      const currentDiagramId = get().currentDiagramId;
      const yElements = doc.getMap('elements');
      doc.transact(() => {
        for (const [id, before] of pending) {
          const el = elements.get(id);
          if (el) {
            if (el.diagramId === currentDiagramId) writeElement(yElements, el);
            continue;
          }
          // An element that vanished locally becomes a tombstone, never a
          // missing key: otherwise a teammate's stale copy brings it back
          if (!before || before.diagramId !== currentDiagramId) continue;
          const entry = yElements.get(id);
          if (!(entry instanceof Y.Map) || entry.get('isDeleted') === true) continue;
          entry.set('isDeleted', true);
          entry.set('version', Math.max(Number(entry.get('version') ?? 0), before.version) + 1);
          entry.set('updatedAt', Date.now());
        }
      });
      pending.clear();
    };
    const stopWatching = useElementsStore.subscribe((newState, prevState) => {
      if (applyingRemote || !initialSyncDone || newState.elements === prevState.elements) return;
      // Worked out once per update for every subscriber (history.ts)
      const ids = diffElementMaps(prevState.elements, newState.elements);
      if (ids.length === 0) return;
      for (const id of ids) if (!pending.has(id)) pending.set(id, prevState.elements.get(id));
      if (writeTimer) return;
      const wait = WRITE_INTERVAL_MS - (Date.now() - lastWrite);
      if (wait <= 0) writePending();
      else writeTimer = setTimeout(writePending, wait);
    });
    // Leaving the room: what's still waiting goes out first
    const unsubscribe = () => {
      writePending();
      stopWatching();
    };

    set({
      provider,
      doc,
      currentDiagramId: diagramId,
      _elementsUnsubscribe: unsubscribe,
    });
  },

  disconnect: (lingerMs = 0) => {
    const state = get();
    if (state._elementsUnsubscribe) {
      state._elementsUnsubscribe();
    }
    stopWatchingNetwork?.();
    stopWatchingNetwork = null;
    // The store forgets the room now; its connection closes now or shortly
    // (its callbacks ignore it once it isn't the store's provider)
    const provider = state.provider;
    const socket = liveSocket;
    liveSocket = null;
    const close = () => {
      provider?.destroy();
      socket?.destroy();
    };
    if (lingerMs > 0 && provider) setTimeout(close, lingerMs);
    else close();
    set({
      connectionStatus: 'disconnected',
      provider: null,
      doc: null,
      currentDiagramId: null,
      connectedUsers: [],
      remoteCursors: new Map(),
      followingUserId: null,
      followTarget: null,
      _elementsUnsubscribe: null,
      syncedDiagramId: null,
    });
  },

  switchRoom: (newDiagramId: string) => {
    const state = get();
    if (!state.localUserId || state.currentDiagramId === newDiagramId) return;

    const userId = state.localUserId;
    const user = state.connectedUsers.find((u) => u.id === userId);
    const userName = user?.name ?? 'User';

    // Disconnect from current room and connect to new one
    state.disconnect();
    // Small delay to allow cleanup, then reconnect
    setTimeout(() => {
      get().connect(newDiagramId, userId, userName);
    }, 50);
  },

  updateCursor: (x: number, y: number) => {
    const { provider } = get();
    if (!provider) return;
    throttledAwareness(provider, 'cursor', { x, y });
  },

  updateSelection: (elementIds: string[]) => {
    const { provider } = get();
    if (!provider) return;
    provider.setAwarenessField('selectedElementIds', elementIds);
  },

  updatePickedCells: (picked: CellSelection | null) => {
    const { provider } = get();
    // (Picking by dragging goes over many)
    if (provider) throttledAwareness(provider, 'pickedCells', picked);
  },

  updateEditing: (elementId: string | null) => {
    const { provider } = get();
    if (!provider) return;
    provider.setAwarenessField('editingElementId', elementId);
  },

  updateDrawing: (element: MavisElement | null) => {
    const { provider } = get();
    if (!provider) return;
    if (!element) {
      throttledAwareness(provider, 'drawing', null);
      return;
    }
    const linear = element as LinearElement;
    throttledAwareness(provider, 'drawing', {
      id: element.id,
      type: element.type,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      strokeColor: element.strokeColor,
      backgroundColor: element.backgroundColor,
      fillStyle: element.fillStyle,
      strokeWidth: element.strokeWidth,
      strokeStyle: element.strokeStyle,
      roughness: element.roughness,
      seed: element.seed,
      roundness: (element as { roundness?: number }).roundness,
      points: Array.isArray(linear.points) ? linear.points.slice(0, MAX_DRAWING_POINTS) : undefined,
      routingMode: linear.routingMode,
      startArrowhead: linear.startArrowhead,
      endArrowhead: linear.endArrowhead,
    });
  },

  updateViewport: (viewport: Viewport) => {
    const { provider } = get();
    if (!provider) return;
    throttledAwareness(provider, 'viewport', viewport);
  },

  followUser: (userId: string | null) => {
    set({ followingUserId: userId });
  },

  syncElementToYjs: (element: MavisElement) => {
    const { doc } = get();
    if (!doc) return;
    doc.transact(() => writeElement(doc.getMap('elements'), element));
  },

  deleteElementFromYjs: (elementId: string) => {
    const { doc } = get();
    if (!doc) return;
    const entry = doc.getMap('elements').get(elementId);
    if (!(entry instanceof Y.Map)) return;
    doc.transact(() => {
      entry.set('isDeleted', true);
      entry.set('version', Number(entry.get('version') ?? 0) + 1);
      entry.set('updatedAt', Date.now());
    });
  },

  getRemoteSelectionsForElement: (elementId: string): CollaborationUser[] => {
    const { connectedUsers } = get();
    return connectedUsers.filter((u) => u.selectedElementIds.includes(elementId));
  },

  getActiveUsersInDiagram: (diagramId: string): CollaborationUser[] => {
    const { connectedUsers } = get();
    return connectedUsers.filter((u) => u.diagramId === diagramId);
  },
}));
