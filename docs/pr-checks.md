# Pull request checks

When a map was generated from a GitHub repository, every pull request on that repository can be
checked against it. The MavisDraw GitHub App comments on the PR (one comment, kept up to date as
commits are pushed) with:

- **which components it touches** — each changed file is matched to the component whose folder
  contains it, most specific first, with links into the map;
- **how it changes the architecture** — new or removed packages and apps, new dependencies and
  calls between them, a service that starts reading a database, caching in Redis, publishing to or
  consuming a topic or queue, or calling an outside service (from build files, `docker-compose`,
  Kubernetes manifests, Helm charts, Terraform, example `.env` files and Spring config at the PR's base and head; see
  [topology.md](topology.md)) — and whether the map shows that yet;
- a link to **review the proposed map update**: it waits in the editor's **Proposals** panel for
  someone with edit access to apply (one undoable step) or dismiss. A new push replaces it.

No GitHub App, or not a pull request yet? The [check-map skill](mcp.md#check-your-code-against-the-map-claude-code-plugin)
does the same check from a checkout on your computer, through Claude Code.

What's read is file lists, manifests and configuration, and, in services that use a message broker,
source code for the names of topics and queues (a repository can
[turn that off](topology.md#topics-and-queues-named-in-code)) — never a `.env` file, and no code is
kept or shown. A repository's own rules in `.mavisdraw/topology.yml` are read from the PR's branch too, so a
PR that teaches MavisDraw about in-house technology is checked with what it teaches. A PR that changes that
file also hears which of its rules MavisDraw had to skip, and why (the check is then neutral).

The result is also a **check** on the PR's latest commit, *MavisDraw architecture map*: green when
the map already shows what the PR changes, **neutral** when it doesn't yet (with a link to the
proposed update). It never fails, so it can't block a merge.

Apps registered before checks existed don't have the *Checks* permission: GitHub asks the
organization (or account) to accept it under **Settings → GitHub Apps**. Until then the comment
still works, and the server logs once per repository that the check was refused.

## Set up (once per MavisDraw server)

1. Open `https://<your-api-host>/api/github-app/setup` (add `?org=<your-org>` to have the app owned by
   an organization) and click **Create the GitHub App**. GitHub asks you to confirm.
2. The page you return to shows four environment variables — `GITHUB_APP_ID`, `GITHUB_APP_SLUG`,
   `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_PRIVATE_KEY`. Add them to the API service (on Render: its
   **Environment** tab) and redeploy. They're shown only once.
3. Install the app on the repositories your maps come from (the link is on that page, and in each
   map's **Code** dialog).

The app asks for read access to code and metadata, write access to pull requests (for its comment),
and pull request events. For GitHub Enterprise, also set `GITHUB_APP_WEB_URL` (your server) and
`GITHUB_APP_API_URL` (`https://<server>/api/v3`).

## Which maps are checked

A map's pull requests are checked only when it was linked to the repository by someone who speaks
for both sides: a **project owner or admin whose GitHub connection can push to the repository**.
MavisDraw asks GitHub when the link is saved, records the host, and re-checks at least daily through
the linker's own connection; if they lose push access or their project role, checks turn off for that
map. Anyone else (an editor, or someone who can only read a public repository) can still link a map
for drift checks in the editor, but it never feeds pull-request comments — the **Code** dialog says
so.

Everything the comment shows from a map or a repository (project and component names, diagram
titles, package names) is escaped: it can't add links, images, HTML or @mentions. The comment names
the map's components and links to it; people need MavisDraw access to open it. Maps linked before
these rules existed are picked up again once an owner/admin re-links them (**Code → Check against
the code → Mark map as up to date**).

**Maps of several repositories** are checked on pull requests to any of their repositories that the
linker can push to (each is verified on its own). The PR's repository is analyzed at its base and
head among the others as the map last saw them, so the comment says "billing now consumes
order-placed (Kafka topic)" when only billing changed, and the proposed update goes on that
repository's level.

### Turning checks off for a map

Project owners and admins can switch pull request checks off (and on again) for a map in the
**Code** dialog. A repository whose maps all have checks off gets no comment and no check.

## Details

- Webhook: `POST /api/github-app/webhook`, verified with `X-Hub-Signature-256`. It answers at once
  and checks in the background (GitHub gives up after 10 seconds); pushes to the same PR are
  checked one at a time, in order.
- Events: `pull_request` — `opened`, `synchronize`, `reopened`, `ready_for_review`.
- Limits: up to 3,000 changed files and 200 manifests and configuration files per PR, and 100 source files (besides those it changes).
