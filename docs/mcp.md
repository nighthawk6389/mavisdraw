# Coding agents (MCP)

MavisDraw serves the team's architecture map to coding agents — Claude Code, Cursor, VS Code,
Windsurf, anything that speaks the [Model Context Protocol](https://modelcontextprotocol.io). Agents
learn which component owns the code they're changing, what it talks to and who depends on it, and
when a change alters the architecture they **propose** a map update. A person reviews and applies it
in the editor; agents never change the map directly.

## Connect an agent

### Sign in from the agent (recommended)

Add the server without any token; the first time the agent connects, it opens your browser to sign in
to MavisDraw:

**Claude Code**

```sh
claude mcp add --transport http mavisdraw https://<your-api-host>/api/mcp
```

**Cursor, VS Code and others** (MCP JSON settings)

```json
{
  "mcpServers": {
    "mavisdraw": { "type": "http", "url": "https://<your-api-host>/api/mcp" }
  }
}
```

The browser shows which agent is asking and where approving will send you (back to the agent on
your computer, or the site or app it named). You choose what it may do:

- **Read maps, propose updates and create new maps** (what agents ask for by default), or **only read maps**;
- **every map you can open**, or **only the maps you choose**.

Only approve a sign-in you just started yourself. The connection appears in **Connect a coding
agent** as _signed in_, with its limits, and **Disconnect** ends it at once.

### Or use an access token

For agents that can't open a browser (CI jobs, older clients):

1. In MavisDraw, click **Connect a coding agent** on the dashboard (or ⌘K → _Connect a coding
   agent…_).
2. Name a token ("Claude Code on my laptop"), choose what it may do and on which maps, and create it.
   It's shown once.
3. Paste the setup it gives you:

   ```sh
   claude mcp add --transport http mavisdraw https://<your-api-host>/api/mcp \
     --header "Authorization: Bearer mdw_…"
   ```

   or, in MCP JSON settings, add `"headers": { "Authorization": "Bearer mdw_…" }` next to the `url`.

An agent acts as you, within the limits you chose: it sees the maps you can open (or only the chosen
ones) and can propose updates where you can edit, unless it's read-only. A read-only connection
isn't offered `propose_update`, `propose_map` or `create_map` at all. One that proposes can also
create new maps (`create_map`), each a project of its own that the person owns; one limited to
chosen maps can't. A person's agents create at most **20 maps a day** between them (over the last
24 hours); after that `create_map` says when the next can be made, and proposing changes to existing
maps carries on. Revoke a token in the same dialog; it stops working on the
next request.

## Tools

| Tool                | What it does                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_projects`     | Projects you can open, your role, and the repository a map was generated from                                                                           |
| `read_architecture` | A project's map as Markdown — components, connections, nested diagrams, linked folders — or one nested diagram and what's under it                      |
| `find_component`    | Components by name, or by a file/folder path: returns the component that owns that code (most specific first), where it sits, its links and connections, and its component id |
| `get_component`     | One component of the architecture model (by id, name or code path): kind, description, technology, owner, links, code, every diagram it's drawn on, what it's part of and contains, and its dependencies and dependents across all levels (see [the model](model-layer.md)) |
| `propose_update`    | Add, connect, disconnect, restyle, rename or remove components on one diagram, by name or component id, and set or remove what they and their connections link to (`relink`: a page, another diagram, a shape on one). New ones are a `component`, `datastore`, `queue`, `system` (with its own nested diagram) or `external` (someone else's system, drawn as one), or any shape or pattern (`topic`, `gateway`, `cache`…). A new system can come with what's inside it (`contents`, as Markdown, whose links can go anywhere on the map), links can go to what the same proposal adds, and an existing shape can be drawn as another type or become a system. Names and connection labels take [formats](llm-markdown-syntax.md#formats) (bold, code, links…), `text` is what goes under a name (a short list), and `relabel` changes what's under a component's name or what a connection says. `tables` adds [tables](llm-markdown-syntax.md#tables), or changes what they say, what's in their cells and [how they look](llm-markdown-syntax.md#how-a-table-looks) (colours, stripes, sizes); connections can join their rows (`fromRow`, `toRow`). Waits for review |
| `propose_map`       | The map as it should be, as the Markdown `read_architecture` gave, edited: proposes the differences (shapes to add as written, remove, rename or draw as another type; new systems with everything inside them, linked to the rest of the map; names, the text under them and connection labels to change or format; connections to add or remove; links to set or remove; tables to add, remove, colour or change, by row, column and cell), one proposal per diagram that changes. Say what was renamed in `renamed`; otherwise it works renames out from what stayed the same, and says so. Waits for review |
| `create_map`        | A new project the person owns, from a map written in MavisDraw's Markdown, laid out level by level as an import is; returns its link and what reads badly on each level. Not for connections limited to chosen maps |
| `check_code`        | Check a checkout against the map it was made from: what changed in its architecture, whether the map shows it yet (with the files that say so), and the update it needs; with `propose: true`, files that update for review. Takes what the check-map skill's script prints (below) |

Proposals appear live in the editor under **Proposals** (and ⌘K → _Proposed map updates_), with the
agent's description and exactly what would change. **Apply** makes it one undoable step on the
diagram it targets; **Dismiss** drops it. Only people who can edit the project can do either.

## Check your code against the map (Claude Code plugin)

The MavisDraw plugin for Claude Code adds a **check-map** skill: Claude checks the repository
you're working in against its map, as a [pull request check](pr-checks.md) would, before there's a
pull request and without a GitHub App.

```sh
claude plugin marketplace add nighthawk6389/mavisdraw
claude plugin install mavisdraw@mavisdraw
```

(Connect Claude Code to MavisDraw first, as above.) Then ask Claude to "check the architecture
map", or run `/mavisdraw:check-map`. It:

1. runs the skill's script in the checkout: `node analyze.mjs` lists the files (git's list,
   tracked and new) and reads build files, compose, Kubernetes manifests, Helm charts, Terraform, example env files and
   Spring config, the same analysis MavisDraw does when it [maps a repository](topology.md). In
   services that use a message broker it also reads source files, for the
   [names of topics and queues](topology.md#topics-and-queues-named-in-code). It never reads `.env`,
   and sends nothing itself: it prints the architecture it found, never code;
2. finds the project made from this repository (`list_projects` says what each map was made from:
   a repository, several, or a folder) and calls `check_code` with what the script printed;
3. reads the files behind each change the map doesn't show yet, to explain it ("billing now
   consumes `order-placed`: `consumer.ts` subscribes on startup"), or says when one looks wrong;
4. offers to look into what the rules couldn't explain (an in-house library, a host none of the
   services answer to) by reading the code, and to write rules for `.mavisdraw/topology.yml` if you
   agree;
5. with your agreement, calls `check_code` again with `propose: true` and a description for the
   reviewer. The proposal waits in **Proposals** like any other; a newer check from the same
   connection replaces one still waiting.

`check_code` compares the checkout with the map's saved baseline (the code as it was when the map
was made, or last marked up to date), so changes merged since then count too. For a map of several
repositories it checks the one the checkout is, among the others as the map saw them. A fork (same
name, another owner) is checked and said to be one; a checkout of another repository is refused.

The script is a bundle of the analyzer, generated from `packages/compat/src/repo/skillCli.ts`
(`pnpm --filter @mavisdraw/compat run build:skill`); a test fails if the committed one is out of
date, and another runs it on a real git checkout.

## Details

- **Endpoint:** `POST /api/mcp`, Streamable HTTP, stateless (each request carries the token; any
  server instance can answer). `GET`/`DELETE` return 405.
- **Auth:** `Authorization: Bearer mdw_…`, a personal token or one issued by signing in. Only SHA-256
  hashes of tokens are stored.
- **Signing in** is OAuth 2.1 as the MCP specification describes it:
  - a request without a valid token gets `401` with `WWW-Authenticate: Bearer
    resource_metadata="…/.well-known/oauth-protected-resource/api/mcp"` (RFC 9728);
  - authorization server metadata is at `/.well-known/oauth-authorization-server` (RFC 8414);
  - agents register themselves at `/api/oauth/register` (RFC 7591). They are all public clients
    (`token_endpoint_auth_method: none`), so PKCE with `S256` is required;
  - redirect addresses must be `https`, `http` back to this computer (any port), or an app's own
    scheme; never `javascript:`, `data:` or the like;
  - the consent page is `/connect-agent` in the web app. Codes last a minute and work once;
  - access tokens last an hour and are renewed with a refresh token, which works once (each use
    hands out a new one) and lapses after 60 days without use;
  - revoke with `/api/oauth/revoke` (RFC 7009) or from the dialog;
  - scopes are `mcp:read` and `mcp:propose`. An agent that asks only for `mcp:read` can't be granted
    more.
- **Self-hosting:** the agent finds the metadata under `/.well-known/oauth-…` on the API's address,
  so a proxy in front of the API must pass those paths on. The bundled nginx and Caddy
  configurations do.
- **`check_code` input:** the analyzer's model, bounded (2,000 components and resources, 500
  dependencies and links each, 20 pieces of evidence per link). The script says which format it
  sends; a server that can't read it says to update the plugin.
- **Limits:** 120 MCP requests per minute per IP; 20 tokens and 20 signed-in agents per person (the
  least recently used sign-in goes); 100 pending proposals per project.
- Diagram labels are written by people, so tool output tells the agent to treat them as data.
