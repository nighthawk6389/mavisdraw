# MavisDraw

A web-based diagramming application with nested/drill-down diagram support. Double-click shapes to drill into child diagrams while maintaining high-level views.

## Tech Stack

- **Frontend**: React 19 + TypeScript 5.7 + Vite 6
- **Backend**: Fastify 5 + Drizzle ORM + PostgreSQL
- **Collaboration**: Y.js + Hocuspocus (real-time WebSocket sync)
- **State**: Zustand 5
- **Rendering**: HTML Canvas + Rough.js (sketchy hand-drawn style)
- **Styling**: Tailwind CSS 3
- **Monorepo**: pnpm workspaces + Turborepo
- **Testing**: Vitest (unit) + Playwright (e2e)

## Prerequisites

- **Node.js** 22 or later
- **pnpm** 10 or later (`corepack enable` to use the version pinned in `package.json`)

## Getting Started

```bash
# Install dependencies
pnpm install

# Start Postgres (requires Docker)
docker compose up -d postgres

# Start both frontend and backend dev servers
pnpm run dev
# Frontend: http://localhost:3000
# Backend:  http://localhost:3001
```

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm run dev` | Start all dev servers (frontend :3000, backend :3001) |
| `pnpm run build` | Build all packages for production |
| `pnpm run test` | Run unit tests across all packages |
| `pnpm run lint` | Lint all packages with ESLint |
| `pnpm run typecheck` | Type-check all packages |
| `cd apps/web && pnpm run test:e2e` | Run Playwright e2e tests (mocked API) |
| `cd apps/web && pnpm run test:e2e:real` | Run e2e tests against the real API + Postgres |
| `cd apps/server && pnpm run db:migrate` | Apply database migrations (`apps/server/drizzle`) |
| `cd apps/server && pnpm run db:generate --name <change>` | Create a migration after editing `schema.ts` |
| `cd apps/server && pnpm run db:seed` | Seed database with sample data |

## Project Structure

```
mavisdraw/
├── apps/
│   ├── web/              # React frontend (Vite)
│   │   ├── src/
│   │   │   ├── components/   # UI components (Canvas, Toolbar, Collaboration)
│   │   │   ├── stores/       # Zustand state stores
│   │   │   ├── hooks/        # Custom React hooks
│   │   │   └── services/     # API client layer
│   │   └── e2e/              # Playwright e2e tests
│   └── server/           # Fastify backend API
│       └── src/
│           ├── routes/       # REST API routes (auth, projects, diagrams, sharing)
│           ├── db/           # Drizzle ORM schema + migrations
│           ├── services/     # Business logic (auth, diagrams, sharing)
│           ├── middleware/    # Auth + rate limiting middleware
│           └── ws/           # Hocuspocus WebSocket collaboration server
├── packages/
│   ├── types/            # Shared TypeScript type definitions
│   └── math/             # Geometry & math utilities
├── docker-compose.yml    # Local dev services (Postgres, Redis)
├── .github/workflows/    # CI pipeline (lint, test, build)
└── render.yaml           # Render deployment blueprint (one service: app + API)
```

## Testing

### Unit Tests

Unit tests use [Vitest](https://vitest.dev/) and cover the math utilities and Zustand stores.

```bash
# Run all unit tests
pnpm run test

# Run tests in watch mode (from a specific package)
cd packages/math && pnpm vitest
cd apps/web && pnpm vitest
```

### E2E Tests

End-to-end tests use [Playwright](https://playwright.dev/) and test the full application in a real browser.

```bash
# Install Playwright browsers (first time only)
npx playwright install --with-deps chromium

# Run e2e tests (starts dev server automatically)
cd apps/web && pnpm run test:e2e

# Run with UI mode for debugging
cd apps/web && npx playwright test --ui
```

## Deployment

MavisDraw is a full-stack application with a React frontend and a Fastify API backend. Deployment requires both services plus a PostgreSQL database.

### Self-hosted (Docker)

Run it on your own server with Docker Compose. One address serves everything, and HTTPS through
the bundled Caddy is optional:

```bash
cd deploy
./setup.sh https://draw.example.com    # once: .env with fresh secrets
docker compose --profile https up -d
```

See [docs/self-hosting.md](docs/self-hosting.md) for email (SMTP), single sign-on
([OpenID Connect](docs/sso.md)), GitHub and GitHub Enterprise, backups and upgrades. Images are
published to GHCR when a `v*` tag is pushed (`release.yml`).

### Render

The included `render.yaml` Blueprint deploys the full stack: one web service that serves the app,
its API and the live collaboration socket on the same address, and a Postgres database. One
address keeps the session cookie first-party (so a reload keeps you signed in) and lets the app
refuse to be framed by other sites while the embed viewer can be.

**First-time setup:**

1. Go to [dashboard.render.com](https://dashboard.render.com)
2. Click **New** > **Blueprint**
3. Connect your GitHub repository
4. Render reads `render.yaml` and creates:
   - **mavisdraw-api** — web service (the app and its API)
   - **mavisdraw-db** — PostgreSQL database

`DATABASE_URL` is wired from the database; `COOKIE_SECRET` and `JWT_SECRET` are generated. The
app's address is the service's own (`RENDER_EXTERNAL_URL`); set `APP_URL` if you give it your own
domain. Coming from the earlier blueprint with a separate static site: see
[docs/render.md](docs/render.md).

**Manual setup (if not using Blueprint):**

1. **PostgreSQL database**: note the connection string
2. **Web Service**:
   - Build: `pnpm install && VITE_API_URL= VITE_WS_URL= pnpm turbo run build --filter=@mavisdraw/server --filter=@mavisdraw/web`
   - Pre-deploy: `node apps/server/dist/db/migrate.js`
   - Start: `node apps/server/dist/index.js`
   - Env: `DATABASE_URL`, `WEB_DIST=apps/web/dist`, `COOKIE_SECRET`, `JWT_SECRET`,
     `NODE_ENV=production`, `TRUST_PROXY=1`

## Operations

- `GET /api/health` — liveness (the process is up). `GET /api/ready` — readiness (the database
  answers); Render's health check uses it.
- Logs are JSON with a request id per request (returned as `x-request-id`); credentials are redacted.
  Server errors (5xx) return a generic message plus that id, never internal details.
- Error reporting is optional: set `SENTRY_DSN` (server) and `VITE_SENTRY_DSN` (web). The browser
  SDK loads after startup, so it isn't in the main bundle.
- In production the server refuses to start without real secrets — see `apps/server/src/config.ts`.
- Email (invites and @mentions): `MAIL_PROVIDER=resend` or `postmark` with `MAIL_FROM` and
  `RESEND_API_KEY` / `POSTMARK_SERVER_TOKEN`. Development prints emails to the server log;
  without a provider in production, invite links are shown in the app to copy instead.

## CI/CD

GitHub Actions runs on every push to `main` and on pull requests:

- **Lint** — ESLint across all packages
- **Type Check** — TypeScript compilation check
- **Unit Tests** — Vitest across all packages
- **Build** — Full production build
- **E2E Tests** — Playwright browser tests (after build)

See `.github/workflows/ci.yml` for the full configuration.

## Keyboard Shortcuts

`Mod` is ⌘ on macOS and Ctrl elsewhere.

| Key | Action |
|-----|--------|
| `?` | Every shortcut on one page |
| `V` / `H` | Select / Hand (pan) tool |
| `R` `E` `D` `B` `U` `L` `A` `P` `X` `T` `N` `F` `O` `C` | Rectangle, Ellipse, Diamond, Datastore, Queue, Line, Arrow, Pen, Eraser, Text, Sticky note, Frame, Portal, Comment |
| `Q` | Keep the tool after drawing |
| `A` / `L`, then click, click… | Draw a connector point by point; double-click, `Enter` or `Escape` ends it (a drag draws a straight one) |
| `Space` (hold) | Temporary pan |
| Mouse wheel / pinch | Zoom (trackpad two-finger scroll pans) |
| Right-drag / right-click | Pan / context menu (`Shift+F10` or the Menu key from the keyboard) |
| `Shift+1` / `Shift+2` | Zoom to fit / zoom to selection |
| `Mod+=` `Mod+-` `Mod+0` | Zoom in / out / reset to 100% |
| Arrow keys (`Shift` = 10px) | Nudge selection |
| `Mod+Z` / `Mod+Shift+Z` | Undo / redo (one step per gesture; never undoes collaborators) |
| `Mod+C` `Mod+X` `Mod+V` `Mod+D` | Copy, cut, paste at cursor (works across tabs), duplicate |
| `Mod+Shift+V` | Paste in place (where the copied shapes were) |
| `Mod+Alt+C` / `Mod+Alt+V` | Copy one shape's style / paste it onto the selection |
| `Alt+Arrow` | Duplicate beside the selection, in that direction |
| `Alt+A` `Alt+H` `Alt+D` | Align left / centres / right (whole groups move as one) |
| `Alt+W` `Alt+V` `Alt+S` | Align top / middles / bottom |
| `Shift+Alt+H` / `Shift+Alt+V` | Equal gaps across / down |
| `Shift+H` / `Shift+V` | Flip horizontally / vertically |
| `Shift+Alt+C` | Copy selection as PNG |
| `Mod+]` / `Mod+[` | Bring forward / send backward (`Shift` = to front / back) |
| `Mod+G` / `Mod+Shift+G` | Group / ungroup |
| `Mod+Shift+L` | Lock / unlock |
| `Delete` / `Backspace` | Delete selected (labels go with their shape; what's in a frame stays, unless you pick "Delete frame and contents" in its menu) |
| `Mod+A` / `Escape` | Select all / deselect |
| `Mod+K` | Search: jump to any shape or diagram at any depth, or run a command |
| `Enter` | Drill into the selected portal, or edit the selected shape's / connector's label or frame's name |
| `Tab` while writing on a sticky note | Another note beside it |
| `Tab` / `Enter` in a table's cell | The next cell / the one below; past the last one, a new row (`Shift+Enter`: a new line in the cell) |
| `Mod+D` with a table's rows, columns or cells picked | Copy the rows or columns beside themselves; fill the cells from the first |
| `Mod+B` `Mod+I` `Mod+U` | Bold, italic, underline: while writing, or the selection's text (colours and marker pens are in the bar above it) |
| `T`, then click or drag | Text as wide as its words, or a box they wrap in |
| `Mod+Shift+8` `Mod+Shift+7` | Bulleted, numbered list (or start a line with `- ` or `1. `; `Tab` nests an item) |
| `Mod+Alt+K` | Link the shape to a web page or another diagram; the badge at its corner opens it |
| `Ctrl/Cmd+↑`, or `Alt+↑` with nothing selected | Zoom back out to the parent diagram |
| `Alt+1` | Diagram tree (it opens by itself for projects with several diagrams) |
| `M` / `Shift+Alt+D` | Overview map / dark mode (both also in the toolbar's View menu) |
| Double-click a connector | Add or edit its label ("REST", "publishes"...) |
| `Shift+Alt+T` | Tidy up: auto-layout the diagram (or the selection) along its connections |

### Getting started

New accounts land on **Map your system in minutes**: map a repository, explore a sample (an online
shop, three levels deep), or start from a template. **New Project** offers the same templates —
C4, microservices, AWS web app, event-driven, data pipeline, SaaS platform — each a nested map you
can drill into. On an empty map, the bar at the bottom (or ⌘K → *Insert a template…*) adds one.

### Tables

The **table button** in the toolbar draws one: click for three columns and three rows, or drag for as
many as fit. Click the table, then a cell, and type. Drag the lines between columns and rows to size
them (double-click fits a column to its words), the grips to reorder them, and use the **+** between
or after them to add more; right-click has the rest, titles along the top or down the side included.
A cell has its own colour, alignment and text formatting; a table can be striped, compact (for the
columns of a database, say), and have only some of its lines. Right-click a column to sort by it (numbers by size, dates by time; titles stay on top), or
press `Mod+D` to copy the picked rows, or fill the picked cells from the first.
Copy cells from Excel or Google Sheets, colours and all, and paste them into a table, or onto the canvas
for a new one; or drop a CSV file there, and save a table as one from its menu. Two people can fill in
one table at once, each seeing which cells the other is in; a comment on a cell stays with it.
Draw a connector to a row or column (`customer_id` in Orders to `id` in Customers) and it stays there as
rows come, go and move. Drop a note or any shape in a cell and it's in it: the cell makes room, and the
shape goes along when the table, its row or its column does. A table turns like any shape, with what's
in its cells, and works the same turned.
Tables go to and from draw.io (its entity shapes and tables written in HTML come in as tables too)
and Markdown, and are drawn in every picture and embed.

### Architecture shapes, patterns and icons

**Datastore** (B) and **Queue** (U) are tools of their own, and there's a shape for each of the
patterns programmers draw ([docs/patterns.md](docs/patterns.md)): topics, event streams, dead-letter
queues, message buses, routers, splitters, aggregators, translators, filters and gateways; caches,
object storage, search indexes and warehouses; outside systems, people, web and mobile apps,
functions and scheduled jobs. The **shapes button** (S) has the general ones: hexagon, pill, cloud,
document, star, block arrows and the rest. The **library** (▦ in the toolbar) has the patterns,
with what each one means, and the common services of AWS, Google Cloud, Azure and Kubernetes:
search ("dlq", "postgres", "s3", "pod") and click to add one. **Drawn as** in the style panel turns
any box into a pattern, and any shape can carry an icon (style panel → *Icon*). Maps generated from
a repository, and updates proposed by coding agents and PR checks, draw a Kafka topic as an event
stream, `orders-dlq` as a dead-letter queue, Redis as a cache and Stripe as an outside system, from
the same catalog. Icons are from [Lucide](https://lucide.dev) (ISC); there are no vendor logos.

### Map ⇄ code

**Code** (or ⌘K → *Map a repository…*) turns a repository — a GitHub repo, or a folder on your
computer — or several repositories, up to a whole organization, into a nested architecture map. With
several, the top level shows each repository and where they meet (shared topics, databases, outside
services, calls between them), and each opens to its own map. For one repository: a level per
service and package, linked to its folder, its main folders inside, and what each one talks to —
the databases it reads and writes, the
Redis it caches in, the Kafka topics and RabbitMQ queues it publishes to or consumes, the services
it calls. Mapping reads build files in every major ecosystem (npm, Python, Go, Maven, Gradle,
Cargo, .NET), `docker-compose`, Kubernetes manifests, Helm charts, Terraform, example `.env` files and Spring config —
never a real `.env` — and, only in services that use a message broker, source code for the names of
their topics and queues (`source: false` turns that off). In-house technology is taught in `.mavisdraw/topology.yml`; see
[docs/topology.md](docs/topology.md). For what no rule knows — another team's service behind an
in-house library, a topic published through a wrapper — **Investigate** has AI read the code (and, if you
allow it, the organization's other repositories) and report each finding with the lines it came
from, to add to the map or dismiss; what it learns can go back to the repository as rules in a
pull request. Later, **Check against the code** lists what changed since —
new or removed packages, a service that starts consuming a topic, a new database — each with a
one-click fix, then **Mark map as up to date**.

### Pull request checks

With the MavisDraw GitHub App installed, every pull request on a mapped repository gets one comment
(kept current) saying which components it touches and how it changes the architecture, with a
proposed map update waiting under **Proposals** for one-click review. See
[docs/pr-checks.md](docs/pr-checks.md).

### Coding agents (MCP)

**Connect a coding agent** (dashboard, or ⌘K) gives Claude Code, Cursor and other MCP clients
read access to your maps: they look up which component owns the file they're changing
(`find_component`), read the architecture, and **propose** updates when a change alters it. Proposals
show up live under **Proposals** in the editor for someone to apply or dismiss. Agents sign in
through the browser (OAuth), or use an access token; either can be read-only or limited to chosen
maps. The **MavisDraw plugin for Claude Code** adds a check-map skill: Claude checks the repository
you're in against its map, explains what changed, and proposes the update, with no GitHub App to set
up (`claude plugin marketplace add nighthawk6389/mavisdraw`, then
`claude plugin install mavisdraw@mavisdraw`). See [docs/mcp.md](docs/mcp.md).

### Embeds

**Share → Embed** publishes a map read-only: an iframe readers can click into (docs, wikis, Notion),
and a README image that stays current, with a dark-theme variant. See [docs/embeds.md](docs/embeds.md).

### Diagram as code

Paste a Mermaid flowchart (from a README, PR or design doc) straight onto the canvas, or use
**Search → Import…**, or import a `.mmd` file. Every `subgraph` becomes a portal you can
drill into, links that cross subgraphs are drawn between the right portals, and every level is
auto-laid out — a flat README diagram becomes a navigable, multi-level map.

Everything Mermaid 13 reads in a flowchart is read here: shapes by name (`db@{ shape: cyl }`), signs
and icons, Markdown and HTML in labels, line ends (`--o`, `--x`) and colours (`style`, `classDef`,
`linkStyle`). **Export → Mermaid** writes them back in the syntax older versions know too, so it
shows in a GitHub README, and pasted back into MavisDraw it's the same map.

A Mermaid `erDiagram` becomes a table for each entity, with its keys, types and comments. Each
relationship is a crow's-foot connector between the rows it's about: from `customers.id` to
`orders.customer_id`, not just from one table to the other. **Export → Mermaid** writes a diagram of
database tables as an `erDiagram`, and any other as a flowchart.

### Working together

- **Every project and nested diagram has a URL** (`/p/:project/d/:diagram`) — paste it in Slack and
  teammates land on the same level.
- **Share links** (`Share` → Create Link): a view link opens the map read-only for anyone who has it,
  without an account; an edit link adds whoever opens it, once signed in. Links can expire
  or be revoked, which ends viewing through them; people they already added keep their access.
- **Invite by email** (in Share, or a workspace's Members): people with an account get access at
  once; anyone else gets an invite link that works only for their address and is claimed when they
  sign up.
- **Workspaces** share every project inside them with the team (members edit; admins manage), and
  the dashboard groups projects into Recent, Yours, Shared with you, each workspace, and folders.
  An owner can hand a project to someone else and stay on as admin.
- **Single sign-on**: a self-hosted server can sign people in with the company's identity provider
  (Okta, Entra ID, Google Workspace, Keycloak; any OpenID Connect provider), limited to the
  company's email domains, and optionally with passwords turned off ([docs/sso.md](docs/sso.md)).
- **Live editing** merges per property: one person can move a shape while another recolours it.
  Undo only ever undoes your own changes, and never reverts a property a teammate changed after you.
- **Present** turns the map into a guided tour: **Generate from map** makes one stop per level,
  top-down, or add views by hand. Arrow keys fly between stops, drilling in and out of levels;
  everyone else on the project can **Follow** along, wherever they are in the map.
- **Offline**: edits made without a connection are kept in the browser — even if you close the tab —
  and saved when you're back. If a teammate changed the same shape meanwhile, theirs is kept and
  you're told.
- **Viewers** can pan, zoom, select, copy and drill through every level, but can't change anything
  (enforced on the server too).
- **Comments** (`C`, then click a shape or anywhere): the pin sticks to the shape, `@` mentions a
  teammate and notifies them, and the Comments panel lists threads on every nested level.
  Viewers can comment too.
- **Version history** (`Mod+S`) is shared by everyone on the project. Restoring a version updates
  every open editor live, and the previous state is kept as a backup version. **Compare** shows
  what changed since any version: added, changed and removed shapes are outlined on the canvas, with
  a plain-language list ("Renamed “Auth” → “Auth Service”", "Moved", "Reconnected").

## License

Apache License 2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE).
