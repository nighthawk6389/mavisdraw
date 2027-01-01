import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env.MIRO_CLIENT_ID = 'miro-app';
process.env.MIRO_CLIENT_SECRET = 'miro-secret';

/** The one person's connection, as the table would have it. */
const { table } = vi.hoisted(() => ({
  table: { row: undefined as Record<string, unknown> | undefined },
}));
vi.mock('../db/client.js', () => {
  const set = (values: object) => ({
    where: async () => void (table.row = { ...table.row, ...values }),
  });
  let turn = Promise.resolve<unknown>(undefined);
  const db = {
    query: { miroConnections: { findFirst: async () => table.row } },
    insert: () => ({
      values: (values: object) => ({
        onConflictDoUpdate: async () => void (table.row = { ...table.row, ...values }),
      }),
    }),
    delete: () => ({ where: async () => void (table.row = undefined) }),
    select: () => ({
      from: () => ({ where: () => ({ for: async () => (table.row ? [table.row] : []) }) }),
    }),
    update: () => ({ set }),
    // (One at a time, as the row's lock has it)
    transaction: (run: (tx: unknown) => Promise<unknown>) => {
      const mine = turn.then(() => run(db));
      turn = mine.catch(() => undefined);
      return mine;
    },
  };
  return { db };
});

const miro = await import('../services/miroService.js');

const BOARD = 'uXjVNwXbyXg=';
const API = 'https://api.miro.com';

interface Asked {
  url: URL;
  method: string;
  token: string | null;
  redirect?: string;
  body?: unknown;
}
let asked: Asked[];
type Answers = Record<string, unknown | ((asked: Asked) => unknown)>;

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** Miro, answering each address (by its path) as given. */
function answer(answers: Answers) {
  vi.stubGlobal('fetch', async (address: string | URL, init: RequestInit = {}) => {
    const url = new URL(address);
    const ask: Asked = {
      url,
      method: init.method ?? 'GET',
      token: new Headers(init.headers).get('authorization'),
      redirect: init.redirect,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    asked.push(ask);
    const given = answers[url.pathname];
    const result = typeof given === 'function' ? given(ask) : given;
    if (result instanceof Response) return result;
    return result === undefined ? json({}, 404) : json(result);
  });
}

const TOKEN_INFO = {
  '/v1/oauth-token': {
    type: 'Bearer',
    team: { id: '1', name: 'Payments' },
    user: { id: '2', name: 'Sam Reyes' },
    scopes: ['boards:read'],
  },
};
const connect = async () => {
  answer(TOKEN_INFO);
  await miro.connectWithToken('user-1', 'pasted-token');
  asked = [];
};

beforeEach(() => {
  table.row = undefined;
  asked = [];
});

describe('Connecting Miro', () => {
  it('keeps a token that works, encrypted, and says whose it is', async () => {
    answer(TOKEN_INFO);
    expect(await miro.connectWithToken('user-1', 'pasted-token')).toEqual({
      person: 'Sam Reyes',
      team: 'Payments',
    });
    expect(asked[0]).toMatchObject({ token: 'Bearer pasted-token', redirect: 'error' });
    expect(JSON.stringify(table.row)).not.toContain('pasted-token');
    expect(await miro.getConnection('user-1')).toEqual({ person: 'Sam Reyes', team: 'Payments' });
  });

  it('keeps none that doesn’t work, or may not read boards', async () => {
    answer({ '/v1/oauth-token': json({ message: 'no' }, 401) });
    await expect(miro.connectWithToken('user-1', 'wrong-token')).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('doesn’t know this token'),
    });
    answer({ '/v1/oauth-token': { scopes: ['boards:write'] } });
    await expect(miro.connectWithToken('user-1', 'other-token')).rejects.toThrow(/boards:read/);
    expect(table.row).toBeUndefined();
  });

  it('is asked for again when the kept token can’t be read any more', async () => {
    table.row = { accessToken: 'ab:cd:ef', person: 'Sam', team: null, expiresAt: null };
    expect(await miro.getConnection('user-1')).toBeNull();
    answer({});
    await expect(miro.listBoards('user-1', '')).rejects.toMatchObject({ statusCode: 409 });
    expect(asked).toEqual([]);
  });

  it('ends without touching a pasted token in Miro, which may be used elsewhere', async () => {
    await connect();
    await miro.disconnect('user-1');
    expect(table.row).toBeUndefined();
    expect(asked).toEqual([]);
  });
});

describe('Signing in with Miro', () => {
  const signIn = async (expires_in?: number) => {
    const state = new URL(miro.authorizeUrl('user-1')).searchParams.get('state')!;
    answer({
      ...TOKEN_INFO,
      '/v1/oauth/token': { access_token: 'first', refresh_token: 'again', expires_in },
    });
    await miro.connectWithCode('user-1', 'the-code', state);
    return state;
  };

  it('goes to Miro and comes back with a code only the same person can use', async () => {
    const url = new URL(miro.authorizeUrl('user-1'));
    expect(url.origin + url.pathname).toBe('https://miro.com/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('miro-app');
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/oauth\/miro\/callback\.html$/);
    expect(url.toString()).not.toContain('miro-secret');

    const state = await signIn();
    expect(asked[0].url.searchParams.get('code')).toBe('the-code');
    expect(asked[0].url.searchParams.get('client_secret')).toBe('miro-secret');
    await expect(miro.connectWithCode('user-2', 'the-code', state)).rejects.toThrow(/Another/);
    await expect(miro.connectWithCode('user-1', 'the-code', 'made.up')).rejects.toThrow(
      miro.MiroError,
    );
  });

  it('renews a token that has run out, once for all that wait for it', async () => {
    await signIn(1);
    asked = [];
    let renewed = 0;
    answer({
      '/v1/oauth/token': ({ url }: Asked) => {
        expect(url.searchParams.get('refresh_token')).toBe('again');
        return { access_token: `fresh-${++renewed}`, refresh_token: 'next', expires_in: 3600 };
      },
      '/v2/boards': { data: [] },
    });
    await Promise.all([1, 2, 3].map(() => miro.listBoards('user-1', '')));
    expect(renewed).toBe(1);
    expect(asked.filter(({ url }) => url.pathname === '/v2/boards')).toMatchObject(
      Array(3).fill({ token: 'Bearer fresh-1' }),
    );
  });

  it('is asked for again when it can’t be renewed, but not when Miro is down', async () => {
    await signIn(1);
    answer({ '/v1/oauth/token': json({}, 400) });
    await expect(miro.listBoards('user-1', '')).rejects.toMatchObject({ statusCode: 409 });
    answer({ '/v1/oauth/token': json({}, 503) });
    await expect(miro.listBoards('user-1', '')).rejects.toMatchObject({ statusCode: 502 });
  });

  it('ends in Miro too when they disconnect, and here even if Miro is down', async () => {
    await signIn();
    asked = [];
    answer({ '/v2/oauth/revoke': json({}, 500) });
    await miro.disconnect('user-1');
    expect(table.row).toBeUndefined();
    expect(asked).toMatchObject([
      { method: 'POST', url: { pathname: '/v2/oauth/revoke' }, body: { accessToken: 'first' } },
    ]);
  });
});

describe('Reading a board', () => {
  beforeEach(connect);
  const items = `/v2/boards/${encodeURIComponent(BOARD)}/items`;

  it('lists boards by what’s typed', async () => {
    answer({
      '/v2/boards': {
        data: [{ id: BOARD, name: ' Checkout ', team: { name: 'Payments' }, modifiedAt: 'x' }, {}],
      },
    });
    expect(await miro.listBoards('user-1', 'check')).toEqual([
      { id: BOARD, name: 'Checkout', team: 'Payments', modifiedAt: 'x' },
    ]);
    expect(asked[0].url.searchParams.get('query')).toBe('check');
  });

  it('comes a page at a time, until there’s no more', async () => {
    answer({
      [items]: ({ url }: Asked) =>
        url.searchParams.get('cursor') === 'two'
          ? { data: [{ id: '2' }], total: 2, cursor: '' }
          : { data: [{ id: '1' }], total: 2, cursor: 'two' },
    });
    const first = await miro.getBoardPart('user-1', BOARD, 'items');
    expect(first).toEqual({ data: [{ id: '1' }], total: 2, cursor: 'two' });
    const last = await miro.getBoardPart('user-1', BOARD, 'items', 'two');
    expect(last.cursor).toBeNull();
    expect(asked.every(({ url }) => url.searchParams.get('limit') === '50')).toBe(true);
  });

  it('comes without what Miro may stop giving, but not without its items', async () => {
    answer({});
    expect(await miro.getBoardPart('user-1', BOARD, 'mind-map')).toMatchObject({ data: [] });
    expect(await miro.getBoardPart('user-1', BOARD, 'shapes')).toMatchObject({ data: [] });
    await expect(miro.getBoardPart('user-1', BOARD, 'items')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('says what’s wrong in words, and how long to wait', async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 20);
    answer({ [items]: json({}, 429, { 'x-ratelimit-reset': reset }) });
    const slow = await miro.getBoardPart('user-1', BOARD, 'items').catch((err) => err);
    expect(slow.statusCode).toBe(429);
    expect(slow.retryAfter).toBeGreaterThan(15);
    expect(slow.retryAfter).toBeLessThanOrEqual(21);

    // (Not 401, which would sign them out of MavisDraw)
    answer({ [items]: json({}, 401) });
    await expect(miro.getBoardPart('user-1', BOARD, 'items')).rejects.toMatchObject({
      statusCode: 409,
    });
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('fetch failed')));
    await expect(miro.getBoardPart('user-1', BOARD, 'items')).rejects.toMatchObject({
      statusCode: 502,
    });
  });
});

describe('A board’s pictures', () => {
  beforeEach(connect);
  const path = `/v2/boards/${encodeURIComponent(BOARD)}/resources/images/345`;
  const PNG = Buffer.from('\x89PNG\r\n\x1a\n and more', 'latin1');
  const file =
    (bytes: BodyInit, type = 'image/png') =>
    () =>
      new Response(bytes, { headers: type ? { 'content-type': type } : {} });

  it('come from where Miro keeps them, without the token', async () => {
    answer({ [path]: { url: 'https://files.example.com/p.png' }, '/p.png': file(PNG) });
    // (As Miro writes it, its = and all)
    const given = `${API}/v2/boards/${BOARD}/resources/images/345?format=preview&redirect=false`;
    const picture = await miro.getPicture('user-1', BOARD, given);
    expect(picture).toEqual({ type: 'image/png', bytes: PNG });
    expect(asked[0].url.search).toBe('?format=original&redirect=false');
    expect(asked[1]).toMatchObject({ token: null });
  });

  it('come from nowhere but that board in Miro', async () => {
    answer({});
    for (const address of [
      'https://evil.example.com/v2/boards/x/resources/images/1',
      `https://api.miro.com.evil.example.com/v2/boards/${BOARD}/resources/images/1`,
      `${API}/v2/boards/other/resources/images/1`,
      `${API}/v2/boards/${BOARD}/members`,
      `${API}/v2/boards/${BOARD}/resources/../../../v1/oauth-token`,
      'not an address',
    ]) {
      await expect(miro.getPicture('user-1', BOARD, address), address).rejects.toMatchObject({
        statusCode: 404,
      });
    }
    expect(asked).toEqual([]);
  });

  it('come smaller when they’re too large, and not at all when they’re no picture', async () => {
    const large = new Uint8Array(16 * 1024 * 1024);
    answer({
      [path]: ({ url }: Asked) => ({
        url: `https://files.example.com/${url.searchParams.get('format')}`,
      }),
      '/original': file(large),
      '/preview': file(PNG, ''),
    });
    const given = `${API}${path}`;
    expect(await miro.getPicture('user-1', BOARD, given)).toEqual({
      type: 'image/png',
      bytes: PNG,
    });

    answer({
      [path]: { url: 'https://files.example.com/page' },
      '/page': file('<html>', 'text/html'),
    });
    await expect(miro.getPicture('user-1', BOARD, given)).rejects.toMatchObject({
      statusCode: 404,
    });
    answer({ [path]: { url: 'http://169.254.169.254/latest' } });
    await expect(miro.getPicture('user-1', BOARD, given)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
