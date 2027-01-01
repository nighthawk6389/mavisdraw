# Backlog

## From the 2026-11 product audit (see `ROADMAP.md` §2–§4 for full context)

### Data integrity (P0)

- ~~REST autosave and Hocuspocus both write `diagrams.elements`~~ — fixed in Phase 3: while a room is live, Y.js owns elements (CRDT state persisted in `diagrams.yjs_state`), REST writes merge into the live doc by version, and snapshot restore goes through the live doc.
- ~~Whole-element `Y.Map` replacement~~ — fixed: per-property writes (`ws/ydocElements.ts`, `src/collab/ydocElements.ts`).
- ~~Version history is IndexedDB-only~~ — fixed: shared server-side versions.
- ~~Undo can revert a teammate's later change to the same property~~ — fixed: undo/redo apply per property and skip any property a collaborator changed since (`stores/history.ts` `applyValues`).

### Security (P0)

- ~~GitHub client secret exfiltration / SSRF via client-supplied `enterpriseUrl`~~ — fixed: hosts are allowlisted (github.com plus one operator-configured Enterprise server, each with its own OAuth app; `resolveGitHubHost`).
- ~~Viewers can write over WebSocket~~ — fixed: viewers connect with `connection.readOnly`, and the editor is read-only for them.
- ~~Production seeds `demo@mavisdraw.dev` / `password123`~~ — fixed: the production build no longer seeds, and `db/seed.ts` refuses to run when `NODE_ENV=production`.
- ~~**No password reset, so an address can't be reclaimed**~~: fixed. "Forgot your password?" emails a one-hour, single-use link. Resetting confirms the address, signs out every session and hands over waiting invites, so the real owner can take back a squatted account. Servers without email make links with `cli/resetLink.js`. Since then, an account left unconfirmed for 30 days with nothing in it (no projects, workspaces, diagrams, versions or comments) is removed: its address goes to whoever signs up with it next, and a sweep at sign-up (at most hourly) clears the rest (`services/unconfirmedAccounts.ts`). Only where the server sends email.
- ~~**Share links never expire** and can't be revoked individually~~ — fixed: a link can last a day, a week, a month (the default) or forever, and each one can be revoked from the Share dialog, which says when each expires. Past its expiry a link joins nobody new (410); people who already joined keep access until removed.
- ~~**AI agent:** `browse_code`/`read_file` could read any repo the user's GitHub token can see~~ — fixed: they read only the project's linked repositories (its repo link and its portals' code links, worked out by the server; `services/agentRepos.ts`), on github.com or this server's Enterprise host, with the asking person's own connection. The tools also work now: they used to need a GitHub connection id the model had no way to know.
- ~~OAuth `state` never verified; no env validation and a hard-coded JWT fallback secret; `trustProxy` unset~~ — fixed: `state` is HMAC-signed and bound to user, host and a 10-minute TTL; production refuses to start on missing/weak secrets (`config.ts` `assertValidConfig`); `TRUST_PROXY` is explicit.

### Independent collaboration review (2026-11) — status

Fixed (each with a regression test; two-browser e2e in `apps/web/e2e-real/sync-integrity.spec.ts` and `access.spec.ts`):
- ~~Expired token → silent "Connected" with nothing saved~~ — the socket asks for a fresh token on every (re)connect; an auth rejection drops live status, checks access over REST, refreshes and rejoins with backoff. "Live" now requires authenticated + synced.
- ~~Deleted shapes come back~~ — every delete (including undo-of-create) is a tombstone with a newer version; nothing is written to a fresh doc before its first sync.
- ~~REST saves merge whole elements by edit count~~ — saves carry each element's base version and explicit deletes; an edit applies only if nobody changed the element since, otherwise the client is told and adopts the newer version. Same rules when no room is live (merged through the stored CRDT state). Reads/merges wait for a room that's still loading.
- ~~Unauthenticated memory DoS~~ — 16MB WS message cap, 256KB pre-auth cap, 15s auth timeout.
- ~~Removed members keep editing~~ — permission changes apply to open sockets (revoked: closed with 4403 and sent to the dashboard; downgraded: read-only immediately, UI follows).
- ~~Share link → admin; existing viewer stays viewer on an editor link; public projects 403~~ — fixed.
- ~~Snapshot version race (500); restore backup pruned; auto-snapshots stop after 100 undo steps / snapshot the wrong diagram~~ — fixed.
- ~~Browser Back leaves the project~~ — drill in/out are history entries.
- ~~Diagram list returns every diagram's elements~~ — summaries only.
- ~~Cursor/viewport awareness unthrottled; colour changes on every drill-in~~ — ≤20 updates/s per field; stable colour per user.

Still open:
- ~~**Presence identity is client-asserted**~~ — fixed: the collaboration server notes which signed-in person sent each awareness client (first use owns a client id; only the server or its owner frees it) and tells the room in a stateless message only it can send (`ws/presence.ts`). The app names people, cursors and colours from that, never from a client's own awareness state. A client can still move its own cursor and selection however it likes.
- **Y.Doc growth**: tombstones are kept forever; state is stored base64 and rewritten whole on every persist. Needs tombstone compaction (e.g. drop tombstones older than N days on load, re-encode), binary storage, incremental persistence.
- ~~No migrations~~ — fixed: versioned migrations in `apps/server/drizzle`, applied by `db:migrate` / Render's pre-deploy step; databases created with `db:push` are adopted automatically.
- **Single process assumed**: no Redis extension, so two instances during a deploy overlap can both host a room (last persist wins). Add `@hocuspocus/extension-redis` before scaling out.
- ~~**Follow mode doesn't follow across nested diagrams**~~ — fixed: someone leaving a level says where they're going, and whoever follows them goes there too, still following (going elsewhere on your own stops it). Still open: there's no project-wide "who's where" (each level is its own room, so you only see who's on yours).
- **Title/background/layers aren't live** (REST only, last writer wins for those fields).
- ~~**Off-screen undo**~~ — fixed: an undo or redo that changes nothing on the level on screen goes to the level it changes, and says so (`editor/revealUndo.ts`), as Figma does with pages.

### Architecture model follow-ups (docs/model-layer.md)

- ~~**Proposals and PR checks on component ids**~~: done. Adding a component drawn elsewhere shows the same one; connections to other levels are recorded in the model; PR checks see dependencies known anywhere.
- ~~**Inspector column hides shapes on the right**~~: fixed. When the column narrows the canvas, the view scrolls so the selection stays visible (`components/canvas/keepInView.ts`).
- ~~**Component panel actions are separate undo steps from server renames**~~: fixed. Undo and redo of a label rename the component everywhere, like typing it would; a rename from the panel offers Undo in its toast.
- ~~**Tags have no editor yet**~~: done. Tags appear as chips in the component panel (Enter or a comma adds one, × removes it) and are exported to Structurizr.

### Single sign-on follow-ups (docs/sso.md)

- **SAML 2.0** — only OpenID Connect is supported. Some enterprises (older ADFS, Shibboleth) only offer SAML; it needs XML signature checking (`@node-saml/node-saml`) and an SP metadata endpoint.
- **One provider per server** (`config.oidc`). A hosted, multi-company MavisDraw needs SSO per workspace: provider settings stored per workspace (secret encrypted like GitHub tokens), the provider picked by email domain on the sign-in page, and verified domain ownership before a workspace can claim addresses.
- **No deprovisioning** — removing someone at the provider stops new sign-ins, but their refresh session lasts up to 30 days. SCIM (`/scim/v2/Users`), or at least an admin "sign out everywhere" for an account, would close that. Back-channel logout from the provider isn't handled either.
- **Groups aren't mapped** — the provider's `groups` claim could put people into workspaces or roles on first sign-in instead of waiting for invites.
- **No way to see or unlink a linked identity** in account settings (`user_identities`); an admin has to delete the row.

### Second independent review (2026-11, `308bc3c..730bf7e`) — status

Fixed: C1 (REST autosave reverting teammates' work), H1 (unverified emails receiving invites), H2 (ReDoS in the PR-check manifest parser), H3 (cross-tenant PR-comment injection), M1 (SVG embed rendered per request), M2 (`TRUST_PROXY=true` spoofable), M4 (collaborator emails visible to public viewers), M5 (project move/privatize ignored open sockets), M9 (repo links never re-verified), M11 (signals loaded whole diagrams), L1 (admins granting admin, fixed on the testing branch), L2 (any bot's comment edited), L3 (MCP limit error hidden).

Still open:
- ~~**M3 — outbound email can be abused**~~: fixed (`services/emailLimits.ts`). Invite and @mention emails are capped per sender and per recipient in rolling windows; past a cap only the email is skipped (the inviter gets the link, mentions still notify in the app). Mentions from people who aren't on the project (a public project's viewers) send no email. The caps live in process memory, like the other rate limits.
- ~~**M6 — a version restore with no live room writes old versions and no tombstones**~~: fixed. A restore with no room open now goes through the stored CRDT state, so what the version doesn't have is deleted there and a tab with an older copy can't bring it back (`e2e-real/sync-integrity.spec.ts`).
- ~~**M7 — the non-live REST merge is an unlocked read-modify-write**~~: fixed. Every write from outside a live room (a save, a restore, a rename) goes through `services/diagramContents.ts`: under a per-diagram lock that a room opening meanwhile waits for, and a row lock (`SELECT … FOR UPDATE`). A room that just closed has its pending save run first. Twelve simultaneous saves all land (`e2e-real/diagrams-api.spec.ts`). The lock is per process, like the rest of the live state.
- ~~**M8 — the offline journal is per project, not per user or tab**~~: fixed (`services/offlineJournal.ts`). Each tab keeps its own journal per account and project; a tab opening the project takes over the journals of tabs that are gone (Web Locks, or a BroadcastChannel ping where locks aren't available, e.g. plain-http self-hosts). Signing out asks if there are unsaved edits on the device, then discards that account's journals. Edits for a level that doesn't load are kept until it does. Also fixed on the way: joining a room overwrote a restored edit of an existing shape with the room's older copy (the initial sync now goes through the version-aware merge only).
  - Still open: signing out while offline can't clear the session cookie (the server never gets the logout), so reloading signs the same account back in. A client-side "signed out" marker checked before the silent refresh would close that.
- ~~**M10 — proposal claim/apply gaps**~~: fixed. The editor applies a proposal first (all or nothing: a failure part-way puts the canvas back), only onto a diagram that loaded, then marks it applied with a key, so a retry after a lost answer is "done" rather than "taken". If someone else marked it applied a moment earlier, this editor's copy is undone. Settled proposals can't be reopened (`status: 'pending'` is refused).
- **L4–L13** (from the review report), status:
  - Fixed:
    - **secrets only enforced with `NODE_ENV=production`:** the server image sets it.
    - **`CommentLayer` re-rendered on every drag frame:** it now follows only the shapes pins sit on (`pinPositionsKey`), and pins and threads are memoised.
    - **The embed viewer's retry stacked timers:** each try now replaces the last one's timer and listeners.
    - **The pre-auth WebSocket cap was per socket:** at most 50 sockets per address may wait to authenticate (`ws/preAuthLimit.ts`).
    - **Typeahead capture could swallow keys for 1s:** Enter on something without a label (a freehand stroke, an image) no longer starts it, and it stops if no editor opens within two frames.
    - **Pending invites outlived their inviter's access:** an invite only works while whoever sent it could still send it.
  - Improved: **MCP `find_component` loads up to 25 scenes per call.** Each project's components are reused for 20 s, so searches in a row are cheap. A cold search still loads them all.
  - Still open:
    - ~~**The app is frameable on Render**~~ and ~~**the refresh cookie isn't sent across Render's two sites**~~: fixed. On Render the API now serves the built app on its own address (`WEB_DIST`, `apps/server/src/webApp.ts`), so the cookie is first-party and the app refuses other sites' frames while `/embed.html` stays frameable. See `docs/render.md` for moving an existing two-service deploy.
    - **Per-process state** (single instance only) is by design for now; see Architecture.

### Third independent review (2026-11-27, `edcb5e1..HEAD`, focus `730bf7e..HEAD`) — all fixed

High, fixed (each with an e2e test that fails without the fix):
1. ~~**Any signed-in user could overwrite labels in other people's projects**~~: a rename patched whatever diagram each element *said* it was on. `loadProjectScene` now puts every element on the diagram it was stored in, and renames only patch the project's own diagrams (`e2e-real/authorization.spec.ts`).
2. ~~**Accepting an invite link confirmed the email address**~~, though the inviter has the link too. It still joins that invite's project, but the address is only confirmed by the emailed confirmation or reset link, or SSO (`e2e-real/email-verification.spec.ts`).
3. ~~**SSO linked to an existing unconfirmed account and left the squatter's way in**~~: such an account is now taken back like a reset: password removed, sessions, tokens and agents ended, open sockets closed (`e2e-real/sso.spec.ts`).
4. ~~**A password reset left access tokens and signed-in agents working**~~: a reset ends sessions, personal tokens, signed-in agents, approved-but-uncollected agent sign-ins and open sockets (`services/accountAccess.ts`). Access tokens already issued (15-minute JWTs, checked without the database) are refused too, per process (`services/accessRevocation.ts`): after a restart, ones issued in the 15 minutes before it work until they expire.

Medium and low, fixed (each with a test that fails without the fix where one could be written):
5. ~~SSO accepted a missing `email_verified`~~: the provider has to say `true`, unless the operator sets `OIDC_TRUST_EMAIL=true` (Entra ID leaves the claim out; docs/sso.md).
6. ~~The pre-auth socket cap stopped counting after the first document authenticated~~: data for documents not authenticated on a socket is budgeted per document name (`ws/socketBudget.ts`, `e2e-real/socket-limits.spec.ts`).
7. ~~A nested diagram created offline was lost with its contents~~: the journal keeps diagrams made on the device until the server confirms them, and recreates them (parents first) on the next open.
8. ~~Behind the bundled nginx on `:8080`, sign-in addresses lost the port~~: nginx passes `$http_host`; checked with nginx in front of the API and in the self-host smoke test.
9. ~~Scene reads loaded `yjs_state`, several times per request~~: only a room starting loads the CRDT state; MCP tools reuse the scene they loaded; embeds read contents only when drawing; the component panel refetches the model at most every 2 s.
10. ~~Server reads treated a loading room as empty~~: they use the stored row until the room has loaded (`loadedRoom`).
11. ~~Reset and confirmation emails weren't capped~~: 5 a day per inbox (resets also 30 an hour per client); neither repeats the name someone typed.
12. ~~One diagram failing to save stopped the others~~: each is saved on its own.
13. ~~A transient GitHub error unlinked a map's PR checks~~: only a definite no does; rate limits (403 with no requests left) are told apart from no access.
14. ~~Applying a proposal could undo the wrong step or land on another level~~: it records its own step, refuses if the editor moved to another diagram, and keeps marking it applied in the background if the server couldn't be told.
15. ~~The model never loaded after switching projects mid-fetch~~: fixed in `modelStore`.
16. ~~Authorize errors and Cancel redirected to any registered address~~: errors before consent are shown; Cancel only hands back to an agent on this computer or an app.
17. ~~Unused client registrations were deleted even if once used~~: clients record their last use; only never-used ones go after a day.
18. ~~The journal backup stringified everything before checking its size~~: element sizes are measured once and the backup skipped when too big.
19. ~~SSO couldn't complete on Render's two sites~~: the callback hands a one-time code to the app in the fragment.
20. ~~HTTPS self-hosting also served plain HTTP on every interface~~: `setup.sh` binds it to localhost for https addresses.
21. ~~Model API inputs~~: ids are length-checked, recorded components capped at 5,000 per project, and malformed stored elements (no `boundElements`/`points`) are given a usable shape before modelling or drawing.
22. ~~Layer bitmaps and element counts~~: the bitmaps are freed 5 s after the last frame that used them; the diagram tree's counts are recounted only when something is added, removed or moved between diagrams.

Left as it was: a server-origin write landing during a room's final store could leave a debounce timer on a destroyed document (the reviewer couldn't pin it down; the window is milliseconds).

### Roadmap Phase 3 items not done yet

- ~~Comments & @mentions~~ — done: threads pinned to shapes (pins follow them), replies, resolve/reopen, @mention autocomplete, in-app notifications, a panel across every nested level, `?thread=` deep links, live updates through the room. @mentions are emailed when mail is configured. Still missing: per-user notification settings (email on/off, digests), Slack delivery, comment reactions, and lazy-loading the comments UI (it added ~7 KB gzip to the main bundle).
- ~~Visual diff between versions~~ — done: Compare any version with now (live), added/changed/removed outlined on the canvas, a plain-language change list ("Renamed “Auth” → “Auth Service”"). Still missing: comparing two past versions with each other, and a project-wide diff across nested levels. Auto versions are pruned to the latest 50 per diagram.
- ~~Workspaces, invite by email, folders, transfer ownership~~ — done: workspaces (owner/admin/member; members edit every workspace project), invites by email to projects or workspaces (existing accounts added at once; others get an invite link claimed on sign-up/log-in, valid only for that address), dashboard spaces (Recent / Yours / Shared / each workspace) with folders, and owner → admin handover. Invite emails are sent when a mail provider is configured (Resend/Postmark). Still missing: a separate commenter role (viewers can already comment), SCIM and domain-restricted workspaces (SSO with OpenID Connect is done, see the SSO follow-ups above), workspace-level billing/settings, moving folders between spaces.
- ~~Presentation mode~~ — done: tours (stops = level + view + title + note), "Generate from map" (one stop per level, top-down, described from its contents), full-screen presenting with animated camera moves across levels, and project-wide "X is presenting · Follow" that drives followers through nested levels. Still missing: per-stop highlights/spotlight, multiple named tours, presenter notes hidden from the audience, embedding a tour in docs.
- ~~Offline editing~~ — done: unacknowledged edits are journaled in IndexedDB with their base versions and restored on the next open, unless a teammate changed those elements since (then skipped, and said so); "Offline · N changes kept on this device" indicator. Still missing: opening a project you've never loaded while offline (no local copy of the diagram itself), and service-worker caching of the app shell.
- **Only the diagram on screen is live.** Nested diagrams you're not looking at load over REST (fresh, since REST reads now come from the live room), but you don't see teammates' edits there until you navigate in.

### Roadmap Phase 2 items not done yet

- ~~Repo → map generation, drift detection~~ — done (in the editor): a GitHub repo or local folder becomes a nested map (apps/packages as linked levels, their main folders inside, and the databases, caches, topics, queues and services each one uses — see the topology section below); "Check against the code" lists new/removed components and dependencies with one-click fixes. Still missing: import-level analysis inside a component (edges between its folders) and scheduled re-checks.
- ~~PR-time drift~~ — done: a GitHub App (registered from a manifest at `/api/github-app/setup`) checks every pull request on a mapped repository: one comment, kept current, with the components it touches and its architecture changes, plus a proposed map update in the editor. Linking a map to a GitHub repo now requires the linker's connection to be able to read it. See `docs/pr-checks.md`. Since then: a check run on the PR's commit (green when the map is up to date, neutral when behind) and a per-map off switch. Still missing: connection removals in proposals (the proposal format has no "disconnect"), checks for maps linked through portals only (not generated from the repo), and Enterprise app setup from the UI (the setup page assumes github.com).
- ~~Embeds~~ — done: Share → Embed publishes a project read-only (revocable token): an interactive iframe viewer with drill-down (`embed.html`) and a live README SVG (`/api/embed/<token>/svg`, light/dark). See `docs/embeds.md`. Still missing: README images use system fonts (an image can't load the hand-drawn face; a subset could be inlined), embedding a single level only (today the whole project is public once published), view counts, and Notion/Confluence/Backstage plugins.
- ~~**SVG export from the editor doesn't sanitize**~~: fixed. The Export dialog's SVG now comes from the same escaped renderer as embeds (`svgMarkup.ts`); it also no longer writes text twice in hand-drawn mode.
- ~~**The app can be framed on Render**~~: fixed (one service serves the app with per-page headers; `docs/render.md`). The coding-agent consent page still refuses to show inside a frame as well.
- **No Content-Security-Policy beyond `frame-ancestors`** (Render or self-hosted): a script-src policy would limit what an injected script could do. Needs an inventory of what the app loads (Sentry, fonts, data: images) first.
- ~~MCP server~~ — done: `POST /api/mcp` (Streamable HTTP, stateless) with personal access tokens; tools `list_projects`, `read_architecture`, `find_component` (by name or file path), `propose_update` (reviewed and applied in the editor's Proposals panel). See `docs/mcp.md`. Since then: agents sign in through the browser (OAuth 2.1 with PKCE and dynamic client registration, consent page at `/connect-agent`), and tokens and sign-ins can be read-only and limited to chosen maps. Still missing:
  - rate limits per token rather than per IP, and proposals that target several diagrams at once;
  - **browser-based MCP clients** (e.g. MCP Inspector in a tab) can't sign in: the OAuth endpoints only allow the web app's origin (CORS);
  - **Client ID Metadata Documents** (the newer MCP way for an agent to identify itself by URL) aren't supported, only dynamic registration;
  - **a replayed refresh token** is refused but doesn't end the connection it came from (OAuth 2.1 recommends revoking it, as a sign the token was stolen);
  - **registrations** are rate-limited per address and cleared after a day if nobody signed in with them, but a determined client can still add rows.
- ~~**Model + views** (one component shown at several levels)~~ — done: an architecture model under the diagrams (components with details, tags and links; relationships across levels), renames everywhere, a component panel, Structurizr export. See `docs/model-layer.md` and its follow-ups above.
- ~~**Cylinder/queue shapes**~~: done. `cylinder` (datastore) and `queue` element types; Mermaid `[(db)]` imports as a cylinder; draw.io, Excalidraw (as rounded boxes) and Miro (`can`) export them.
- ~~**LLM-markdown paste**~~ — done: importing a `.md` file, pasting its text into Import (Ctrl/⌘+O) or onto the canvas all work, laid out with `layoutScene`. A `.mavisdraw` file's JSON pastes the same way.
- ~~**Portal cards crowd their text**~~: fixed. A nested system's card gives each line its own place (`portalCard` in `packages/export/src/portalCard.ts`, for the canvas and pictures alike).

### Roadmap Phase 1 items not done yet

- ~~Rotation handle~~ — done (handle at the selection's corner, Shift for 15°, rotated frames/resize/bindings/anchors).
- ~~**Eraser, minimap, dark mode**~~ — done. Eraser tool (X: drag across what to remove, Alt to spare, labels and groups go with their shape); overview map (M, bottom right: click or drag to move the view, remembered per browser); dark mode (Shift+Alt+D, ⌘K or the toolbar: follows the system until chosen; the canvas is inverted by a CSS filter, so a dark-mode export still has the light colours). Dark styles come from `apps/web/scripts/make-dark-theme.mjs`: a Tailwind colour class it doesn't list stays light.
- ~~**Architecture shape/icon libraries**~~: done. An icon on any shape (63 Lucide icons, `@mavisdraw/export/library`), and a library of generic blocks and AWS/GCP/Azure/Kubernetes services (`CATALOG`) in the toolbar. Repo maps and proposals pick shape and icon from the catalog by name. Still missing: vendor-styled icons (no logos for trademark reasons), dragging from the library onto the canvas, and user-defined library items.
- ~~**Accessibility pass**~~ — done for the editor: dialogs trap focus, close on Escape and give focus back (`ui/useModalDialog.ts`); the toolbar is one Tab stop with arrow keys; the style, layer and diagram panels are labelled; the canvas is focusable, Tab/Shift+Tab move between shapes, and a live region announces the selection and the tool. Still missing: screen-reader access to a shape's connections (which shapes an arrow joins) and an automated axe check in CI.
- **Images stored inline as base64** — now downscaled to 1600px on insert, but should move to object storage (S3/R2) with references in the element.
- **God objects** — `InteractionManager.ts` / `CanvasRenderer.ts` / `elementsStore.ts` still need splitting (per-tool handlers, one bounds/text-measure module).
- ~~**Touch**~~ — done: a finger pans over shapes, a tap picks, a drag moves what's picked, holding opens the menu or picks up, and it's covered on emulated phones and tablets (`apps/web/e2e/phone.spec.ts`). Still missing: a flick that keeps the map gliding, and a run on real iOS Safari.

### Editing interactions — remaining gaps (after the Excalidraw/tldraw/Miro parity pass)

Ranked by user impact; the parity pass itself (smart guides with equal spacing, Shift/Alt modifiers, Alt-drag duplicate, drag threshold, auto-pan, live marquee, rotation, Escape-to-cancel) is in `apps/web/src/components/canvas/gestures/` and `InteractionManager.ts`.

- ~~**Connector points don't snap to guides**~~ — done for endpoints and bend points: they line up with other shapes' edges and centres and with the connector's own other points, with guides (Ctrl/Cmd for free placement). Elbow segments still only snap by binding.
- ~~**A click on a connection dot did nothing**~~ — fixed: it selects the shape (only a drag draws a connector), and the dots answer at the same screen distance at any zoom (it was 10 canvas units: 40px at 400%, 2.5px at 25%).
- ~~**Static layer redraws every frame of a drag**~~: fixed. While only a few shapes change between frames, the shapes below and above them in stacking order are kept as two bitmaps and only the span between is drawn (`canvas/staticLayerPlan.ts`): 0.3ms instead of 4ms a frame dragging among 2,000 shapes, pixel-identical to a full redraw (`e2e/performance.spec.ts`). Any change of view, size, mode or stacking draws everything.
- ~~**StylePanel subscribes to the whole elements Map**~~: fixed. It follows the selection minus its geometry (`selectionStyleKey`), so it no longer re-renders while shapes move.
- ~~**Text resizing doesn't scale the font**~~ — done: free text scales its font from any handle (never stretched or mirrored), alone or in a multi-selection. A side handle rewraps it, and so does a box drawn with the text tool (`autoResize: false`).
- ~~**No lasso selection** and **no Ctrl/Cmd+click deep-select**~~ — done: Alt+drag on empty canvas draws a lasso (what it goes around entirely is selected; Escape restores the selection); Ctrl/Cmd+click picks one shape inside a group.
- ~~**Multi-selections containing rotated shapes** resize them as if unrotated~~ — fixed: such a selection scales uniformly, so turned shapes keep their proportions. Still open: a multi-selection's frame is axis-aligned again after a rotation (Excalidraw keeps the turned frame until deselect). (Teammates' selection borders now turn with the shape, their name upright above it.)
- ~~**Snapping is always on at any speed**~~ — tried and dropped. Skipping snapping while the pointer moved fast made a drop that ended on a quick move (or on a burst of queued events from a busy page) land a few pixels off the line. At that speed a shape crosses a snap zone in under a frame, so there was little stickiness to remove.
- ~~**Toolbar subscribes to whole stores**~~: fixed (one field per selector).
- ~~**Offline journal runs on every element change**~~: improved. The journal, the live room and undo history now share one diff per store update (`diffElementMaps` is memoised, and skips the removal scan when nothing was removed). Per pointer move in a 2,000-shape drag: ~5ms, from ~9–12ms.

### Topology detection (docs/topology.md) — what's still open

The analyzer now draws what each service talks to — databases (by name, from connection strings), caches, Kafka/RabbitMQ/SQS/NATS topics and queues (published or consumed, from setting names), calls between services (hosts in settings) and outside APIs — from build files in seven ecosystems, docker-compose, Kubernetes manifests, example `.env` files and Spring config, with in-house technology taught in `.mavisdraw/topology.yml`. Still open:

- ~~**AI that proposes rules for unknown technology**~~ — done as **Investigate with AI** (docs/topology.md): the analyzer's leads, an investigator with read-only skills (code, other repositories of the org, API contracts, `.mavisdraw/skills/*.md` notes), evidence-checked findings to add to the map, and rules opened as a pull request. Still open:
  - **Skills that reach internal systems**: a service catalog (Backstage), a schema registry, a wiki, as MCP servers a company plugs in. Today it only reads GitHub.
  - **Investigating pull requests**: PR checks stay deterministic; a PR adding a library no rule knows could start a (budgeted) investigation of just that lead.
  - **Maps from a folder can't be investigated** (the code is on someone's computer); only GitHub-linked maps.
  - **Who may send code to the AI** is the server's call (an `ANTHROPIC_API_KEY` turns it on for everyone); an organization-level switch, and a record of which repositories were read per run, would suit stricter companies (`apps/server/src/services/investigation.ts`).
  - **Two Claude clients**: investigations use the official Anthropic SDK (`@anthropic-ai/sdk`, a loop the server hosts); the chat assistant still uses the AI SDK (`agentService.ts`).
- **Topics published through an in-house wrapper** (`AcmeProducer.send('orders', …)`) aren't found in code: only the usual client libraries' calls are known (`packages/compat/src/repo/sources.ts` `CALLS`). A technology in `.mavisdraw/topology.yml` could list its own (`publishes: ['AcmeProducer.send']`, `consumes: ['@AcmeListener']`), which would cover many companies' code; an investigation finds them meanwhile.
- **A service with more code than is read** (100 files a repository) keeps topics that are gone from its code on the map: a check only says one is gone when it has read everything (`RepoComponent.unread`). Reading many files in one GraphQL call, or only those a code search finds, would lift the limit.
- **Helm values kept outside the chart** aren't used: one shared chart with a values file per service (`values/orders.yaml`), Argo CD `Application`s and Helmfile each say which values go with which chart, and could be followed (`packages/compat/src/repo/helm.ts`).
- **Terraform permissions say who sends and who receives** (`sqs:SendMessage` in a function's IAM policy) when a setting's name doesn't; they aren't read, nor are `templatefile` task definitions, EventBridge rules or Step Functions (`packages/compat/src/repo/terraform.ts`). CloudFormation, CDK and Pulumi aren't read either.
- **Kustomize overlays** are read as plain YAML, so a patch that only changes an env value is seen as its own workload with that value.
- ~~**Problems in `.mavisdraw/topology.yml` aren't shown on PR checks**~~ — fixed: a PR that changes the rules file gets the rules MavisDraw had to skip (at its head) in its comment, escaped like everything else there, and its check is neutral with the count in the title (`prDrift.ts` `rulesProblemsAtHead`).
- **Gradle dependency lines are matched with a regex per line** (`packages/compat/src/repo/ecosystems.ts` `gradleDeps`): lines are capped at 4,000 characters and a hostile 4,000-character line stays fast in tests, but a linear scanner would remove the doubt.
- ~~**A corner icon can touch a long label in a short shape**~~ — fixed (`labelBoxFor` in `apps/web/src/stores/elementBindings.ts`): a label that would run into its shape's icon starts below it (short ones stay in the middle), and the shape grows to hold it when the label is edited or the icon picked.
- **Snapshots read at most 300 manifests and configuration files** (PR checks 200), what says which services there are first, then shallowest (`githubService.ts` `SNAPSHOT_MAX_MANIFESTS`): a large monorepo with many Kubernetes manifests deep in the tree can miss some on its map. A check says so and calls nothing gone that only they showed (`packages/compat/src/repo/unread.ts`).
- **A shared folder of `.proto` files counts as offering its services** (`packages/compat/src/repo/describe.ts`): in PostHog the root component claims gRPC services that Rust services implement. Which service registers an implementation is only said in code.
- **Dense levels still have crossing arrows** (`packages/export/src/channels.ts`): n8n's *Shared packages* (packages that need each other both ways) has the most of the 1,127 levels checked. Bundling arrows that go the same way, or fading all but the hovered shape's, would help more than another layout pass.

### Maps of several repositories (docs/topology.md) — what's still open

A map can cover several repositories or an organization's: each analyzed on its own, stitched by what they share (topics, queues, outside services, named databases), calls by host and in-house libraries; a level per repository at the top. Still open:

- **Systems and domains**: the top level is one box per repository. Grouping them (by the investigator, with skills that say how a company is organized) is the next step.
- **The set is the list picked**: a repository created in the organization later isn't added; drift could say "new repository in acme" and offer to add it.
- **Every check reads every repository again** (`apps/web/src/repo/repoMap.ts` `checkRepoSetDrift`): fine for tens of repositories, wasteful for hundreds. Snapshots could be kept by commit and only changed repositories re-read, on the server.
- **Host matching is by name**: a setting pointing at `ledger.internal.acme.io` is matched to the repository or service called `ledger` (`packages/compat/src/repo/stitch.ts`). Two services sharing a name across repositories would be ambiguous; the first wins.
- **Infrastructure repositories** that deploy images built elsewhere are tied to their source only when compose names the image both places; Kubernetes workloads in a deploy repo show as services of their own.
- ~~**Arrows at the top can pass behind other repositories' boxes**~~ — fixed: every arrow goes around what's in its way, on every level.
- **Investigations start from one repository of the set** and record findings against it; one that follows a call across repositories records it from that repository's side only.

### New-user review (2026-11-29) — what's still open

A staff engineer's first look (Miro, Excalidraw, Lucid/draw.io, Mermaid, IcePanel and Structurizr user) found the code link compelling and the maps hard to trust. Fixed since: layout and routing of generated maps, map integrity (connectors removed with their shapes, apply once, reuse of existing shapes, precise version compare), showing what an apply changed, nested-system cards that list their contents, Mermaid export, draw.io nested systems, top levels named after their project, new projects opening, real dashboard thumbnails, quick saves after bulk changes, clean embeds, templates with pattern shapes. Still open:

- **Generated levels aren't kept up to date in detail**: drift fixes in the editor now draw on a component's own level too (a new database, call or dependency appears there as the same component; a dropped one goes, with its stand-in), but drift still compares only components, dependencies and resources, so a new endpoint or table never shows as a change, and PR/code-check proposals change one diagram, so applying one updates the code level only. Interfaces and tables could join `diffModels`. Also: GraphQL client query files are skipped by name (only `*schema*.graphql` and `.graphqls` are read), and a GitHub map reads at most 60 describing files.
- ~~**Routing around shapes happens when a map is generated or something is added**, not live~~ — fixed: right-angled arrows find their way again as shapes move, around every shape.
- **Drift checks still need someone to ask for them**: the check-map skill (`plugins/mavisdraw`, MCP `check_code`) checks a checkout from Claude Code with no GitHub App, but only when someone runs it; PR checks still need a self-hosted App. Scheduled drift checks for GitHub-linked maps, or the skill run from a CI job, would make them continuous. An agent's check also never moves the map's baseline (only **Mark map as up to date** in the editor does), so once its proposal is applied, later checks keep listing those changes under "Already on the map".
- ~~**Presentation shows editor controls**~~ — fixed: presenting or following hides undo/redo, zoom and the overview map; toasts move to the top while the stop card is at the bottom; a comment on a shape is pinned to its top-right corner, not over its label; remote cursors draw under the editor's controls, menus and dialogs.
- ~~**MCP vocabulary**~~ — fixed: proposals take an `external` kind (someone else's system, drawn as an outside system, or as the catalog says for a known one like Stripe), and the architecture text the AI and agents read no longer lists a shape's label again as a `[text]` element (free text, like a level's notes, still shows).
- ~~**A card lists what's inside only for levels that have loaded**~~ — fixed: opening a diagram loads the levels behind its nested systems in the background (one level down, four at a time, at most 24; `editor/preloadLevels.ts`), so their cards list what's inside without anyone opening them.
- **No map file in the repository**: a `.mavisdraw/map.yml` (or the LLM markdown) kept in sync with the repository would make the map reviewable in PRs; Mermaid export is the manual version of it.
- ~~**The draw.io importer doesn't read page links back**~~ — fixed: a shape linking to another page (`data:page/id,…`, how MavisDraw exports nested systems and how draw.io links pages) imports as a portal into that page, nested under it; `UserObject` wrappers are read (once, with their labels), as `object` ones were.

### Modern UI pass (2026-11-29) — what's still open

- **`Select` (`components/ui/Select.tsx`) has no search box**: typing jumps to an option by its first letters, as a native select does, but a long list (repositories, branches) would be easier to filter as you type, as the command palette does.

### Pattern shapes (docs/patterns.md) — what's still open

Shapes for the messaging, data and systems patterns (`packages/export/src/stencils.ts`), drawn on the canvas, in exports and embeds, used by the library, *Drawn as*, repo maps and proposals. Still open:

- **Miro exports draw a box** (`packages/compat/src/miro`): a board made through its API has no shapes like the patterns, only its own. (Excalidraw files now draw them with lines, in one group round the box connectors join, and note what they are for reading back: `excalidraw/pieces.ts`. draw.io files bring the drawing along, `drawio/pattern.ts`; Mermaid has its nearest shape and a class that's read back.)
- **draw.io files: arrows meet a pattern's box, not its outline**: a stencil can have its own connection points, but the edge is found on the box, so an arrow to a person's shoulder stops a little short.
- **No tools of their own**: only Datastore and Queue have keys (B, U). The most used patterns (topic, cache, external system) could have keys, or a "recent patterns" row in the toolbar.
- **The model's kind is one per pattern** (`packages/llm/src/stencils.ts`): a gateway is a service, though some teams think of an API gateway as infrastructure.
- ~~**The deserializer lays a pattern out at 180×80**~~ — handled where it matters: importing Markdown in the app and the draw-map skill run `layoutScene` (`packages/export/src/layoutScene.ts`), which sizes each pattern as its stencil. `deserializeScene` alone (the MCP's `get_map` round trip) still uses the grid.

### Editor audit (2026-11-28) — what's still open

Two audits (hands-on against Excalidraw, tldraw, Figma and Miro; and engine/performance) made 68 findings, some overlapping. The fixes went in eight commits on `ccr-742d8f37-6avg4q` (connectors, big selections, text, keys/undo/paste, styles and the floating inspector, chrome and commands, collaboration, polish). Still open:

- **No spatial index; per-move cost grows with the project** (engine #21): the store holds every loaded diagram in one Map copied on each update, the stacking order is re-sorted every frame (`Canvas.tsx` `computeElementList`), and hover, binding, anchor and marquee lookups scan every element. Measured per move: 3.9 ms dragging one shape among 2,000, 11.3 ms among 5,000. Per-diagram maps, a cached stacking order and a grid or R-tree would fix it.
- ~~**Elbow connectors route through shapes**~~ — fixed: `routeElbow` (`packages/math/src/elbow.ts`) routes around the shapes a connector joins on a sparse grid (fewest bends, then shortest), for the canvas, hit testing and the SVG renderer (which drew auto-routed elbow connectors as diagonals); since 2026-12-01 they also go around other shapes in the way, and connectors the app placed (`autoRoute`) re-route when an end moves, or a shape is moved into or out of their way. Any connector can be set to Auto in the style panel.
- ~~**A connector doesn't remember the side it was attached to**~~ — fixed: a binding can carry a fixed point (`anchor`, 0–1 across the shape's box), set when a connector starts from or is dropped on a connection dot, and kept as the shape moves, resizes or turns.
- **Flip mirrors positions, not every shape** (`editor/flip.ts`): lines, arrows and drawings are mirrored point by point; shapes trade places and turn the other way but keep their own orientation (a database stays upright), and images aren't drawn mirrored (the renderer can't). Triangles now flip: top to bottom, one points the other way.
- ~~**Bending an arrow gives a corner, not a curve** (UX #31)~~ — fixed: a straight connector's first bend makes it Curved, through the bend (Excalidraw); picking Straight puts the corner back, and later bends keep it straight.
- ~~**Template cards and the icon picker have no previews**~~ — fixed: each template card shows its top level (laid out as inserting it would, drawn by the embed renderer); the icon picker is a searchable grid of the icons.
- ~~**Nested systems are missing from Excalidraw and Miro exports**~~: fixed. They're boxes with their names and those of what's inside, connectors joined (`packages/compat/src/standIns.ts`), and triangles go to Excalidraw as closed lines. Pictures go to Excalidraw and come from it too (both ways lost them). draw.io files have pictures, icons and pen drawings too, now. Left: a drawing made with draw.io's own pen (`shape=stencil(…)`) isn't read, and a Miro board leaves out freehand drawings and pictures (its API only takes a picture from an address).
- **Lasso still re-tests shapes at each new point** (engine #32): it's prefiltered by the lasso's box now (5,000 shapes against a 2,000-point lasso in a few ms), but the outline points could be computed once per gesture and only shapes near the new segment re-tested.
- **Stacking values can run out of room** (`editor/stacking.ts`): reordering gives moved shapes a value between their neighbours; after many moves between the same two shapes they can't fit and the diagram is renumbered (every shape changes once). Excalidraw's string-based fractional indices never run out.
- ~~**Switching tools while drawing a connector point by point**~~ — fixed: picking another tool ends the connector with the points clicked so far (as Escape does), and the tool picked stays picked.

### Shapes, lines, styling and collaboration audit (2026-12-01) — status

A hands-on audit (30 findings) drove two rounds of fixes on `ccr-742d8f37-6avg4q`. Fixed: label drags slide labels and line drags bend connectors (B1), labels stay inside shapes (B2), hatched fills in the clean look (B3), the style panel's next-arrow settings, mixed values and validated fields (B4, B6–B8), pinned ends that let go (B9), locked shapes keep their look and words (B10), drags end when a teammate deletes their shape (B11), the dark-mode colour preview (B12), style before the component form (U1), live typing with an indicator and deleted-while-typing restore (U2, B5), label colour (U3), shape type switching and rounded corners (U4), type-to-label (U5), Ctrl+Arrow flows (U6), the inspector not covering the selection (U7), wrapped connector labels on their own leg and side-by-side parallel connectors (U8), text side handles that rewrap (U9), library drag and drop (U10), shapes shared while drawn (U11), bigger bend handles and end rings (U12), shapes growing both ways for labels (U13), group scaling labels (U14), concurrent moves resolving whole (U15), names shown once (U16), fewer handles on small shapes (U17), drawn panel buttons and Reverse direction (U18), and label wrapping in SVG exports. Still open:

- ~~**Bending gives corners unless the connector is set to Curved**~~ — fixed (UX #31 above).
- ~~**Straight and curved connectors still pass through shapes**~~ — addressed: an Auto routing choice in the style panel (also remembered for the next arrow) hands a connector to the app: straight while the way is clear, around shapes when it isn't, re-worked out when a shape is dragged into or out of its way (not only when an end moves). Straight and Curved still mean what they say and pass through shapes.
- ~~**Parallel connectors only spread when they're straight and unpinned**~~ — fixed for elbow connectors too: ones joining the same two shapes (unpinned, routed by the editor) each take a lane, 16 apart at both shapes, and follow the same route moved aside by their lane, so they run side by side all the way, around other shapes in the way too (`elbowLane`, `laneRoute` in `packages/math/src/elbow.ts`; `laneEdgePoint` in `apps/web/src/stores/elementBindings.ts`). Connectors at connection dots spread too, straight or elbow, whenever they'd rest at the same two points (a request from one shape's dot and its reply from the other's): their ends move along the side, the dot still remembered.
- ~~**Typing onto a selected shape tells words from tool letters by timing**~~ — improved (`editor/typedWord.ts`): tool letters typed onto a shape are kept until a click, and once a letter that isn't a tool's comes (or one right after the last) they were a word, so a slow typist's "api" is the label and the tools it picked go back. Still timing-based: a short word made only of tool letters typed slowly (say "db") picks tools until another letter or a click settles it.

### Agents creating and redrawing maps (create_map / propose_map, 2026-12-01) — what's still open

- **Creating maps rides on "propose" access** (`apps/server/src/services/mcpServer.ts`): a token or sign-in that may propose updates may also `create_map`, including ones made before the tool existed (the consent text now says so). A separate "create maps" grant would let people keep agents to proposals only.
- ~~**No cap on maps an agent creates**~~ — done: a person's agents create at most 20 maps in any 24 hours, counted from `projects.created_by_agent` (`apps/server/src/services/mapCreation.ts`). The limit is fixed; an admin setting could change it per deployment.

### Canvas looks (paper / board, 2026-12-02) — what's still open

- **The minimap and the in-place text editor** keep paper colours on the board. ~~Portal cards~~ have the board's.
- ~~**Icons on plain boxes, databases and queues aren't in draw.io files**~~: done (`packages/compat/src/iconPictures.ts`). Each is a picture that's part of its shape, and its icon again when the file is read here; pictures on the canvas go along too.
- **Only two looks**, with fixed palettes. Theme definitions as data (a palette per look) would make more, or a company's own, easy to add.

### UX review against Miro, Excalidraw and draw.io (2026-12-26)

Hands-on review of a production build: sign-up, sample, templates, drawing, every panel, phone/tablet/laptop, two people, sharing, presenting, plus measurements. Everything found broken or below par is fixed; what's left is what people expect and don't find.

**Missing that people expect**: ~~sticky notes, frames~~ (done: `N` and `F`; a frame's contents are whatever sits on it, `packages/math/src/frames.ts`), ~~links on shapes~~ (done: `Mod+Alt+K`; a web page or another diagram, `packages/math/src/links.ts`), ~~bold/italic/lists in text~~ (done: `Mod+B`, `Mod+I`, `Mod+Shift+8`/`7`, or `- ` at the start of a line; `packages/math/src/richText.ts`), ~~tables~~ (done: rows, columns and cells by id, `packages/math/src/tableLayout.ts`), swimlanes (not done: lanes that resize, reorder and hold other shapes; a table's rows and columns are the start of it).

**Tables, still to do**:

- ~~**Cells can't be merged**~~: done (`packages/math/src/tableLayout.ts`, `mergedCells`), also to and from draw.io, spreadsheets and Markdown.
- ~~**A table can't be turned**~~ — fixed: it turns with what's in its cells, and its handles, cells and words are used as they're drawn (`packages/math/src/turned.ts`). draw.io turns every row and cell with it, and so does the export.
- ~~**A shape can't be put in a cell**~~: done (`packages/math/src/cellContents.ts`), also to and from draw.io and Markdown. They stay in their cells when two people change its rows at the same moment (`putBackInCells` in `apps/web/src/stores/cellShapes.ts`).
- ~~**A proposal can't add or change a table**~~: done (`packages/llm/src/tableEdit.ts` works out which rows, columns and cells differ, `apps/web/src/components/agent/applyTables.ts` changes only those), and how it looks: colours, fonts, stripes, lines and sizes are said in lines under its rows (`packages/llm/src/tableLooks.ts`).
- ~~**Curved connectors don't leave a table's row square to its side**~~: done, for every shape's dots (`packages/math/src/curves.ts`), in draw.io's files too.
- ~~**A Mermaid export says which tables are joined, not which rows**~~: done. A diagram of nothing but database tables is written as an `erDiagram`, and one is read as tables joined at their rows (`packages/compat/src/mermaid/er.ts`, `erRows.ts`, `erExport.ts`); in a flowchart, a connector's label says its rows (`joins.ts`). Left: Mermaid can't say a field's type exactly when it has a comma in it (it's said beside it), nor a table's own link or colours.
- ~~**Formats inside a cell aren't written to Markdown**~~: done (`toMarkdown` in `packages/math/src/tableText.ts`), with links to web pages and each column's alignment. Labels have theirs too since (`packages/llm/src/labelMarkdown.ts`): names, the text under them, notes and connection labels, both ways and in agents' proposals. Left: underline and colours, which Markdown has no way to say (a proposal keeps them on the words that stay), and links on words to another diagram.
- ~~**HTML tables in draw.io labels** (an entity drawn as one box with a `<table>` in it) come in as text~~: done (`packages/compat/src/drawio/htmlTables.ts`), its connectors at the rows they were drawn beside. Left: a label with pictures, or words under its table, stays text.

**Second pass (2026-12-27)**, on feel: arrows stay where they're dropped, and on the spot of a shape they're dropped on; a toolbar by the selection with the common changes; general shapes and arrowheads; text boxes, underline, colours, marker pens and two more fonts; notes stay paper in the dark. Left over:

- ~~**Mermaid's newer shape syntax** (`A@{ shape: cyl }`) isn't read on import~~: done, with everything else Mermaid 13 reads in a flowchart (`packages/compat/src/mermaid/flow.ts`), its colours, formats and line ends both ways. Left: shapes there's nothing like here (a lightning bolt, a lined or divided box) come in as the nearest one, pictures (`A@{ img: … }`) as a box with their label, and a brace beside a comment as words alone; an exported label's colours, code and marker pen are left out, as Mermaid shows none of them.

**Text formatting, still to do**:

- ~~**Names of nested systems and frames can't be formatted**~~: done (`packages/math/src/names.ts` has a name as a text of its own, `apps/web/src/utils/heldTexts.ts` turns changes to it into changes to its element). They're written in place with the format bar (F2, or typing on one that's selected), and keep their formats in pictures, Markdown, draw.io and Mermaid files and agents' proposals. Left: a name is on one line, in its style's size and font; a link is the element's, not its words'; Miro and Excalidraw take frame names as plain text.

**Links on shapes, still to do**:

- ~~**Links inside a new system can't leave it**~~: done. A new system's `contents` can link to any diagram or shape of the map, and a proposal's links can go to what it makes itself: those are kept by name and found when it's applied (`madeBy` and `findTarget` in `packages/llm`, `linkTo` in `applyProposal.ts`). A link to what another proposal of the same `propose_map` adds is made if that one is applied first; the review says so.

### Walk-through as a new user (2026-12-29)

Sign-up, first drawing, sample, joining by link, comments, pasting, presenting, offline and a 400-shape map, on a laptop, a small laptop, an iPad and an iPhone (emulated in Chromium). Editing and collaboration held up; these didn't:

- ~~**"Save failed" stays up after coming back online**~~ — fixed: once the live connection has sent the edits, the status goes back to Saved (`useAutoSave.ts`, `e2e-real/offline.spec.ts`).
- ~~**"Map a repository" is a dead end for GitHub**~~ — fixed: `components/github/ConnectGitHub.tsx` has the Connect button in the window and in the nested system's panel, and repositories are picked from a list of yours.
- ~~**The template messages point at a mark that's gone**~~ — fixed: the messages say what's drawn, say "tap" on touchscreens, and go once you've looked inside.
- ~~**The editor on a phone**~~ — fixed: `components/toolbar/PhoneToolbar.tsx` puts eight finger-sized tools along the bottom and the rest in sheets, everything else keeps clear of it, and a tablet's column has no keys on it (`e2e/phone.spec.ts`). Emulated in Chromium only: not tried on a real iPhone (its on-screen keyboard, Safari).
- ~~**The dashboard on a phone**~~ — fixed: the spaces are a list to pick from (there was no way to "Shared with you" either), the search has its own row, and nothing touches the edge.
- ~~**A label on a small step breaks its line**~~ — fixed: `labelBackdrop` (`packages/math/src/elbow.ts`) covers what would be slivers, and labels keep off small steps.
- ~~**Long pasted text doesn't wrap**~~ — fixed: `editor/pastedText.ts` gives it a box about 60 characters wide.
- ~~**The selection toolbar goes under the component panel**~~ — fixed: `placeToolbar.ts` places it again when a panel arrives, and off the shapes a short arrow joins.
- ~~**Dialogs open with their Close button's tooltip showing**~~ — fixed: a dialog's first field has focus, else the dialog itself; tooltips on hover are for mice.
- ~~**Separate groups in pasted Mermaid stack in one column**~~ — fixed: `layout/packRows.ts` puts groups with nothing between them in rows (Tidy up too).

### Taking the README's pictures (2026-12-30)

- **A message can cover a dialog's last button** (`apps/web/src/components/ui/Toaster.tsx`): messages show bottom-centre, over dialogs too. Import something and open **Publish** at once, on a window about 720 px high, and "Imported 3 shapes…" sits on **Done** until it goes; a pointer waiting there keeps it from going. Messages could move to the top while a dialog is open, as they do while presenting.
- **The hosted site is suspended** (`https://mavisdraw.onrender.com`, the repository's homepage link): the README points at running it yourself until there's a site to try.
- **No release yet**: the self-hosted images are only on GHCR once a `v*` tag is pushed, so the README's quick start builds them (`docker compose up -d --build`).

### Building large diagrams of open source projects (2026-12-30) — what's still open

- **One label per connector** (`packages/types`, `packages/compat/src/mermaid/class.ts`, `drawio/import.ts`): how many there are of each at the ends of a UML association (`1`, `0..*`), and draw.io's labels at an end, go in the one label in the middle (`1 places 0..*`). Labels of an end's own would stay beside their shapes.
- **Relations between classes in different namespaces** (`apps/web/src/import/mermaidImport.ts`): each namespace is a level, so they're drawn between the nested systems, without their UML ends, and such a diagram is exported as a flowchart (Mermaid has no line to a namespace).
- **Mermaid's other kinds** (`packages/compat/src/mermaid/find.ts`, `OTHER_KINDS`): mind maps, C4 and architecture diagrams would suit the canvas; Gantt charts, pies and the like are charts rather than diagrams. A paste says which kind it can't read.
- **Sequence diagrams in Markdown are only read well one way** (`packages/llm/src/serialize.ts`): agents get their messages in order between those who take part, but not what a `loop` or `alt` is around, and lifelines written in Markdown are laid out as any other shapes (`packages/export/src/layoutScene.ts`). A layout for a level of lifelines (side by side, a message under another) would let agents draw them. Mermaid does both now.
- **A proposal can't change how a connector is drawn** (`||--o{`, dashes) once it's there: `propose_map` says so in its notes (`apps/server/src/services/mapDiff.ts`).
- ~~**Comments stay behind when a shape goes to another diagram** (`apps/web/src/editor/nesting.ts`, cut and paste in `editor/actions.ts`): a thread is on a diagram and a shape's id, and the shape gets a new one there. The thread is still in the Comments panel and its pin where the shape was. Links to a shape follow it into or out of a nested diagram, but not when it's cut and pasted.~~: done. A shape that's moved remembers the ids it had (`was`, `apps/web/src/editor/movedShapes.ts`), so comments on it and links to it, cut and pasted or nested, are on it wherever it is, and stay when the diagram it came from is deleted.
- **Text in an exported PDF can't be searched or selected** (`packages/export/src/pdf.ts`): each page is a picture. The names of the diagrams are in the bookmarks. Either an invisible layer of text over the picture (as scanned pages have), or pages drawn as vectors from the SVG.
- **Dragging a whole map of 90 tables is about 10 frames a second** (`apps/web/src/components/canvas/CanvasRenderer.ts` `renderTable`, `packages/math/src/tableCells.ts` `cellText`): a table that moves is a new object, so where each of its cells' words go is worked out again for every frame. One busy table among them is smooth. A picture of what's moving, drawn where it is by now, would do for a big selection.
- **While a frame has no time for every route, connectors wait their turn in drawing order** (`apps/web/src/components/canvas/elbowBudget.ts`): the ones on screen, or nearest the pointer, could go first.
- **A level renamed offline loses its new name if the tab is closed before it's back online** (`apps/web/src/stores/diagramStore.ts`): shapes are kept in the browser until they're saved, the names of diagrams aren't.
- **What Excalidraw files lose** (`packages/compat/src/excalidraw`): an ellipse's arc, and a picture's crop and flip, on the way in; bold words, tables and what's in nested systems, on the way there and back.
- **draw.io looks that could come closer** (`packages/compat/src/drawio`): rounded corners of elbow connectors, `childLayout=stackLayout` lists as tables, collapsed containers as nested diagrams; groups aren't written.

### Miro boards (docs/miro.md, 2027-01) — what's still open

Built from Miro's API reference and its own client library (`@mirohq/miro-api` 2.2.4), and tested against a stand-in (`apps/web/e2e-real/fake-miro.mjs`): **no real board has been imported yet**. Look at these first when one is (`packages/compat/src/miro`):
- **Mind maps** come from an experimental endpoint (`/v2-experimental/boards/{id}/mindmap_nodes`) whose answer may have no positions. Without them the map is laid out again below the board (`mindMap.ts`).
- **What's on top of what** isn't in the API. Larger things go behind smaller ones, frames behind everything; a small shape under a large one comes out on top.
- **Flowchart shapes' names** are taken from the experimental list of shapes, for any the main list doesn't name.
- **Sticky notes' size and letters**: the API's documented size is taller (199 × 228) than the square Miro draws, which may be its shadow, and it doesn't say how large the words are.
- **Groups**: where a group's items are in the answer (`data.items` or `items`; both are read).
- **Rate limits**: how long to wait is read from `X-RateLimit-Reset` as a time of day, or `Retry-After`; otherwise five seconds.

Not done:
- Tables, Kanban boards, pen drawings, comments and tags can't be read with the API (or, for tags, only one request per item); the dialog says what stayed behind. An arrow with a loose end is left out: the API doesn't say where it ends.
- An arrow's own bends aren't given: elbows and curves take our route between the same two spots.
- One board at a time, and what's changed in Miro afterwards doesn't come along.

### Testing / CI

- ~~**`two tabs offline each keep their own edits` is flaky**~~ — fixed, and it was the app: the live socket only noticed a lost network after 30 s without a message (Hocuspocus' own check), so the editor said "live" meanwhile; in the test, the second tab's hand-closed socket could hang in its closing handshake once the browser was offline. The store now closes the connection when the browser goes offline (as the provider does when it gives up) and reconnects as soon as it's back (`collaborationStore.ts`); `e2e-real/offline.spec.ts` checks both.


- The Docker integration suite (`apps/server/src/__tests__/integration`) isn't in CI; the real-backend Playwright lane (`test:e2e:real`) now covers the main flows, but Hocuspocus hooks and WS permissions still have no tests.

---

Items noticed during PR #9 review (arrow improvements) that weren't fixed immediately.

## Observability

- **Keep server-side logging** — All try/catch blocks in `apps/server/src/` must log caught exceptions using `request.log` (in routes/middleware) or `console.error` (in services). Never swallow errors silently. This is critical for debugging production issues.

## Code Quality

- ~~**Duplicate `AnchorPosition` type**~~ — fixed: `HitTesting.ts` re-exports the one in `@mavisdraw/types`.

- ~~**`hoveredAnchor` typed as `string | null`**~~ — fixed: `AnchorPosition | null` in the interaction manager and the renderer.

- **Five hand-rolled menus** — the canvas context menu (`ContextMenu.tsx`), the toolbar's View menu (`toolbar/ViewMenu.tsx`), the top bar's More menu (`navigation/MoreMenu.tsx`), the shape library popover and the shape picker offered at a loose connector end (`canvas/ShapeOffer.tsx`) each wire up their own outside-click, Escape and arrow-key handling. A shared `useMenu`/popover hook would keep them behaving the same (e.g. Home/End and type-ahead everywhere).



## Architecture

- **Implicit `as Partial<LinearElement>` casts** throughout when calling `updateElement` with linear-specific fields like `points` or `routingMode`. A type-safe approach would use typed overloads or a generic `updateElement<T extends MavisElement>`.

- ~~**Server build compiles its tests into `dist/`**~~ — fixed: `npm run build` uses `tsconfig.build.json`, which leaves `src/__tests__` out.

- ~~**The web image's nginx sends no security headers**~~: fixed: `X-Frame-Options`/`frame-ancestors 'self'` on the app (the embed viewer stays frameable), `nosniff` and a referrer policy (`nginx.conf.template`). A full CSP is still to do (see “No Content-Security-Policy beyond `frame-ancestors`”).

- **`createElement` name is misleading** — It only creates and returns an element object with defaults but does not add it to the store. Renaming to `buildElement` or `createElementTemplate` would clarify the contract.

## Testing

- ~~No e2e tests for multi-element resize~~ — covered in `e2e/interactions.spec.ts` (Resizing).
- **Fixed sleeps left in e2e** — the pointer-driven mocked specs still sleep (`e2e/arrow-improvements` 42 `waitForTimeout`s, `zoom-pan` 22, `element-creation` 11, `navigation` 6); they belong with the canvas interaction work. In the real-backend suite, `sync-integrity.spec.ts` and `offline.spec.ts` still sleep 0.6–2.5s to "let autosave run"; they need a condition to wait on (e.g. a test hook exposing the autosave status / pending journal count). For "a write must NOT arrive" checks use `liveBarrier` (`e2e-real/helpers.ts`) instead of sleeping.
- **The browser tests aren't type-checked** (`apps/web/e2e`, `apps/web/e2e-real`): `typecheck` covers `src` only, so a missing import shows up when the test runs. Needs `@types/node`, types for what `page.evaluate` gives back and for the `/src/…` modules imported in the page (about 200 errors now).
- **Store logic without unit tests** — `commentsStore`, `presentStore`, `versionStore`, `githubStore` and `proposalsStore` (optimistic updates, follow/present state, compare) are only covered through e2e. `pnpm --filter @mavisdraw/web run test:coverage` lists them.
- ~~**`pnpm run lint` skips the e2e specs**~~ — fixed: `apps/web` lints `e2e` and `e2e-real` too (not `e2e-real/.single-site`); their warnings are gone.
- **API-level tests live in the real-backend lane** — `e2e-real/authorization.spec.ts` and `diagrams-api.spec.ts` use no browser; if the unit lane ever gets a Postgres service, they could move to vitest + `app.inject` and run on every push.

## Data integrity (found while testing, not fixed)

- ~~**Deleting a nested diagram orphans its children**~~ — fixed: deleting a diagram deletes the levels nested in it, in one transaction (`diagramService.ts` `deleteDiagram`); the response says how many went. The portal that opened it is left as it was (the UI never deletes diagrams).
- ~~**Project admins can demote or remove other admins**~~ — fixed: an admin's access is changed or removed only by the owner, or by that admin (stepping down, leaving); admins still manage editors and viewers (`e2e-real/authorization.spec.ts`).
- **Diagrams don't use their own settings** (found while fixing "importing ignores the file's diagram settings"): every diagram stores a background, grid, render mode and layers (saved, exported, imported for nested levels), but the editor shows the app-wide ones (`uiStore` grid size and render mode, `layerStore` layers) and never reads them back, so carrying a file's top-level settings over on import would change nothing visible. Decide whether these are per diagram (then load them on navigation and import them) or drop them from the model.
