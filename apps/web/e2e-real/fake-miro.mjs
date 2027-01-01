// A stand-in for the parts of Miro's REST API (v2) that bringing a board over
// uses, for the real-backend e2e suite, as its reference and its own client
// library (@mirohq/miro-api) describe them: an access token on every request,
// items and connectors a page at a time (at most 50, by cursor), pictures
// behind an address that's good once, signing in with OAuth, and refusing who
// asks too often.
//
// Tests put a board up with POST /__test/board and say how Miro should
// behave with POST /__test/behave; what was asked is at GET /__test/asked.
//
// It can't show how real boards behave: see "Miro" in BACKLOG.md.

import http from 'node:http';
import { randomBytes } from 'node:crypto';

const port = Number(process.env.FAKE_MIRO_PORT ?? 3104);
const clientId = process.env.FAKE_MIRO_CLIENT_ID ?? 'e2e-miro';
const clientSecret = process.env.FAKE_MIRO_CLIENT_SECRET ?? 'e2e-miro-secret';
const here = `http://localhost:${port}`;

/** Access token → what it may do. Tests make their own with /__test/token. */
const tokens = new Map();
/** Refresh token → true (each works once). */
const refreshTokens = new Set();
const codes = new Map();
/** id → { board, items, connectors, groups, mindMap, shapes, pictures: {id: {type, base64}} } */
const boards = new Map();
/** Picture addresses given out, each good for one download. */
const downloads = new Map();
let asked = [];
let behave = { pauses: 0, slowMs: 0 };

const secret = (prefix) => `${prefix}_${randomBytes(12).toString('hex')}`;
const newToken = (scopes = ['boards:read'], boardIds = null) => {
  const token = secret('eyJtaXJv');
  tokens.set(token, { scopes, boardIds });
  return token;
};

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const refuse = (res, status, code, message) =>
  send(res, status, { type: 'error', status, code, message });
async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

/** A page of a list, the way Miro hands them out. */
function page(res, url, list, type) {
  const limit = Number(url.searchParams.get('limit') ?? 10);
  if (!(limit >= 10 && limit <= 50)) {
    return refuse(res, 400, '2.0703', 'limit must be between 10 and 50');
  }
  const cursor = url.searchParams.get('cursor');
  const from = cursor ? Number(Buffer.from(cursor, 'base64url').toString('utf8').split(':')[1]) : 0;
  if (!(from >= 0)) return refuse(res, 400, '2.0703', 'Invalid cursor');
  const data = list.slice(from, from + limit);
  const next = from + limit;
  return send(res, 200, {
    data,
    total: list.length,
    size: data.length,
    limit,
    type: `cursor-list-${type}`,
    ...(next < list.length
      ? { cursor: Buffer.from(`at:${next}`).toString('base64url') }
      : { cursor: '' }),
  });
}

http
  .createServer(async (req, res) => {
    try {
      await answer(req, res);
    } catch (err) {
      console.error('fake Miro:', err);
      send(res, 500, { message: String(err) });
    }
  })
  .listen(port, () => console.log(`fake Miro on ${here}`));

async function answer(req, res) {
  const url = new URL(req.url, here);
  const path = url.pathname;
  if (path === '/health') return send(res, 200, { ok: true });

  // ── For tests ──
  if (path === '/__test/board') {
    const given = await readJson(req);
    boards.set(given.board.id, given);
    return send(res, 200, {});
  }
  if (path === '/__test/token') {
    const { scopes, boardIds } = await readJson(req);
    return send(res, 200, { token: newToken(scopes, boardIds) });
  }
  if (path === '/__test/behave') {
    behave = { pauses: 0, slowMs: 0, ...(await readJson(req)) };
    asked = [];
    return send(res, 200, {});
  }
  if (path === '/__test/end-tokens') {
    // (As when an hour has gone by)
    tokens.clear();
    return send(res, 200, {});
  }
  if (path === '/__test/asked') return send(res, 200, asked);

  // ── Signing in ──
  if (path === '/oauth/authorize') {
    if (url.searchParams.get('client_id') !== clientId) return refuse(res, 400, 'x', 'client_id');
    const code = secret('code');
    const back = url.searchParams.get('redirect_uri');
    codes.set(code, back);
    const state = encodeURIComponent(url.searchParams.get('state') ?? '');
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(
      `<h1>Miro: may MavisDraw read your boards?</h1>
       <a href="${back}?code=${code}&state=${state}">Install</a>
       <a href="${back}?error=access_denied&state=${state}">Cancel</a>`,
    );
  }
  if (path === '/v1/oauth/token' && req.method === 'POST') {
    const q = url.searchParams;
    if (q.get('client_id') !== clientId || q.get('client_secret') !== clientSecret) {
      return refuse(res, 401, 'tokenNotProvided', 'Unknown client');
    }
    if (q.get('grant_type') === 'refresh_token') {
      if (!refreshTokens.delete(q.get('refresh_token'))) return refuse(res, 400, 'x', 'Not valid');
    } else {
      const back = codes.get(q.get('code'));
      if (!codes.delete(q.get('code')) || back !== q.get('redirect_uri')) {
        return refuse(res, 400, 'x', 'Not valid');
      }
    }
    const refresh = secret('refresh');
    refreshTokens.add(refresh);
    return send(res, 200, {
      token_type: 'bearer',
      access_token: newToken(),
      refresh_token: refresh,
      // (Nearly over already, so that the next request has to renew it)
      expires_in: behave.shortTokens ? 30 : 3599,
      scope: 'boards:read',
    });
  }

  // ── A picture's own address: no token, and once ──
  if (path.startsWith('/files/')) {
    const picture = downloads.get(path.slice('/files/'.length));
    if (!picture || req.headers.authorization) return refuse(res, 403, 'x', 'Expired');
    downloads.delete(path.slice('/files/'.length));
    res.writeHead(200, { 'content-type': picture.type });
    return res.end(Buffer.from(picture.base64, 'base64'));
  }

  // ── Everything else needs a token ──
  asked.push(path + url.search);
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  const may = tokens.get(token);
  if (!may) return refuse(res, 401, 'tokenNotProvided', 'No authorization token provided');
  if (behave.pauses > 0) {
    behave.pauses--;
    return send(
      res,
      429,
      { message: 'Too many requests' },
      { 'X-RateLimit-Reset': String(Math.ceil(Date.now() / 1000) + 1) },
    );
  }
  if (behave.slowMs) await new Promise((resolve) => setTimeout(resolve, behave.slowMs));
  if (path === '/v1/oauth-token') {
    return send(res, 200, {
      type: 'Bearer',
      organization: { type: 'organization', name: 'Acme', id: '1' },
      team: { type: 'team', name: 'Payments', id: '2' },
      user: { type: 'user', name: 'Sam Reyes', id: '3' },
      createdBy: { type: 'user', name: 'Sam Reyes', id: '3' },
      scopes: may.scopes,
    });
  }
  if (path === '/v2/oauth/revoke' && req.method === 'POST') {
    const given = await readJson(req);
    if (given.clientSecret !== clientSecret) return refuse(res, 401, 'x', 'Unknown client');
    tokens.delete(given.accessToken);
    return send(res, 204);
  }
  const open = (id) => !may.boardIds || may.boardIds.includes(id);
  if (path === '/v2/boards') {
    const query = (url.searchParams.get('query') ?? '').toLowerCase();
    const data = [...boards.values()]
      .map(({ board }) => board)
      .filter(({ id, name }) => open(id) && name.toLowerCase().includes(query));
    return send(res, 200, { data, total: data.length, size: data.length, offset: 0, limit: 20 });
  }

  const [, experimental, id, rest = ''] =
    /^\/v2(-experimental)?\/boards\/([^/]+)(?:\/(.*))?$/.exec(path) ?? [];
  const found = id && boards.get(decodeURIComponent(id));
  if (!found) return refuse(res, 404, '4.0401', 'Board not found');
  if (!open(found.board.id)) return refuse(res, 403, '4.0301', 'Insufficient permissions');
  if (!rest) return send(res, 200, found.board);
  const { items = [], connectors = [], groups = [], mindMap = [], shapes, pictures = {} } = found;
  if (experimental) {
    if (rest === 'mindmap_nodes') return page(res, url, mindMap, 'mindmap');
    if (rest === 'items' && url.searchParams.get('type') === 'shape') {
      return page(res, url, shapes ?? items.filter((item) => item.type === 'shape'), 'items');
    }
    return refuse(res, 400, '2.0703', 'type must be shape');
  }
  if (rest === 'items') return page(res, url, items, 'items');
  if (rest === 'connectors') return page(res, url, connectors, 'connectors');
  if (rest === 'groups') return page(res, url, groups, 'groups');
  const picture = pictures[/^resources\/images\/(\d+)$/.exec(rest)?.[1]];
  if (picture && url.searchParams.get('redirect') === 'false') {
    const key = secret('file');
    downloads.set(key, picture);
    return send(res, 200, { type: 'resource_redirect', url: `${here}/files/${key}` });
  }
  return refuse(res, 404, '4.0401', 'Not found');
}
