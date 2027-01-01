import type { SavedView } from '../present/stopView';
import { API_BASE, absoluteApiBase } from './apiBase';

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setOnUnauthorized(callback: () => void): void {
  onUnauthorized = callback;
}

/** Deduplicates concurrent refresh attempts — only one inflight at a time. */
let refreshPromise: Promise<boolean> | null = null;

/** Seconds until a JWT expires (0 if unknown or already expired). */
export function tokenSecondsLeft(token: string | null, now = Date.now()): number {
  if (!token) return 0;
  try {
    const payload = token.split('.')[1];
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
      exp?: number;
    };
    return json.exp ? Math.max(0, json.exp - now / 1000) : 0;
  } catch {
    return 0;
  }
}

/**
 * An access token good for at least `minSeconds` more, refreshing first if
 * needed. Long-lived connections (the collaboration socket) call this on
 * every (re)connect instead of holding on to the token they started with.
 */
export async function getFreshAccessToken(minSeconds = 60): Promise<string | null> {
  if (accessToken && tokenSecondsLeft(accessToken) > minSeconds) return accessToken;
  await refreshAccessToken();
  return accessToken;
}

/** Force a refresh (e.g. the server rejected the token we had). */
export async function forceRefreshAccessToken(): Promise<boolean> {
  return refreshAccessToken();
}

async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) return false;

      const data = await response.json();
      accessToken = data.accessToken;
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await apiRequest(path, options);
  // 204 No Content (deletes, mark-as-read) has no JSON to parse
  if (response.status === 204) return undefined as T;
  return response.json();
}

/** A request to our server, signed in; its answer as it comes (a picture, say). */
export async function apiRequest(path: string, options: RequestInit = {}): Promise<Response> {
  const url = `${API_BASE}${path}`;
  // Only declare a JSON body when there is one: Fastify rejects an empty
  // body sent as application/json (e.g. POST /api/share/:token)
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string>),
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  // If 401, try to refresh the token
  if (response.status === 401 && accessToken) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      headers['Authorization'] = `Bearer ${accessToken}`;
      response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
    } else {
      accessToken = null;
      onUnauthorized?.();
      throw new ApiError('Session expired', 401);
    }
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new ApiError(
      body.error ?? 'Request failed',
      response.status,
      body.requestId ?? response.headers?.get?.('x-request-id') ?? undefined,
      typeof body.retryAfter === 'number' ? body.retryAfter : undefined,
    );
  }
  return response;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    /** Server request id: quote it in bug reports (it's in the logs and Sentry). */
    public requestId?: string,
    /** How many seconds to leave before asking again, where the server says. */
    public retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ── Auth API ─────────────────────────────────────────────

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    /** Has the account confirmed its email? Invites to it wait until then. */
    emailVerified?: boolean;
    /** Settings that follow them across devices (the canvas style). */
    preferences?: { canvasStyle?: 'paper' | 'board' };
    createdAt: string;
    updatedAt: string;
  };
  accessToken: string;
}

export async function apiRegister(
  email: string,
  password: string,
  name: string,
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  });
}

export async function apiLogin(email: string, password: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

/** Back from single sign-on: trade the one-time code the API passed in the address. */
export async function apiExchangeSso(code: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/sso/exchange', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function apiLogout(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  accessToken = null;
}

export async function apiGetMe(): Promise<{ user: AuthResponse['user'] }> {
  return apiFetch('/api/auth/me');
}

/** Save some of the signed-in person's preferences (the others stay as they are). */
export async function apiUpdatePreferences(
  preferences: NonNullable<AuthResponse['user']['preferences']>,
): Promise<{ user: AuthResponse['user'] }> {
  return apiFetch('/api/auth/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(preferences),
  });
}

export interface ServerConfig {
  /** It sends email (confirmation links, invites, resets). */
  mail: boolean;
  /** Single sign-on: the provider's name on the button. */
  sso: { name: string } | null;
  /** Passwords work (off when everyone signs in with the provider). */
  passwordLogin: boolean;
}

/** What this server can do (email, single sign-on). */
export async function apiGetServerConfig(): Promise<ServerConfig> {
  const c = await apiFetch<Partial<ServerConfig>>('/api/config');
  return { mail: c.mail ?? true, sso: c.sso ?? null, passwordLogin: c.passwordLogin ?? true };
}

/** Where the browser goes to sign in with the provider (then comes back to `next`). */
export function ssoStartUrl(next: string): string {
  return `${API_BASE}/api/auth/oidc/start?next=${encodeURIComponent(next)}`;
}

/** Email a password reset link (the answer is the same whether or not the account exists). */
export async function apiForgotPassword(email: string): Promise<void> {
  await apiFetch('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
}

/** Set a new password from the emailed link; signs this browser in. */
export function apiResetPassword(token: string, password: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  });
}

/** Confirm an email address from the emailed link (no sign-in needed). */
export async function apiVerifyEmail(
  token: string,
): Promise<{ verified: true; userId: string; claimed: number }> {
  return apiFetch('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
}

export async function apiResendVerification(): Promise<{ sent: boolean; verified: boolean }> {
  return apiFetch('/api/auth/resend-verification', { method: 'POST', body: JSON.stringify({}) });
}

export async function apiRefreshToken(): Promise<{ accessToken: string }> {
  return apiFetch('/api/auth/refresh', { method: 'POST', body: JSON.stringify({}) });
}

// ── Projects API ─────────────────────────────────────────

export interface ProjectResponse {
  id: string;
  name: string;
  ownerId: string;
  rootDiagramId: string | null;
  isPublic: boolean;
  thumbnailUrl: string | null;
  role?: string;
  /** Team workspace it belongs to (null: the owner's personal space). */
  workspaceId?: string | null;
  folder?: string | null;
  repoSource?: RepoSourceData | null;
  /** Pull requests on the linked repository are checked (default on). */
  prChecksEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function apiCreateProject(
  name: string,
  workspaceId?: string | null,
): Promise<{ project: ProjectResponse }> {
  return apiFetch('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name, ...(workspaceId ? { workspaceId } : {}) }),
  });
}

/** A copy of a project the caller can open: theirs, as the original is now. */
export async function apiDuplicateProject(id: string): Promise<{ project: ProjectResponse }> {
  return apiFetch(`/api/projects/${id}/duplicate`, { method: 'POST', body: '{}' });
}

export async function apiListProjects(): Promise<{ projects: ProjectResponse[] }> {
  return apiFetch('/api/projects');
}

export async function apiGetProject(id: string): Promise<{ project: ProjectResponse }> {
  return apiFetch(`/api/projects/${id}`);
}

export async function apiUpdateProject(
  id: string,
  updates: {
    name?: string;
    isPublic?: boolean;
    folder?: string | null;
    workspaceId?: string | null;
    /** Owners and admins: check pull requests on the linked repository. */
    prChecks?: boolean;
  },
): Promise<{ project: ProjectResponse }> {
  return apiFetch(`/api/projects/${id}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function apiDeleteProject(id: string): Promise<void> {
  await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
}

// ── Diagrams API ─────────────────────────────────────────

export interface DiagramResponse {
  id: string;
  projectId: string;
  parentDiagramId: string | null;
  parentPortalId: string | null;
  title: string;
  elements: unknown[];
  viewBackgroundColor: string;
  gridEnabled: boolean;
  gridSize: number;
  renderMode: string;
  layers: unknown[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** In the list of levels: someone has it open now. */
  isLive?: boolean;
}

export async function apiGetDiagram(id: string): Promise<{ diagram: DiagramResponse }> {
  return apiFetch(`/api/diagrams/${id}`);
}

export async function apiUpdateDiagram(
  id: string,
  updates: Partial<
    Pick<
      DiagramResponse,
      | 'title'
      | 'elements'
      | 'viewBackgroundColor'
      | 'gridEnabled'
      | 'gridSize'
      | 'renderMode'
      | 'layers'
      | 'parentDiagramId'
      | 'parentPortalId'
    >
  > & {
    /** Version of each element the edits are based on (lets the server detect conflicts). */
    baseVersions?: Record<string, number>;
    /** Elements deleted since the base. */
    deletedIds?: string[];
  },
): Promise<{ diagram: DiagramResponse; conflicts?: string[] }> {
  return apiFetch(`/api/diagrams/${id}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function apiCreateDiagram(input: {
  /** Client-generated id; the server creates idempotently with it. */
  id?: string;
  projectId: string;
  parentDiagramId?: string | null;
  parentPortalId?: string | null;
  title?: string;
}): Promise<{ diagram: DiagramResponse }> {
  return apiFetch('/api/diagrams', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function apiDeleteDiagram(id: string): Promise<void> {
  await apiFetch(`/api/diagrams/${id}`, { method: 'DELETE' });
}

export async function apiSaveDiagram(
  id: string,
  trigger: 'auto' | 'manual' = 'manual',
  label?: string,
): Promise<unknown> {
  return apiFetch(`/api/diagrams/${id}/save`, {
    method: 'POST',
    body: JSON.stringify({ trigger, label }),
  });
}

export interface SnapshotSummary {
  id: string;
  diagramId: string;
  version: number;
  label: string | null;
  trigger: 'auto' | 'manual';
  createdBy: string;
  elementCount: number;
  /** How many of the diagrams nested in it were saved with it. */
  levelCount?: number;
  createdAt: string;
}

export interface SnapshotDetail extends Omit<SnapshotSummary, 'elementCount' | 'levelCount'> {
  elements: unknown[];
  appState: Record<string, unknown>;
  /** The versions of the diagrams nested in it that were saved with it. */
  levels: Array<{ id: string; diagramId: string; title: string }>;
}

export async function apiGetSnapshot(
  diagramId: string,
  snapshotId: string,
): Promise<{ snapshot: SnapshotDetail }> {
  return apiFetch(`/api/diagrams/${diagramId}/snapshots/${snapshotId}`);
}

export async function apiListSnapshots(
  diagramId: string,
): Promise<{ snapshots: SnapshotSummary[] }> {
  return apiFetch(`/api/diagrams/${diagramId}/snapshots?limit=100`);
}

export async function apiRestoreSnapshot(
  diagramId: string,
  snapshotId: string,
  options: { nested?: boolean } = {},
): Promise<{ diagram: DiagramResponse; restored: string[] }> {
  return apiFetch(`/api/diagrams/${diagramId}/snapshots/${snapshotId}/restore`, {
    method: 'POST',
    body: JSON.stringify(options),
  });
}

export async function apiListDiagrams(projectId: string): Promise<{ diagrams: DiagramResponse[] }> {
  return apiFetch(`/api/projects/${projectId}/diagrams`);
}

// ── Sharing API ──────────────────────────────────────────

export interface ShareResponse {
  id: string;
  shareToken: string;
  role: string;
  projectId: string;
  /** When it stops letting people join (null: never). */
  expiresAt: string | null;
  createdAt: string;
}

export async function apiCreateShareLink(
  projectId: string,
  role: 'viewer' | 'editor',
  expiresInDays: number | null = null,
): Promise<{ share: ShareResponse }> {
  return apiFetch(`/api/projects/${projectId}/share`, {
    method: 'POST',
    body: JSON.stringify({ role, expiresInDays }),
  });
}

export async function apiJoinViaShareLink(
  token: string,
): Promise<{ projectId: string; role: string }> {
  return apiFetch(`/api/share/${token}`, { method: 'POST' });
}

export interface PermissionResponse {
  id: string;
  userId: string | null;
  email: string | null;
  name: string | null;
  role: string;
  shareToken: string | null;
  /** A share link's expiry (null: never, or not a link). */
  expiresAt: string | null;
  createdAt: string;
}

export async function apiListPermissions(
  projectId: string,
): Promise<{ permissions: PermissionResponse[] }> {
  return apiFetch(`/api/projects/${projectId}/permissions`);
}

export async function apiRevokePermission(permissionId: string): Promise<void> {
  await apiFetch(`/api/permissions/${permissionId}`, { method: 'DELETE' });
}

// ── Comments & notifications ───────────────────────────────────────────

export interface Member {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface CommentData {
  id: string;
  threadId: string;
  body: string;
  mentions: string[];
  author: Member;
  createdAt: string;
  editedAt: string | null;
}

export interface CommentThreadData {
  id: string;
  projectId: string;
  diagramId: string;
  elementId: string | null;
  /** The cell of a table it's about, as `cellKey` has it. */
  cell?: string | null;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdBy: string;
  createdAt: string;
  comments: CommentData[];
}

export interface NotificationData {
  id: string;
  type: 'mention' | 'reply';
  projectId: string;
  projectName: string;
  diagramId: string;
  diagramTitle: string;
  threadId: string;
  commentId: string;
  actor: { id: string; name: string };
  excerpt: string;
  readAt: string | null;
  createdAt: string;
}

export function apiListMembers(projectId: string): Promise<{ members: Member[] }> {
  return apiFetch(`/api/projects/${projectId}/members`);
}

export function apiListComments(projectId: string): Promise<{ threads: CommentThreadData[] }> {
  return apiFetch(`/api/projects/${projectId}/comments`);
}

export function apiCreateThread(
  diagramId: string,
  input: {
    elementId: string | null;
    cell?: string | null;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    body: string;
    mentions: string[];
  },
): Promise<{ thread: CommentThreadData }> {
  return apiFetch(`/api/diagrams/${diagramId}/comments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function apiReplyToThread(
  threadId: string,
  body: string,
  mentions: string[],
): Promise<{ thread: CommentThreadData }> {
  return apiFetch(`/api/comment-threads/${threadId}/replies`, {
    method: 'POST',
    body: JSON.stringify({ body, mentions }),
  });
}

export function apiResolveThread(
  threadId: string,
  resolved: boolean,
): Promise<{ thread: CommentThreadData }> {
  return apiFetch(`/api/comment-threads/${threadId}`, {
    method: 'PATCH',
    body: JSON.stringify({ resolved }),
  });
}

export function apiDeleteThread(threadId: string): Promise<void> {
  return apiFetch(`/api/comment-threads/${threadId}`, { method: 'DELETE' });
}

export function apiEditComment(
  commentId: string,
  body: string,
  mentions: string[],
): Promise<{ thread: CommentThreadData }> {
  return apiFetch(`/api/comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ body, mentions }),
  });
}

export function apiDeleteComment(commentId: string): Promise<{ thread: CommentThreadData | null }> {
  return apiFetch(`/api/comments/${commentId}`, { method: 'DELETE' });
}

export function apiListNotifications(): Promise<{
  notifications: NotificationData[];
  unreadCount: number;
}> {
  return apiFetch('/api/notifications');
}

export function apiMarkNotificationsRead(ids?: string[]): Promise<void> {
  return apiFetch('/api/notifications/read', {
    method: 'POST',
    body: JSON.stringify(ids ? { ids } : {}),
  });
}

// ── Tours & presenting ─────────────────────────────────────────────────

export interface TourStop {
  id: string;
  diagramId: string;
  /** Saved camera, and its canvas's size; null means "fit the diagram's content". */
  viewport: SavedView | null;
  /** Show this frame of the diagram, as large as fits (the whole diagram once it's gone). */
  frameId?: string;
  title: string;
  note: string;
}

export interface PresentationState {
  presenterId: string;
  presenterName: string;
  stop: number;
  updatedAt: number;
}

export function apiGetTour(projectId: string): Promise<{ stops: TourStop[] }> {
  return apiFetch(`/api/projects/${projectId}/tour`);
}

export function apiSaveTour(projectId: string, stops: TourStop[]): Promise<{ stops: TourStop[] }> {
  return apiFetch(`/api/projects/${projectId}/tour`, {
    method: 'PUT',
    body: JSON.stringify({ stops }),
  });
}

export function apiGetPresentation(
  projectId: string,
): Promise<{ presentation: PresentationState | null }> {
  return apiFetch(`/api/projects/${projectId}/presentation`);
}

export function apiSetPresentation(
  projectId: string,
  stop: number | null,
): Promise<{ presentation: PresentationState | null }> {
  return apiFetch(`/api/projects/${projectId}/presentation`, {
    method: 'PUT',
    body: JSON.stringify({ stop }),
  });
}

// ── Workspaces & invites ───────────────────────────────────────────────

export type WorkspaceRole = 'owner' | 'admin' | 'member';

export interface WorkspaceResponse {
  id: string;
  name: string;
  role: WorkspaceRole;
  memberCount: number;
  createdAt: string;
}

export interface WorkspaceMember {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: string;
  token: string;
  createdAt: string;
}

export type InviteResult =
  | { status: 'added'; emailed?: boolean }
  | { status: 'invited'; inviteUrl: string; emailed?: boolean };

export function apiListWorkspaces(): Promise<{ workspaces: WorkspaceResponse[] }> {
  return apiFetch('/api/workspaces');
}

export function apiCreateWorkspace(name: string): Promise<{ workspace: WorkspaceResponse }> {
  return apiFetch('/api/workspaces', { method: 'POST', body: JSON.stringify({ name }) });
}

export function apiWorkspaceMembers(
  id: string,
): Promise<{ role: WorkspaceRole; members: WorkspaceMember[]; invites: PendingInvite[] }> {
  return apiFetch(`/api/workspaces/${id}/members`);
}

export function apiSetWorkspaceRole(
  id: string,
  userId: string,
  role: WorkspaceRole,
): Promise<unknown> {
  return apiFetch(`/api/workspaces/${id}/members/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export function apiRemoveWorkspaceMember(id: string, userId: string): Promise<void> {
  return apiFetch(`/api/workspaces/${id}/members/${userId}`, { method: 'DELETE' });
}

export function apiInviteToWorkspace(
  id: string,
  email: string,
  role: 'admin' | 'member',
): Promise<InviteResult> {
  return apiFetch(`/api/workspaces/${id}/invites`, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  });
}

export function apiRevokeWorkspaceInvite(id: string, inviteId: string): Promise<void> {
  return apiFetch(`/api/workspaces/${id}/invites/${inviteId}`, { method: 'DELETE' });
}

export function apiInviteToProject(
  id: string,
  email: string,
  role: 'viewer' | 'editor' | 'admin',
): Promise<InviteResult> {
  return apiFetch(`/api/projects/${id}/invites`, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  });
}

export function apiListProjectInvites(id: string): Promise<{ invites: PendingInvite[] }> {
  return apiFetch(`/api/projects/${id}/invites`);
}

export function apiRevokeProjectInvite(id: string, inviteId: string): Promise<void> {
  return apiFetch(`/api/projects/${id}/invites/${inviteId}`, { method: 'DELETE' });
}

export function apiTransferProject(id: string, userId: string): Promise<{ ok: true }> {
  return apiFetch(`/api/projects/${id}/transfer`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export interface InviteInfo {
  kind: 'project' | 'workspace';
  targetId: string;
  targetName: string;
  invitedBy: string | null;
  email: string;
  role: string;
  accepted: boolean;
}

export function apiGetInvite(token: string): Promise<{ invite: InviteInfo }> {
  return apiFetch(`/api/invites/${token}`);
}

/** A view-only share link, opened without an account (the token is the key). */
export function apiGetSharedMap(token: string): Promise<{ project: { name: string } }> {
  return apiFetch(`/api/share/${encodeURIComponent(token)}`);
}

export function apiAcceptInvite(
  token: string,
): Promise<{ kind: 'project' | 'workspace'; targetId: string }> {
  return apiFetch(`/api/invites/${token}/accept`, { method: 'POST' });
}

// ── Repository ⇄ map ───────────────────────────────────────────────────

export interface RepoSourceData {
  kind: 'github' | 'folder';
  label: string;
  owner?: string;
  repo?: string;
  ref?: string;
  connectionId?: string;
  /** Set by the server when pull-request checks are on for this link. */
  host?: string;
  verifiedAt?: string;
  model: import('@mavisdraw/compat').RepoModel;
  /** A map of several repositories: all of them (owner/repo is the first), and each one's own model. */
  repos?: RepoRef[];
  repoModels?: Record<string, import('@mavisdraw/compat').RepoModel>;
  /** Set by the server: those whose pull requests are checked. */
  pushRepos?: string[];
  generatedAt: string;
  generatedBy: string;
}

export interface RepoRef {
  owner: string;
  repo: string;
  ref?: string;
}

export interface OwnerRepoData {
  name: string;
  description: string | null;
  archived: boolean;
  fork: boolean;
  defaultBranch: string | null;
}

/** An organization's (or a person's) repositories, as the connection sees them. */
export function apiListOwnerRepos(
  connectionId: string,
  owner: string,
): Promise<{ repos: OwnerRepoData[] }> {
  return apiFetch(
    `/api/github/owners/${encodeURIComponent(owner)}/repos?connectionId=${encodeURIComponent(connectionId)}`,
  );
}

export function apiSetProjectRepo(
  projectId: string,
  source: Omit<RepoSourceData, 'generatedAt' | 'generatedBy'> | null,
): Promise<{ repoSource: RepoSourceData | null }> {
  return apiFetch(`/api/projects/${projectId}/repo`, {
    method: 'PUT',
    body: JSON.stringify(source),
  });
}

export interface RepoSnapshotData {
  name: string;
  ref: string;
  files: string[];
  manifests: Record<string, string>;
  truncated: boolean;
}

export function apiGetRepoSnapshot(
  connectionId: string,
  owner: string,
  repo: string,
  ref?: string,
): Promise<{ snapshot: RepoSnapshotData }> {
  const q = new URLSearchParams({ connectionId, ...(ref ? { ref } : {}) });
  return apiFetch(`/api/github/repos/${owner}/${repo}/snapshot?${q}`);
}

// ── Architecture investigations (AI reading the code) ──────────────────

export type FindingRelation =
  | 'calls'
  | 'reads-writes'
  | 'caches'
  | 'publishes'
  | 'consumes'
  | 'uses';

/** A fact the investigator established, with evidence (see the server's investigationTools.ts). */
export interface InvestigationFinding {
  from: string;
  fromName: string;
  relation: FindingRelation;
  target: {
    name: string;
    kind: 'service' | 'datastore' | 'cache' | 'queue' | 'external';
    technology?: string;
    detail?: 'database' | 'topic' | 'queue';
    repository?: string;
    component?: string;
  };
  summary: string;
  evidence: Array<{ repository: string; path: string; line?: number; quote?: string }>;
  confidence: 'high' | 'medium' | 'low';
  rule?: import('@mavisdraw/compat').TechnologyRule;
  status: 'new' | 'accepted' | 'dismissed';
}

export interface InvestigationData {
  id: string;
  repository: string;
  crossRepo: boolean;
  status: 'running' | 'done' | 'stopped' | 'failed';
  findings: InvestigationFinding[];
  summary: string | null;
  error: string | null;
  usage: { turns?: number; reads?: number; searches?: number };
  createdAt: string;
  finishedAt: string | null;
}

export type InvestigationEvent =
  | { type: 'started'; id: string; reach: string; leads: number }
  | { type: 'progress'; text: string }
  | { type: 'finding'; index: number; finding: InvestigationFinding }
  | {
      type: 'finished';
      status: 'done' | 'stopped' | 'failed';
      summary: string | null;
      error?: string;
    };

/**
 * Run an investigation; its progress and findings arrive through `onEvent`
 * as they happen (the response is newline-delimited JSON). Aborting the
 * signal stops it on the server too.
 */
export async function apiRunInvestigation(
  projectId: string,
  crossRepo: boolean,
  onEvent: (e: InvestigationEvent) => void,
  signal: AbortSignal,
  /** In a map of several repositories: which one to start from. */
  repository?: string,
): Promise<void> {
  const token = await getFreshAccessToken();
  const response = await fetch(`${API_BASE}/api/projects/${projectId}/investigations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    body: JSON.stringify({ crossRepo, ...(repository ? { repository } : {}) }),
    signal,
  });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new ApiError(body.error ?? 'Request failed', response.status);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered += value;
    let newline: number;
    while ((newline = buffered.indexOf('\n')) >= 0) {
      const line = buffered.slice(0, newline).trim();
      buffered = buffered.slice(newline + 1);
      if (line) onEvent(JSON.parse(line) as InvestigationEvent);
    }
  }
}

export function apiLatestInvestigation(
  projectId: string,
): Promise<{ investigation: InvestigationData | null }> {
  return apiFetch(`/api/projects/${projectId}/investigations/latest`);
}

export function apiSetFindingStatus(
  projectId: string,
  investigationId: string,
  index: number,
  status: InvestigationFinding['status'],
): Promise<{ finding: InvestigationFinding }> {
  return apiFetch(
    `/api/projects/${projectId}/investigations/${investigationId}/findings/${index}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
}

/** Open a pull request adding these findings' rules to the repository's .mavisdraw/topology.yml. */
export function apiOpenRulesPullRequest(
  projectId: string,
  investigationId: string,
  findings: number[],
): Promise<{ url: string; number: number }> {
  return apiFetch(`/api/projects/${projectId}/investigations/${investigationId}/rules-pr`, {
    method: 'POST',
    body: JSON.stringify({ findings }),
  });
}

// ── Coding agents (MCP): access tokens and proposed map updates ──

/** Where coding agents connect (Streamable HTTP MCP endpoint). */
/** Absolute: it's pasted into coding agents' settings. */
export const MCP_URL = `${absoluteApiBase()}/api/mcp`;

/** "read": the agent reads maps; "propose": it can also propose updates. */
export type TokenAccess = 'read' | 'propose';

export interface TokenScope {
  access: TokenAccess;
  /** null: every project you can open. */
  projectIds: string[] | null;
}

export interface AccessTokenSummary {
  id: string;
  name: string;
  prefix: string;
  /** "oauth": an agent that signed in through the browser. */
  kind: 'personal' | 'oauth';
  access: TokenAccess;
  projects: Array<{ id: string; name: string }> | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export function apiListTokens(): Promise<{ tokens: AccessTokenSummary[] }> {
  return apiFetch('/api/tokens');
}

export function apiCreateToken(
  name: string,
  scope: TokenScope = { access: 'propose', projectIds: null },
): Promise<{ token: string; summary: AccessTokenSummary }> {
  return apiFetch('/api/tokens', { method: 'POST', body: JSON.stringify({ name, ...scope }) });
}

/** An agent asking to sign in, as the consent page shows it. */
export interface AgentSignInRequest {
  client: { name: string };
  /** Where approving sends the browser: back to this computer, a website, or an app. */
  redirect: { kind: 'local' | 'web' | 'app'; host: string };
  requestedAccess: TokenAccess;
  projects: Array<{ id: string; name: string; role: string }>;
}

export function apiGetAgentSignIn(id: string): Promise<AgentSignInRequest> {
  return apiFetch(`/api/oauth/requests/${encodeURIComponent(id)}`);
}

export function apiApproveAgentSignIn(
  id: string,
  scope: TokenScope,
): Promise<{ redirectTo: string }> {
  return apiFetch(`/api/oauth/requests/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify(scope),
  });
}

export function apiDenyAgentSignIn(id: string): Promise<{ redirectTo: string }> {
  return apiFetch(`/api/oauth/requests/${encodeURIComponent(id)}/deny`, { method: 'POST' });
}

export function apiRevokeToken(id: string): Promise<void> {
  return apiFetch(`/api/tokens/${id}`, { method: 'DELETE' });
}

export interface ProposalData {
  id: string;
  projectId: string;
  diagramId: string;
  source: 'agent' | 'pull_request';
  sourceLabel: string;
  sourceUrl: string | null;
  authorName: string | null;
  description: string;
  changes: import('@mavisdraw/types').ProposedChange[];
  connections: import('@mavisdraw/types').ProposedConnection[];
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: string;
}

// ── Architecture model (docs/model-layer.md) ────────────────

export function apiGetModel(
  projectId: string,
): Promise<{ model: import('@mavisdraw/types').ProjectModel }> {
  return apiFetch(`/api/projects/${projectId}/model`);
}

export function apiUpdateComponent(
  projectId: string,
  componentId: string,
  patch: Partial<import('@mavisdraw/types').ComponentDetails> & { name?: string },
): Promise<{ component: import('@mavisdraw/types').ModelComponent }> {
  return apiFetch(
    `/api/projects/${projectId}/model/components/${encodeURIComponent(componentId)}`,
    { method: 'PUT', body: JSON.stringify(patch) },
  );
}

export function apiSaveRelationship(
  projectId: string,
  relationship: import('@mavisdraw/types').StoredRelationship,
): Promise<{ relationship: import('@mavisdraw/types').ModelRelationship }> {
  return apiFetch(`/api/projects/${projectId}/model/relationships`, {
    method: 'PUT',
    body: JSON.stringify(relationship),
  });
}

export function apiListProposals(projectId: string): Promise<{ proposals: ProposalData[] }> {
  return apiFetch(`/api/projects/${projectId}/proposals`);
}

/**
 * Mark a proposal applied (once the editor has applied it) or dismissed.
 * `key`: the same for a retry, so a lost answer asked again isn't a conflict.
 */
export function apiResolveProposal(
  id: string,
  status: 'applied' | 'dismissed',
  key?: string,
): Promise<{ ok: true }> {
  return apiFetch(`/api/proposals/${id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ status, ...(key ? { key } : {}) }),
  });
}

// ── Published embeds ──

export interface EmbedInfo {
  token: string;
  createdAt: string;
  /** Readers see the links in components' panels as well as the shapes' own. */
  componentLinks: boolean;
}

export function apiGetEmbed(projectId: string): Promise<{ embed: EmbedInfo | null }> {
  return apiFetch(`/api/projects/${projectId}/embed`);
}

/** Publish it, give it a new link (`rotate`), or change what it shows. */
export function apiPublishEmbed(
  projectId: string,
  options: { rotate?: boolean; componentLinks?: boolean } = {},
): Promise<{ embed: EmbedInfo }> {
  return apiFetch(`/api/projects/${projectId}/embed`, {
    method: 'POST',
    body: JSON.stringify(options),
  });
}

export function apiUnpublishEmbed(projectId: string): Promise<void> {
  return apiFetch(`/api/projects/${projectId}/embed`, { method: 'DELETE' });
}

// ── Pull request checks (GitHub App) ──

export function apiGitHubAppStatus(): Promise<{ configured: boolean; installUrl: string | null }> {
  return apiFetch('/api/github-app/status');
}
