# Development

Working on MavisDraw itself. The rules for changes are in [CLAUDE.md](../CLAUDE.md); what's known and
not yet done is in [BACKLOG.md](../BACKLOG.md).

## Prerequisites

- **Node.js** 22 or later
- **pnpm** 10 or later (`corepack enable` to use the version pinned in `package.json`)

## Getting started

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

## Project structure

```
mavisdraw/
├── apps/
│   ├── web/                  # React frontend (Vite)
│   │   ├── src/
│   │   │   ├── components/   # UI: canvas, toolbar, comments, dashboard, export…
│   │   │   ├── stores/       # Zustand state stores
│   │   │   ├── hooks/        # Custom React hooks
│   │   │   ├── layout/       # Auto-layout and placing new shapes
│   │   │   ├── repo/         # Turning a repository into a map
│   │   │   ├── versions/     # Comparing versions
│   │   │   └── services/     # API client layer
│   │   ├── e2e/              # Playwright tests against a mocked API
│   │   ├── e2e-real/         # Playwright tests against the real API and Postgres
│   │   └── media/            # Takes the README's pictures and film from the app
│   └── server/               # Fastify backend API
│       └── src/
│           ├── routes/       # REST API routes (auth, projects, diagrams, sharing)
│           ├── db/           # Drizzle ORM schema and migrations
│           ├── services/     # Business logic (auth, diagrams, sharing)
│           ├── middleware/   # Auth and rate limiting middleware
│           └── ws/           # Hocuspocus WebSocket collaboration server
├── packages/
│   ├── types/                # Shared TypeScript type definitions
│   ├── math/                 # Geometry and math utilities
│   ├── llm/                  # Maps as text for language models, read and written
│   ├── export/               # Drawing, and files: SVG, PNG, PDF, .mavisdraw
│   └── compat/               # Other formats (draw.io, Excalidraw, Mermaid, Miro) and repositories
├── plugins/mavisdraw/        # The Claude Code plugin (check-map and draw-map skills)
├── deploy/                   # Self-hosting with Docker Compose
├── docs/
├── docker-compose.yml        # Local dev services (Postgres)
├── .github/workflows/        # CI and releases
└── render.yaml               # Render deployment blueprint (one service: app and API)
```

## Testing

### Unit tests

Unit tests use [Vitest](https://vitest.dev/), in every package.

```bash
# Run all unit tests
pnpm run test

# Run tests in watch mode (from a specific package)
cd packages/math && pnpm vitest
cd apps/web && pnpm vitest
```

### Browser tests

End-to-end tests use [Playwright](https://playwright.dev/) and test the full application in a real browser.

```bash
# Install Playwright browsers (first time only)
npx playwright install --with-deps chromium

# Run e2e tests (starts dev server automatically)
cd apps/web && pnpm run test:e2e

# Run with UI mode for debugging
cd apps/web && npx playwright test --ui

# Run the suite against the real API and Postgres (docker compose up -d postgres)
cd apps/web && pnpm run test:e2e:real
```

## CI/CD

GitHub Actions runs on every push to `main` and on pull requests:

- **Lint** — ESLint across all packages
- **Type Check** — TypeScript compilation check
- **Unit Tests** — Vitest across all packages
- **Build** — Full production build
- **E2E (mocked API)** — Playwright browser tests (after build)
- **E2E (real backend + Postgres)** — the same browser against the real API and database
- **Docker images** — builds the self-hosted images and starts them

See [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) for the full configuration.

## How it's built

- [Design system](design-system.md): colours, type and components of the interface
- [Model layer](model-layer.md): components, relationships, and the diagrams that draw them
- [Maps as Markdown](llm-markdown-syntax.md): the text form agents and the assistant read and write
- [GitHub and the assistant](github-llm-integration.md)

## The README's pictures and film

They're taken from the app itself, by script: see [apps/web/media](../apps/web/media/README.md).

## Tech stack

- **Frontend**: React 19 + TypeScript 5.7 + Vite 6
- **Backend**: Fastify 5 + Drizzle ORM + PostgreSQL
- **Collaboration**: Y.js + Hocuspocus (real-time WebSocket sync)
- **State**: Zustand 5
- **Rendering**: HTML Canvas + Rough.js (sketchy hand-drawn style)
- **Styling**: Tailwind CSS 3
- **Monorepo**: pnpm workspaces + Turborepo
- **Testing**: Vitest (unit) + Playwright (e2e)
