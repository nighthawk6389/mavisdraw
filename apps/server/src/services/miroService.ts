import { eq } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { miroConnections } from '../db/schema.js';
import { decrypt, encrypt } from '../utils/encryption.js';
import { readToken, SignedTokenError, signToken } from './signedToken.js';

/**
 * A person's Miro, for bringing its boards here: they paste an access token
 * of a Miro app of theirs, or sign in with Miro where this server has an app
 * there. Their token stays on the server, and is only ever used to read.
 */

export class MiroError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    /** In seconds, when Miro asks for a pause. */
    public retryAfter?: number,
  ) {
    super(message);
    this.name = 'MiroError';
  }
}

export interface MiroConnection {
  /** Whose boards: as Miro calls the person and the team. */
  person: string | null;
  team: string | null;
}

/** Not 401: that says they're signed out of MavisDraw. */
const NOT_CONNECTED = 409;
const TIMEOUT_MS = 30_000;

// ── Tokens, kept encrypted ──────────────────────────────────

/** (Their own key, from the server's secret: Miro needs no setting of its own.) */
const keyForTokens = () => createHmac('sha256', config.jwtSecret).update('miro-token').digest();
const seal = (token: string) => encrypt(token, keyForTokens());

/** A kept token, or null if the server's secret has changed since. */
function unseal(kept: string): string | null {
  try {
    return decrypt(kept, keyForTokens());
  } catch {
    return null;
  }
}

// ── Asking Miro ─────────────────────────────────────────────

/** One request to Miro's API. Only ever to the address in the settings. */
async function ask<T>(
  path: string,
  { token, method = 'GET', body }: { token?: string; method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${config.miro.apiUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      // (A token is never sent on to another address)
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MiroError('Miro isn’t answering. Try again in a moment.', 502);
  }
  if (!response.ok) throw refusal(response);
  try {
    return (response.status === 204 ? undefined : await response.json()) as T;
  } catch {
    throw new MiroError('Miro’s answer can’t be read. Try again in a moment.', 502);
  }
}

function refusal(response: Response): MiroError {
  switch (response.status) {
    case 400:
      return new MiroError('Miro didn’t take that. Try again.', 400);
    case 401:
      return new MiroError(
        'Miro no longer accepts this connection. Connect it again.',
        NOT_CONNECTED,
      );
    case 403:
      return new MiroError('Your Miro account isn’t allowed to read this board.', 403);
    case 404:
      return new MiroError('There’s no such board, or your Miro account can’t open it.', 404);
    case 429:
      return new MiroError('Miro asks for a pause. Try again in a minute.', 429, pauseOf(response));
    default:
      return new MiroError('Miro can’t answer this right now. Try again in a moment.', 502);
  }
}

/** How long Miro wants to be left alone, in seconds: a time of day, or it doesn't say. */
function pauseOf({ headers }: Response): number {
  const after = Number(headers.get('retry-after'));
  if (after > 0) return Math.min(60, Math.ceil(after));
  const reset = Number(headers.get('x-ratelimit-reset')) - Date.now() / 1000;
  return reset > 0 ? Math.min(60, Math.ceil(reset)) : 5;
}

// ── Connecting ──────────────────────────────────────────────

interface TokenInfo {
  team?: { name?: string };
  user?: { name?: string };
  scopes?: string[];
}

/** Whether people can sign in with Miro here, rather than paste a token. */
export const canSignIn = (): boolean => !!config.miro.clientId;

/** Keep a token that works. */
async function connect(
  userId: string,
  token: string,
  kept: { refreshToken?: string; expiresAt?: Date; signedIn: boolean },
): Promise<MiroConnection> {
  const info = await ask<TokenInfo>('/v1/oauth-token', { token }).catch((err) => {
    if (err instanceof MiroError && err.statusCode === NOT_CONNECTED) {
      throw new MiroError('Miro doesn’t know this token. Copy it again, whole.', 400);
    }
    throw err;
  });
  if (Array.isArray(info.scopes) && !info.scopes.some((scope) => /^boards?:read$/.test(scope))) {
    throw new MiroError(
      'This token may not read boards. In your Miro app, tick boards:read, install it again and copy the new token.',
      400,
    );
  }
  const values = {
    accessToken: seal(token),
    refreshToken: kept.refreshToken ? seal(kept.refreshToken) : null,
    expiresAt: kept.expiresAt ?? null,
    signedIn: kept.signedIn,
    person: nameIn(info.user?.name),
    team: nameIn(info.team?.name),
    updatedAt: new Date(),
  };
  await db
    .insert(miroConnections)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: miroConnections.userId, set: values });
  return { person: values.person, team: values.team };
}

const nameIn = (name: unknown): string | null =>
  typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : null;

/** Connect with an access token the person made in Miro. */
export const connectWithToken = (userId: string, token: string): Promise<MiroConnection> =>
  connect(userId, token, { signedIn: false });

const STATE = 'miro-sign-in';

/** Where the person allows it in Miro. */
export function authorizeUrl(userId: string): string {
  if (!canSignIn()) throw new MiroError('Signing in with Miro isn’t set up on this server.', 400);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.miro.clientId,
    redirect_uri: config.miro.redirectUri,
    state: signToken(STATE, { u: userId }, 10 * 60_000),
  });
  return `${config.miro.webUrl}/oauth/authorize?${params}`;
}

interface Granted {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

/** Trade a code, or a refresh token, for an access token. */
async function grant(params: Record<string, string>) {
  const query = new URLSearchParams({
    ...params,
    client_id: config.miro.clientId,
    client_secret: config.miro.clientSecret,
  });
  const given = await ask<Granted>(`/v1/oauth/token?${query}`, { method: 'POST' });
  if (!given?.access_token) throw new MiroError('Miro didn’t give access. Try again.', 502);
  return {
    accessToken: given.access_token,
    refreshToken: given.refresh_token || undefined,
    expiresAt: given.expires_in ? new Date(Date.now() + given.expires_in * 1000) : undefined,
  };
}

/** Connect with the code Miro sends back once the person has allowed it. */
export async function connectWithCode(
  userId: string,
  code: string,
  state: string,
): Promise<MiroConnection> {
  let started: Record<string, string>;
  try {
    started = readToken(STATE, state);
  } catch (err) {
    if (!(err instanceof SignedTokenError)) throw err;
    throw new MiroError('That took too long. Connect Miro again.', 400);
  }
  if (started.u !== userId) {
    throw new MiroError('Another account started this. Connect Miro again.', 400);
  }
  const { accessToken, ...kept } = await grant({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.miro.redirectUri,
  });
  return connect(userId, accessToken, { ...kept, signedIn: true });
}

const connectionOf = (userId: string) =>
  db.query.miroConnections.findFirst({ where: eq(miroConnections.userId, userId) });

export async function getConnection(userId: string): Promise<MiroConnection | null> {
  const kept = await connectionOf(userId);
  return kept && unseal(kept.accessToken) ? { person: kept.person, team: kept.team } : null;
}

export async function disconnect(userId: string): Promise<void> {
  const kept = await connectionOf(userId);
  if (!kept) return;
  await db.delete(miroConnections).where(eq(miroConnections.userId, userId));
  // Access they gave by signing in ends in Miro too. (A token they made and
  // pasted is theirs: they may use it elsewhere.)
  const token = kept.signedIn && canSignIn() ? unseal(kept.accessToken) : null;
  if (!token) return;
  await ask('/v2/oauth/revoke', {
    token,
    method: 'POST',
    body: {
      accessToken: token,
      clientId: config.miro.clientId,
      clientSecret: config.miro.clientSecret,
    },
  }).catch(() => undefined);
}

/** (A token that runs out in less than this is renewed first) */
const NEARLY_OUT_MS = 60_000;
const nearlyOut = (at: Date | null) => !!at && at.getTime() < Date.now() + NEARLY_OUT_MS;

/** The person's token, renewed if it has run out. */
async function tokenFor(userId: string): Promise<string> {
  const again = new MiroError('Connect Miro first.', NOT_CONNECTED);
  const kept = await connectionOf(userId);
  if (!kept) throw again;
  if (!nearlyOut(kept.expiresAt)) {
    const token = unseal(kept.accessToken);
    if (!token) throw again;
    return token;
  }
  // One request renews it, and the others that came with it wait for that: a
  // refresh token works once
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(miroConnections)
      .where(eq(miroConnections.userId, userId))
      .for('update');
    if (!row) throw again;
    const token = unseal(row.accessToken);
    if (token && !nearlyOut(row.expiresAt)) return token;
    const refresh = row.refreshToken && unseal(row.refreshToken);
    if (!refresh) throw new MiroError('Your Miro connection has run out. Connect it again.', 409);
    const fresh = await grant({ grant_type: 'refresh_token', refresh_token: refresh }).catch(
      (err) => {
        if (!(err instanceof MiroError) || err.statusCode === 429 || err.statusCode >= 500)
          throw err;
        throw new MiroError('Your Miro connection has run out. Connect it again.', 409);
      },
    );
    await tx
      .update(miroConnections)
      .set({
        accessToken: seal(fresh.accessToken),
        refreshToken: fresh.refreshToken ? seal(fresh.refreshToken) : row.refreshToken,
        expiresAt: fresh.expiresAt ?? null,
        updatedAt: new Date(),
      })
      .where(eq(miroConnections.userId, userId));
    return fresh.accessToken;
  });
}

// ── Reading boards ──────────────────────────────────────────

export interface MiroBoardSummary {
  id: string;
  name: string;
  team: string | null;
  modifiedAt: string | null;
}

interface GivenBoard {
  id?: string;
  name?: string;
  modifiedAt?: string;
  team?: { name?: string };
}

const boardIn = (board: GivenBoard): MiroBoardSummary => ({
  id: String(board.id ?? ''),
  name: nameIn(board.name) ?? 'Untitled',
  team: nameIn(board.team?.name),
  modifiedAt: board.modifiedAt ?? null,
});

const inPath = encodeURIComponent;

/** Boards the person can open, by what's typed, the last changed first. */
export async function listBoards(userId: string, query: string): Promise<MiroBoardSummary[]> {
  const params = new URLSearchParams({ limit: '20', sort: 'last_modified' });
  if (query) params.set('query', query);
  const token = await tokenFor(userId);
  const { data } = await ask<{ data?: GivenBoard[] }>(`/v2/boards?${params}`, { token });
  return (Array.isArray(data) ? data : []).map(boardIn).filter((board) => board.id);
}

export async function getBoard(userId: string, boardId: string): Promise<MiroBoardSummary> {
  const token = await tokenFor(userId);
  return boardIn(await ask<GivenBoard>(`/v2/boards/${inPath(boardId)}`, { token }));
}

/** What a board is read as, a page at a time. */
const PARTS = {
  items: '/v2/boards/:id/items',
  // Miro gives flowchart shapes' names only here
  shapes: '/v2-experimental/boards/:id/items?type=shape',
  connectors: '/v2/boards/:id/connectors',
  groups: '/v2/boards/:id/groups',
  'mind-map': '/v2-experimental/boards/:id/mindmap_nodes',
} as const;

export type MiroPart = keyof typeof PARTS;
export const isPart = (part: string): part is MiroPart => Object.hasOwn(PARTS, part);
/** (Experiments of Miro's, which may end: a board comes without them) */
const EXTRA = new Set<MiroPart>(['shapes', 'groups', 'mind-map']);

export interface MiroPage {
  data: unknown[];
  /** Where the next page starts; null for the last. */
  cursor: string | null;
  total: number | null;
}

export async function getBoardPart(
  userId: string,
  boardId: string,
  part: MiroPart,
  cursor?: string,
): Promise<MiroPage> {
  const url = new URL(PARTS[part].replace(':id', inPath(boardId)), config.miro.apiUrl);
  url.searchParams.set('limit', '50');
  if (cursor) url.searchParams.set('cursor', cursor);
  const token = await tokenFor(userId);
  const page = await ask<{ data?: unknown[]; cursor?: string; total?: number }>(
    url.pathname + url.search,
    { token },
  ).catch((err) => {
    const gone = err instanceof MiroError && [400, 403, 404].includes(err.statusCode);
    if (gone && EXTRA.has(part)) return { data: [], cursor: undefined, total: 0 };
    throw err;
  });
  const data = Array.isArray(page?.data) ? page.data : [];
  return {
    data,
    // (One that says it goes on with nothing in it doesn't)
    cursor: data.length > 0 && typeof page.cursor === 'string' && page.cursor ? page.cursor : null,
    total: typeof page?.total === 'number' ? page.total : null,
  };
}

// ── Pictures ────────────────────────────────────────────────

const PICTURE = /^image\/(png|jpeg|gif|webp|svg\+xml)$/;
const MOST_BYTES = 15 * 1024 * 1024;

/**
 * A picture on a board, by the address the board gives for it (in Miro's API,
 * and nowhere else). Miro answers that with another address, good for a
 * minute, that needs no token.
 */
export async function getPicture(
  userId: string,
  boardId: string,
  address: string,
): Promise<{ type: string; bytes: Buffer }> {
  const none = new MiroError('There’s no such picture on this board.', 404);
  const url = URL.canParse(address) ? new URL(address) : null;
  const under = `/v2/boards/${inPath(boardId)}/`;
  const path = url && url.pathname.replace(/%3D/gi, '=').replace(under.replace(/%3D/gi, '='), '');
  const own =
    url?.origin === new URL(config.miro.apiUrl).origin && /^resources\/[\w/-]+$/.test(path!);
  if (!own) throw none;

  const token = await tokenFor(userId);
  for (const format of ['original', 'preview']) {
    const at = await ask<{ url?: string }>(`${under}${path}?format=${format}&redirect=false`, {
      token,
    });
    const picture = await download(at?.url);
    if (picture === 'too-large') continue;
    if (!picture) break;
    return picture;
  }
  throw none;
}

async function download(
  address: string | undefined,
): Promise<{ type: string; bytes: Buffer } | 'too-large' | null> {
  if (!address || !URL.canParse(address)) return null;
  // (Plain http only where the API itself is: a stand-in for it)
  const { protocol } = new URL(address);
  if (protocol !== 'https:' && protocol !== new URL(config.miro.apiUrl).protocol) return null;
  let response: Response;
  try {
    response = await fetch(address, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new MiroError('Miro isn’t answering. Try again in a moment.', 502);
  }
  if (!response.ok || !response.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    // (Leaving the loop ends the download)
    if (size > MOST_BYTES) return 'too-large';
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const said = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const type = PICTURE.test(said) ? said : kindOf(bytes);
  return type ? { type, bytes } : null;
}

/** What a picture is by how it starts, when it comes without saying. */
function kindOf(bytes: Buffer): string | null {
  const start = bytes.subarray(0, 12).toString('latin1');
  if (start.startsWith('\x89PNG')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('GIF8')) return 'image/gif';
  if (start.startsWith('RIFF') && start.endsWith('WEBP')) return 'image/webp';
  return null;
}
