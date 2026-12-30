# Deploying

MavisDraw is a full-stack application with a React frontend and a Fastify API backend. Deployment requires both services plus a PostgreSQL database.

## Self-hosted (Docker)

Run it on your own server with Docker Compose. One address serves everything, and HTTPS through
the bundled Caddy is optional:

```bash
cd deploy
./setup.sh https://draw.example.com    # once: .env with fresh secrets
docker compose --profile https up -d
```

See [self-hosting.md](self-hosting.md) for email (SMTP), single sign-on
([OpenID Connect](sso.md)), GitHub and GitHub Enterprise, backups and upgrades. Images are
published to GHCR when a `v*` tag is pushed (`release.yml`); until there's a release, or to run the
checkout you have, add `--build` to `docker compose up`.

## Render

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
[render.md](render.md).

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
