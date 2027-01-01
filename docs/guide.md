# Guide

What MavisDraw does and how to use it, part by part. To run a server of your own, see
[Self-hosting](self-hosting.md).

- [Getting started](#getting-started)
- [Boxes that open](#boxes-that-open)
- [Drawing](#drawing)
- [Map ⇄ code](#map--code)
- [Pull request checks](#pull-request-checks)
- [Coding agents (MCP)](#coding-agents-mcp)
- [Working together](#working-together)
- [Architecture shapes, patterns and icons](#architecture-shapes-patterns-and-icons)
- [Tables](#tables)
- [Diagram as code](#diagram-as-code)
- [Embeds](#embeds)
- [Keyboard shortcuts](#keyboard-shortcuts)

## Getting started

New accounts land on **Map your system in minutes**: map a repository, explore a sample (an online
shop, three levels deep), or start from a template. **New Project** offers the same templates —
C4, microservices, AWS web app, event-driven, data pipeline, SaaS platform — each a nested map you
can drill into. On an empty map, the bar at the bottom (or ⌘K → *Insert a template…*) adds one.

## Boxes that open

The **Nested diagram** tool (`O`) draws a box that holds a diagram of its own. Double-click it, or select it and
press `Enter`, to go in; there can be more of them inside, as deep as you need. The box lists what's in
it, so the level above stays readable. The path at the top of the window says where you are and takes you
back, and so does `Mod+↑`. Every level has its own address to share, and `Mod+K` finds a shape on any of
them.

A diagram that has grown too big gets levels the same way. Right-click a selection, or a frame, and pick
**Put in a nested diagram**: it moves into a diagram of its own, a box with its name stands in its place, and
the arrows that led to it lead to the box. Inside, what it works with is shown around it in grey. On a single
shape it's **Make it a nested diagram**: the same thing, with its arrows, now one that opens. **Replace with
what's inside**, on a box that opens, puts it all back in a frame. If someone does that, or deletes the box,
while you're in its diagram, a note at the top says so and takes you back.

Copy a box and its diagram is copied with it, and everything nested in that; cut it and paste it on another
level, and its diagram moves there.

**Diagrams** (`Alt+1`) lists the levels, nested as they are in the map. Click one to open it; right-click it,
or press its **⋯**, to rename it, copy its link, add a level inside it or delete it with what's in it. In the
list, `F2` renames and `Delete` deletes. A box and its level go by one name: change it on the box, in the list
or in the path (click where you are), and it changes in all of them, for everyone. The top level's name is
the project's.

## Drawing

Draw a shape and type: what you type is its label. Its details open once you click it. The label can stand
below, above or beside its shape instead of in it (**All styles** → *Label*), as under an icon.

Hover a shape and arrows appear beside it: click one for the next step, already connected, or drag it to
another shape. From a box that opens, the next one has a level of its own too. To put a step into a flow,
drop it on the connector (or draw it there): the connector goes through it, and what comes after moves along
if there's no room. Hold `Mod` to put it down without that. Lines find their own way around what's between
their ends, and stay attached when shapes move. They hold on to text on its own too: a few words can say where
an arrow comes from, with no box round them. An arrow to the edge of a frame, or to its name, joins the frame:
it's for everything in it. Sticky notes (`N`), frames (`F`), text (`T`), a pen (`P`) and
tables sit on the same canvas. The toolbar's **View** menu has the looks: **Hand-drawn style**, **Board look**
(softer colours and a grey canvas), and **Dark mode**. Colours and canvas are each person's own choice; the
map is the same.

## Map ⇄ code

**Code** (or ⌘K → *Map a repository…*) turns a repository — a GitHub repo, or a folder on your
computer — or several repositories, up to a whole organization, into a nested architecture map. With
several, the top level shows each repository and where they meet (shared topics, databases, outside
services, calls between them), and each opens to its own map. For one repository: a level per
service and package, linked to its folder, its main folders inside, and what each one talks to —
the databases it reads and writes, the
Redis it caches in, the Kafka topics and RabbitMQ queues it publishes to or consumes, the services
it calls. A repository of hundreds of packages is nested by its folders, so no level holds more
than can be read. Mapping reads build files in every major ecosystem (npm, Python, Go, Maven,
Gradle, Cargo, .NET, Ruby, PHP, Elixir), `docker-compose`, Kubernetes manifests, Helm charts,
Terraform, example `.env` files and Spring config —
never a real `.env` — and, only in services that use a message broker, source code for the names of
their topics and queues (`source: false` turns that off). In-house technology is taught in `.mavisdraw/topology.yml`; see
[topology.md](topology.md). For what no rule knows — another team's service behind an
in-house library, a topic published through a wrapper — **Investigate** has AI read the code (and, if you
allow it, the organization's other repositories) and report each finding with the lines it came
from, to add to the map or dismiss; what it learns can go back to the repository as rules in a
pull request. Later, **Check against the code** lists what changed since —
new or removed packages, a service that starts consuming a topic, a new database — each with a
one-click fix, then **Mark map as up to date**.

## Pull request checks

With the MavisDraw GitHub App installed, every pull request on a mapped repository gets one comment
(kept current) saying which components it touches and how it changes the architecture, with a
proposed map update waiting under **Proposals** for one-click review. See
[pr-checks.md](pr-checks.md).

## Coding agents (MCP)

**Connect a coding agent** (dashboard, or ⌘K) gives Claude Code, Cursor and other MCP clients
read access to your maps: they look up which component owns the file they're changing
(`find_component`), read the architecture, and **propose** updates when a change alters it. Proposals
show up live under **Proposals** in the editor for someone to apply or dismiss. Agents sign in
through the browser (OAuth), or use an access token; either can be read-only or limited to chosen
maps. The **MavisDraw plugin for Claude Code** adds a check-map skill: Claude checks the repository
you're in against its map, explains what changed, and proposes the update, with no GitHub App to set
up (`claude plugin marketplace add nighthawk6389/mavisdraw`, then
`claude plugin install mavisdraw@mavisdraw`). See [mcp.md](mcp.md).

## Working together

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
  company's email domains, and optionally with passwords turned off ([sso.md](sso.md)).
- **Live editing** merges per property: one person can move a shape while another recolours it.
  Undo only ever undoes your own changes, and never reverts a property a teammate changed after you.
  What someone draws inside a nested diagram shows on its box for everyone else, wherever they are.
- **Present** turns the map into a guided tour: **Generate from map** makes one stop per level,
  top-down, or add views by hand (up to 100 stops). Arrow keys, or a swipe on a phone, fly between
  stops, drilling in and out of levels; a saved view shows the same part of the map on any screen.
  Everyone else on the project can **Follow** along, wherever they are in the map.
- **Offline**: edits made without a connection are kept in the browser — even if you close the tab —
  and saved when you're back. If a teammate changed the same shape meanwhile, theirs is kept and
  you're told.
- **Viewers** can pan, zoom, select, copy and drill through every level, but can't change anything
  (enforced on the server too).
- **Comments** (`C`, then click a shape or anywhere): the pin sticks to the shape, on
  another diagram too when it's moved there; `@` mentions a teammate and notifies them, and the
  Comments panel lists threads on every nested level. Viewers can comment too.
- **Version history** (`Mod+S`) is shared by everyone on the project. Restoring a version updates
  every open editor live, and the previous state is kept as a backup version. **Compare** shows
  what changed since any version: added, changed and removed shapes are outlined on the canvas, with
  a plain-language list ("Renamed “Auth” → “Auth Service”", "Moved", "Reconnected").

## Architecture shapes, patterns and icons

**Datastore** (B) and **Queue** (U) are tools of their own, and there's a shape for each of the
patterns programmers draw ([patterns.md](patterns.md)): topics, event streams, dead-letter
queues, message buses, routers, splitters, aggregators, translators, filters and gateways; caches,
object storage, search indexes and warehouses; outside systems, people, web and mobile apps,
functions and scheduled jobs. The **shapes button** (S) has the general ones: hexagon, pill, cloud,
document, star, block arrows, the lifelines and titled boxes of a sequence diagram, a curly
bracket and the rest. The **library** (▦ in the toolbar) has the patterns,
with what each one means, and the common services of AWS, Google Cloud, Azure and Kubernetes:
search ("dlq", "postgres", "s3", "pod") and click to add one. **Drawn as** in the style panel turns
any box into a pattern, and any shape can carry an icon (style panel → *Icon*). Maps generated from
a repository, and updates proposed by coding agents and PR checks, draw a Kafka topic as an event
stream, `orders-dlq` as a dead-letter queue, Redis as a cache and Stripe as an outside system, from
the same catalog. Icons are from [Lucide](https://lucide.dev) (ISC); there are no vendor logos.

## Tables

The **table button** in the toolbar draws one: click for three columns and three rows, or drag for as
many as fit. Click the table, then a cell, and type. Drag the lines between columns and rows to size
them (double-click fits a column to its words), the grips to reorder them, and use the **+** between
or after them to add more; right-click has the rest, titles along the top or down the side included.
A cell has its own colour, alignment and text formatting; a table can be striped, compact (for the
columns of a database, say), and have only some of its lines. Right-click a column to sort by it (numbers by size, dates by time; titles stay on top), or
press `Mod+D` to copy the picked rows, or fill the picked cells from the first.
As you write, columns widen to keep each word whole, and a table that grows moves what it would cover; a
frame it's in grows with it. Connectors between the rows of two tables run square, as in a database diagram.

Copy cells from Excel or Google Sheets, colours and all, and paste them into a table, or onto the canvas
for a new one; or drop a CSV file there, and save a table as one from its menu. Two people can fill in
one table at once, each seeing which cells the other is in; a comment on a cell stays with it.
Draw a connector to a row or column (`customer_id` in Orders to `id` in Customers) and it stays there as
rows come, go and move. Drop a note or any shape in a cell and it's in it: the cell makes room, and the
shape goes along when the table, its row or its column does. A table turns like any shape, with what's
in its cells, and works the same turned.
Tables go to and from draw.io (its entity shapes and tables written in HTML come in as tables too)
and Markdown, and are drawn in every picture and embed.

## Pictures and files

Drop files on the canvas, or paste them: pictures go in where they land, several of them in rows, and
draw.io, Excalidraw, Mermaid, CSV and `.mavisdraw` files are imported. Some pictures carry the diagram
they show: a PNG exported from MavisDraw, and the `.drawio.svg`, `.drawio.png`, `.excalidraw.svg` and
`.excalidraw.png` files many repositories keep. Those come in as the diagram itself, ready to edit.
A draw.io file written here has every shape's icon and picture in it, too.
From Excalidraw, a closed line with a fill becomes a shape with that outline, a sticky note a sticky note,
and a page shown in the drawing a box that opens it.

**From Miro**, choose **Search → Import from Miro…**, connect your Miro once, and paste a board's link or
pick it from your boards. Shapes, notes, text, pictures, frames and arrows land where they were, as one
step you can undo, and a list says what Miro doesn't share (tables, pen drawings, comments). A frame
becomes a level of its own with **Search → Put in a nested diagram**. See [Miro boards](miro.md).

**Export** (`Mod+Shift+E`) can take the nested diagrams along. A PDF has a page for each, by name, with
bookmarks, and pressing a nested diagram goes to its page. A PNG or SVG has them all in one picture,
each under its name. A very large PNG comes out at the sharpest a browser can draw, which the dialog
says beforehand; an SVG has no such limit.

## Diagram as code

Paste a Mermaid diagram (from a README, PR or design doc) straight onto the canvas, or use
**Search → Import…**, or import a `.mmd` file. In a flowchart, every `subgraph` becomes a nested diagram
you can open, links that cross subgraphs are drawn between the right ones, and every level is
auto-laid out — a flat README diagram becomes a navigable, multi-level map. A group with no name (one
that's only there to place things) is opened up where it is.

Paste a whole README, or import it: every Mermaid diagram in it comes in at once, beside each other, with
the heading each was under. One of a kind that can't be read (a Gantt chart, say) is left out, and named.

Everything Mermaid 13 reads in a flowchart is read here: shapes by name (`db@{ shape: cyl }`), signs
and icons, Markdown and HTML in labels, line ends (`--o`, `--x`) and colours (`style`, `classDef`,
`linkStyle`). **Export → Mermaid** writes them back in the syntax older versions know too, so it
shows in a GitHub README, and pasted back into MavisDraw it's the same map: nested systems and frames
are subgraphs round what's in them, and sticky notes are boxes in their colours. (Pictures, drawings and
words that stand on their own aren't in it.)

A Mermaid `erDiagram` becomes a table for each entity, with its keys, types and comments. Each
relationship is a crow's-foot connector between the rows it's about: from `customers.id` to
`orders.customer_id`, not just from one table to the other. **Export → Mermaid** writes a diagram of
database tables as an `erDiagram`.

A `classDiagram` becomes a table for each class: its kind and name, what it has, and what it does, with
static members underlined and abstract ones in italics. What they are to each other is drawn as in UML
(inheritance, composition, aggregation), and each `namespace` opens as a level of its own. To draw one by
hand, add a **Class** from the library or **Search**. **Export → Mermaid** writes classes as a
`classDiagram`.

A `sequenceDiagram` becomes lifelines with everything that happens between them: messages of every
kind (numbered, too), bars where someone is busy, notes, `loop`, `alt`, `par` and the other blocks,
groups of participants, and people who come and go. It's all ordinary shapes: move a lifeline and its
bars and messages come along. **Export → Mermaid** writes a diagram of lifelines, imported or drawn by
hand, as a `sequenceDiagram`.

A `stateDiagram-v2` is drawn as you'd draw it: rounded states between a start and an end, choices, forks
and joins, and notes beside what they're about. A state with states in it opens as a level of its own.
Several transitions between the same two states are a connector each, with their labels kept apart.

A title in a diagram's settings (`title: Orders`) goes above it, whichever kind it is.

## Embeds

**Share → Embed** publishes a map read-only: an iframe readers can click into (docs, wikis, Notion),
and a README image that stays current, with a dark-theme variant. See [embeds.md](embeds.md).

## On a phone or tablet

One finger moves about the map and two zoom it: shapes stay put until you pick one.

- **Tap** a shape to pick it. Then drag it to move it, or tap an arrow beside it to add the next shape.
- **Double-tap** to edit its text, or to open a nested diagram.
- **Hold** a shape for its menu, or hold and drag to move it at once. Hold an empty spot and drag to
  pick everything in an area.
- The button beside a nested diagram's name goes up a level.

## Keyboard shortcuts

`Mod` is ⌘ on macOS and Ctrl elsewhere.

| Key | Action |
|-----|--------|
| `?` | Every shortcut on one page |
| `V` / `H` | Select / Hand (pan) tool |
| `R` `E` `D` `B` `U` `L` `A` `P` `X` `T` `N` `F` `O` `C` | Rectangle, Ellipse, Diamond, Datastore, Queue, Line, Arrow, Pen, Eraser, Text, Sticky note, Frame, Nested diagram, Comment |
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
| `Enter` | Open the selected nested diagram, or edit the selected shape's / connector's label or frame's name |
| `Tab` while writing on a sticky note | Another note beside it, in rows inside a frame |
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
| Drag a connector's label | Slide it along the line, or put it beside it; close to the line, it goes back on |
| `Shift+Alt+T` | Tidy up: auto-layout the diagram (or the selection) along its connections |
