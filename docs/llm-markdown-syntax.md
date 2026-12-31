# MavisDraw LLM-Readable Markdown Syntax

This document defines the structured Markdown format that MavisDraw uses to represent architecture diagrams. The format is designed to be both human-readable and LLM-parseable, focusing on **topology** — element names, types, connections, and code links. No coordinates, sizes, or styling, but for [formats](#formats) in words and [how tables look](#how-a-table-looks).

## Quick Example

```markdown
# Architecture: My System

### Elements

- [rectangle] "API Gateway" → connected to "Auth Service", "User Service"
- [rectangle] "Auth Service"
- [portal] "User Service" → drills into "User Service Detail"
  - github: acme/user-service @ src/
- [ellipse] "Cache"

### Connections

- "API Gateway" -->[REST] "Auth Service"
- "API Gateway" -->[gRPC] "User Service"
- "Auth Service" --> "Cache"

## User Service Detail

### Elements

- [rectangle] "UserController" → connected to "UserRepository"
- [rectangle] "UserRepository"
- [diamond] "Rate Limiter"

### Connections

- "UserController" --> "UserRepository"
- "Rate Limiter" --> "UserController"
```

## Syntax Reference

### Root Header

```
# Architecture: {project name}
```

The top-level heading identifies the project. Everything below belongs to the root diagram. Always write
it; what's read is forgiving: the first heading names the root diagram, whatever it says and whatever its
level, so part of a map (from `## Orders` on, or just its `### Elements`) can be pasted by itself.

### Diagram Sections

Nested diagrams (linked via portals) use headings level 2+:

```
## {Diagram Title}
### {Nested Diagram Title}
#### {Deeply Nested Diagram Title}
```

Heading depth determines the nesting hierarchy. Headings titled `Elements` or `Connections` are reserved section markers and are not treated as diagram names.

### Elements Section

```
### Elements
```

This sub-heading marks the start of the element list for the current diagram.

#### Shape Elements

```
- [{type}] "{label}"
- [{type}] "{label}" (pattern: {pattern}) (icon: {icon}) → connected to "{target1}", "{target2}"
```

**Supported types**: `rectangle`, `ellipse`, `diamond`, `triangle`, `cylinder` (a database), `queue`

| Part | Required | Description |
|------|----------|-------------|
| `[{type}]` | Yes | Element type in square brackets |
| `"{label}"` | Yes | Element name in double quotes. `<br>` is a new line, and `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` and `[links](https://…)` are formats (see [Formats](#formats)) |
| `(pattern: {pattern})` | No | On a `rectangle`: the pattern it's drawn as, e.g. `topic`, `dead-letter`, `cache`, `external-system` (the ids in [patterns.md](patterns.md)), or a general shape (`hexagon`, `cloud`, `document`, `star`…). Unknown names are ignored. |
| `(icon: {icon})` | No | Its icon, by id (`database`, `credit-card`…) |
| `→ connected to ...` | No | Inline hint listing outgoing connections. Informational — the `Connections` section is authoritative. |

#### Tables

A table is a `[table]` line with a Markdown table under it:

```markdown
- [table] "Service · Owner"
  | Service | Owner |
  | --- | --- |
  | **Checkout** | Payments team |
  | **Search** | Discovery |
```

Its name is its titles joined with ` · ` (that's what a connection to it says). The first row is its
titles; leave that row's cells empty for a table without any. A first column all in bold is titles
too. In a cell, `<br>` is a new line, `\|` a bar, and `**bold**`, `*italic*`, `~~struck~~`,
`` `code` `` and `[links](https://…)` are formats (`_` works as `*` does, round whole words). `---:`
under a title puts its column's words on the right, `:---:` in the middle. A cell with only `<` in it
is part of the one to its left, and one with only `^` part of the one above, so merged cells are
written like this:

```markdown
- [table] "Team · Quarter 1"
  | Team | Quarter 1 | < | < |
  | --- | --- | --- | --- |
  | ^ | Jan | Feb | Mar |
  | Checkout | 4 | 5 | 7 |
```

What stands in a table's cells (a board's cards, a team's services) is said under its rows: the row,
the column, and the shapes there, which are defined as usual in the same section:

```markdown
- [table] "Board"
  | Team | To do | Doing |
  | --- | --- | --- |
  | Payments |  |  |
  - in "Payments", "Doing": "Refunds", "Ledger"
- [rectangle] "Refunds" (pattern: sticky-note)
- [cylinder] "Ledger"
```

A row is called by what its first cell says (or any other of its cells), a column by its title; either
can be a number, counted from 1 with the titles as the first row. The cell grows to hold them.

A Markdown table on its own, without the `[table]` line, is read as one as well. Every row has at most
as many cells as there are titles; a table holds up to 2000 cells, in up to 200 columns.

A table isn't a component of the system, so it's left out of the model. A coding agent's proposal can
add one or change what it says: written again with other words, rows or columns, only what's different
is changed, and its connections, the shapes in its cells, and the colours and sizes it doesn't mention
stay ([MCP tools](mcp.md#tools)).

##### How a table looks

Lines under a table's rows say how it looks, where that isn't as a new one does:

```markdown
- [table] "Service · Owner · State"
  | Service | Owner | State |
  | --- | --- | ---: |
  | API | Payments | Live |
  | Search | Discovery | Late |
  - style: striped, lines: rows, border: grey
  - style column "Owner": font: monospace
  - style row "Search": fill: light red
  - style "Search", "State": text: red, size: 20
  - widths: "Service" 200, "Owner" 120
```

| Line | Is about |
|------|----------|
| `- style: …` | The table as a whole |
| `- style column "Owner": …` | The cells of a column |
| `- style row "Search": …` | The cells of a row; what it says counts for more than what the column says |
| `- style "Search", "State": …` | One cell (its row, its column), which counts for most |
| `- widths: "Owner" 120, …` | How wide columns are |
| `- heights: "Search" 80, …` | How high rows are at least; `default`: as high as their words need |

Rows and columns go by name or number, as above: the row of titles is `row 1`.

| Of the table | Of cells | Values |
|--------------|----------|--------|
| `striped`, `compact` | | `striped: no` takes it away |
| `lines` | | `all`, `rows`, `columns`, `outline`, `none` |
| `fill` | `fill` | A colour, or `none` |
| `border` | `text` | A colour, or `default` |
| `size` | `size` | The text's, 8 to 200, or `default` |
| `font` | `font` | `sans-serif`, `serif`, `hand-drawn`, `rounded`, `monospace`, or `default` |
| | `align` | `left`, `center`, `right` (a whole column's is said with `---:`, as usual) |
| | `vertical` | `top`, `middle`, `bottom` |

A colour is one of the app's by name — `black`, `red`, `green`, `blue`, `orange`, `violet`, `teal`,
`pink`, `grey`, `white`, and light ones for fills (`light red`, `light yellow`…; a fill that's only
`red` is the light one) — or `#rrggbb`.

What isn't said is as a new table has it; in a proposal, as the table on the map has it already. When
MavisDraw writes a table it says its colours, fonts, stripes and lines, but not its sizes: like where
things are, those are only read.

#### Portal Elements

Portals represent drill-down sub-diagrams and/or links to GitHub repositories:

```
- [portal] "{label}"
- [portal] "{label}" → drills into "{Nested Diagram Title}"
  - github: {owner}/{repo} @ {path} ({ref})
```

| Part | Required | Description |
|------|----------|-------------|
| `"{label}"` | Yes | What the system is called, with [formats](#formats) |
| `→ drills into "{title}"` | No | Links to a nested diagram section (matched by title). Without one, it opens into an empty diagram |
| `github: ...` | No | Links to a GitHub repository (see below) |

A portal can have both a nested diagram link and a GitHub link simultaneously.

### GitHub Links

GitHub links appear as indented sub-items under portal elements:

```
  - github: {owner}/{repo}
  - github: {owner}/{repo} @ {path}
  - github: {owner}/{repo} @ {path} ({ref})
```

| Part | Required | Default | Description |
|------|----------|---------|-------------|
| `{owner}/{repo}` | Yes | — | GitHub repository (e.g., `acme/api-gateway`) |
| `@ {path}` | No | `""` (repo root) | File or directory path (e.g., `src/controllers/`) |
| `({ref})` | No | `main` | Branch or tag. Omitted when `main` or `HEAD` on serialization. |

**Examples:**
```
  - github: acme/user-service
  - github: acme/user-service @ src/
  - github: acme/user-service @ src/controllers/UserController.ts (develop)
```

### Links

Any element or connection can open a web page, another diagram of the map or a shape on one, as an indented sub-item under it:

```
- [rectangle] "Orders API"
  - link: https://wiki.acme.com/runbooks/orders
- [cylinder] "Orders DB"
  - link: "Payments"
- [rectangle] "Checkout"
  - link: "Payments" › "Ledger"
```

```
- "Orders API" -->[HTTPS] "Payments"
  - link: https://api.acme.com/payments/openapi
```

| Value | Description |
|-------|-------------|
| An address | `http`, `https` or `mailto`; without a scheme (`acme.com/x`), `https` is assumed. Anything else is left out. |
| `"{Diagram title}"` | Another diagram of the map, by its title. For what's *inside* an element, use a portal instead. |
| `"{Diagram title}" › "{Name}"` | A shape on that diagram, by its name there (`>` works too). When there's none of that name, the link goes to the diagram. Written only when no other shape there has the name. |

### Formats

What a shape, a nested system, a frame, a note, a connection or a table's cell says can have formats,
in the usual Markdown:

```markdown
- [rectangle] "**Orders** API<br>*(Java 21)*"
  - text: • takes [payments](https://acme.com/pay)
- [cylinder] "`orders` DB"
- [portal] "Billing *(v2)*" → drills into "Billing"

- "Orders API (Java 21)" -->[**SQL**, `read-only`] "orders DB"
```

| Written | Is |
|---------|----|
| `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` | That format (`_` works as `*` does, round whole words) |
| `[words](https://…)` | Words that open a web page. Only `http`, `https` and `mailto` addresses; other links are left as they're written |
| `<br>` | A new line, in a name, a connection's label or a cell |
| `\*`, `\_`, `\[`, `` \` ``… | The character itself. Names like `order_items` need none: marks count only where Markdown says they do |

**Wherever a name is referred to** (connections, `→ connected to`, `in` lines, links to a shape), it's
written plain, on one line: `"Orders API (Java 21)"`. One written with its formats is understood as well,
and capitals and extra spaces make no difference.

**A nested system's name and a frame's** are on one line, and words in them can't be links: what they're
the name of has one (a `- link:` line). A nested system's name is a title, drawn in bold: that isn't
said, and `**bold**` in one means that the rest of it isn't. A heading is plain text.

Underline, colours, the marker pen and links on words to another diagram have no Markdown, so they
aren't said; a coding agent's proposal that changes the words around them keeps them on the words
that stay.

### Text under a name

A shape's name is its label's title. A list under it (and any lines after that) goes below the element, a line each:

```markdown
- [rectangle] "Orders API"
  - text: • takes payments
  - text:    • by card
  - text: • ships orders
```

List items start with `• ` (or `- `) or `1. `, and are nested by three spaces. They take the same
[formats](#formats). Connections use the name alone. A note is all name: its lines are in its quotes,
with `<br>` between them.

### Connections Section

```
### Connections
```

This sub-heading marks the start of the connection list.

#### Arrow Connections

```
- "{from}" --> "{to}"
- "{from}" -->[{label}] "{to}"
```

| Part | Required | Description |
|------|----------|-------------|
| `"{from}"` | Yes | Source element label (must match an element in the Elements section) |
| `-->` | Yes | How it's drawn: an arrow, or one of [the others](#other-connectors) |
| `[{label}]` | No | Connection label in square brackets (e.g., `[REST]`, `[gRPC]`, `[HTTP/2]`), with [formats](#formats) and brackets of its own as long as they're in pairs: `[see [the docs](https://…)]` |
| `"{to}"` | Yes | Target element label |

An end at a table can be at one of its rows, called by what its first cell says (or any other of its
cells), or at a column, by its title; it stays there as the table changes. A row can point to another row
of its own table as well:

```markdown
- "Orders" › "customer_id" -->[belongs to] "Customers" › "id"
- "Orders" › "parent_id" --> "Orders" › "id"
```

#### Other Connectors

In place of `-->`, the way Mermaid writes them:

| Written | What it is |
|---------|------------|
| `<-->` | An arrow both ways |
| `---` | A plain line |
| `-.->`, `<-.->`, `-.-` | The same, dashed |
| `\|\|--o{` | How many of each a data model joins (crow's feet). An end is `\|\|` (one), `o\|` (zero or one), `o{` (zero or many), `\|{` (one or many) or `{` (many); on the left, the other way round: `\|o`, `}o`, `}\|`, `}` |
| `--\|>` | Is a kind of (an outlined triangle) |
| `*--`, `o--` | Is made of, has (a filled or outlined diamond) |

Dashed ones of these have dots: `..|>`, `||..o{`.

```markdown
- "Customer" ||--o{[places] "Order"
- "Cat" --|> "Animal"
- "API" -.->[async] "Billing"
```

An arrow whose only head is where it starts is written the way it points.

#### Sequence Diagrams

Messages between lifelines (`(pattern: lifeline)`) are listed in the order they happen, from one
lifeline to another; the bars that show when someone is busy aren't listed. What a block (`loop`, `alt`)
is around isn't said, and Markdown read back is laid out as any other map: to move a sequence diagram
from one place to another, use Mermaid.

### Complete Grammar (EBNF-like)

```
document        = root-header , { blank-line } , diagram-body , { nested-diagram }
root-header     = "# Architecture: " , text , newline
nested-diagram  = heading , { blank-line } , diagram-body

diagram-body    = [ elements-section ] , [ connections-section ]

elements-section    = elements-heading , { blank-line } , { element-line }
connections-section = connections-heading , { blank-line } , { connection-line }

elements-heading    = heading-prefix , " Elements" , newline
connections-heading = heading-prefix , " Connections" , newline

heading         = heading-prefix , " " , text , newline
heading-prefix  = "##" | "###" | "####" | "#####" | "######"

table-rows      = markdown-table  (* its lines indented by two spaces *)
element-line    = "- [" , type , "] \"" , label , "\"" , [ connection-hint ] , newline , [ github-line ] , [ link-line ] , { text-line } , [ table-rows , { in-line | look-line } ]
in-line         = "  - in " , track , ", " , track , ": " , label-list , newline  (* a table's row and column *)
look-line       = "  - style" , [ " row " , track | " column " , track | " " , track , ", " , track ] , ": " , look , { ", " , look } , newline
                | "  - " , ( "widths" | "heights" ) , ": " , track , " " , number , { ", " , track , " " , number } , newline
look            = name , [ ": " , value ]  (* see "How a table looks" *)
track           = "\"" , row , "\"" | number
type            = "rectangle" | "ellipse" | "diamond" | "triangle" | "cylinder" | "queue" | "table" | "portal"
label           = text  (* no double quotes; formats where a shape is defined, plain where it's referred to *)
connection-hint = " → connected to " , label-list
                | " → drills into \"" , text , "\""
label-list      = "\"" , label , "\"" , { ", \"" , label , "\"" }

github-line     = "  - github: " , owner , "/" , repo , [ " @ " , path ] , [ " (" , ref , ")" ] , newline
text-line       = "  - text: " , text , newline
link-line       = "  - link: " , ( address | "\"" , text , "\"" , [ " › \"" , label , "\"" ] ) , newline

connection-line = "- " , end , " " , arrow , [ "[" , text , "]" ] , " " , end , newline , [ link-line ]
end             = "\"" , label , "\"" , [ " › \"" , row , "\"" ]
row             = text  (* a cell of a table's row, or a column's title *)
arrow           = [ start ] , line , [ end ]
line            = "--" | "---" | "-.-" | ".."
start           = "<" | "<|" | "*" | "o" | "|" | "||" | "|o" | "}o" | "}|" | "}"
end             = ">" | "|>" | "*" | "o" | "|" | "||" | "o|" | "o{" | "|{" | "{"

text            = { any character except newline }
owner           = { alphanumeric | "-" | "_" }
repo            = { alphanumeric | "-" | "_" | "." }
path            = { any character except whitespace and "(" }
address         = { any character except whitespace }
ref             = { any character except ")" }
blank-line      = newline
```

## Serialization Rules

When MavisDraw **exports** a diagram to this format:

1. **Deleted elements are excluded** — elements with `isDeleted: true` are omitted.
2. **Element labels come from bound text** — shapes use the text of their bound text element, with its bold, italic, struck-through, code and web links; underline, colours, sizes and links to another diagram aren't kept. A double quote in a name is written as a single one. Falls back to `{type}_{id}` if no text.
3. **Portal labels use the portal's label property**.
4. **GitHub refs `main` and `HEAD` are omitted** for brevity.
5. **Only bound connections are listed** — arrows must have both `startBinding` and `endBinding` to appear in the Connections section.
6. **Nested diagrams are rendered recursively** — portals with `targetDiagramId` trigger rendering of the child diagram as a sub-section.
7. **Freedraw elements are excluded** — hand-drawn paths don't have meaningful topology.
8. **Tables are written as Markdown tables** — their words with bold, italic, struck-through, code and web links, merged cells and each column's alignment — with a line for each way [they look](#how-a-table-looks) that a new one doesn't. Colours within a cell's words, underline and the sizes of rows and columns aren't kept.
9. **Arrow labels use bracket syntax** — `-->[REST]` rather than a separate line, with the same formats.
10. **The `→ connected to` hint on element lines is informational** — it summarizes outgoing connections but the Connections section is the source of truth.

## Deserialization Rules

When MavisDraw **imports** from this format:

1. **Shapes keep their type** — `[ellipse]`, `[diamond]`, `[cylinder]`, `[queue]` and `[table]` are drawn as such, `[portal]` as a portal, anything else as a rectangle; `(pattern: …)` on a `[rectangle]` draws that pattern (topic, gateway, cache…).
2. **Each level is laid out in layers along its connections** (`layoutScene` in `@mavisdraw/export`, the same layout the draw-map skill uses): each pattern at its own size and in its colours, left to right unless top to bottom crosses fewer connectors, and connectors at right angles (straight when the shapes line up), routed around shapes in the way and spread along a side when several share it. `deserializeScene` alone places shapes in a 4-column grid (250px by 150px from (100, 100)); importing in the app lays them out.
3. **Connection labels create bound text elements** on the arrow.
4. **Portal `→ drills into` creates a link** to the matching nested diagram section by title; a portal without one opens into an empty diagram.
5. **Unresolved labels in connections are silently skipped** — if a connection references a label that doesn't exist in the Elements section, the arrow is not created.
6. **Frames are said, not drawn** — `- [frame] "Payments" around "API", "Ledger"` in a map's Markdown says which shapes a frame is drawn round; Markdown has no places, so the line is left out when it's read back. A connection to all of what's in one says so (`"Web" --> frame "Payments"`) and is left out too: connect the shapes instead.
7. **The parser is line-based and lenient** — blank lines, extra whitespace, and minor formatting variations are tolerated.

Import it with **Import** (Ctrl/⌘+O): choose the `.md` file or paste its text. Pasting it straight
onto the canvas works too. The draw-map skill in the Claude Code plugin (`plugins/mavisdraw`) writes
maps in this format and builds them into `.mavisdraw` files.

## Use Cases

- **LLM diagram generation**: An AI agent can produce this Markdown to create architecture diagrams.
- **LLM diagram understanding**: Export existing diagrams for AI analysis of architecture topology.
- **Version-control-friendly**: Plain text format that diffs well in Git.
- **Agentic workflows**: An AI agent reads this format, understands the architecture, browses linked GitHub repos, and suggests modifications — all without needing pixel-level diagram data.

## AI Chat Integration

The built-in AI Chat panel (see `docs/github-llm-integration.md`) uses this format as the bridge between the visual canvas and the AI agent:

1. **On every chat request**, the frontend serializes the current diagram to this Markdown via `serializeScene()` and sends it as `diagramMarkdown` in the request body.
2. **The system prompt** includes the full Markdown so the agent can see the current architecture.
3. **The agent's `browse_diagram` tool** returns this same Markdown, letting the agent re-read it during multi-step tool use.
4. **The agent proposes changes** using element labels from this format — e.g., `"Add a rectangle labeled 'Database' connected to 'API Gateway'"` maps to the labels in the `### Elements` section.

This means the Markdown syntax is not just an export format — it is the live representation of the diagram that the AI operates on.
