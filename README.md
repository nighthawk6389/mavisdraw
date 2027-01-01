<p align="center">
  <a href="docs/film.md">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/hero-still.webp">
      <img src="docs/media/hero.webp" width="100%" alt="Dive in. MavisDraw showing a ferry company’s ticket system: the pointer opens the Bookings box, then the Booking API inside it, and goes back up to the whole.">
    </picture>
  </a>
</p>

# MavisDraw

Architecture diagrams you can dive into. Any box can hold another diagram, so one map goes from the
whole system down to a single service, and every level still fits on a screen.

**[Watch the film](docs/film.md)** (53 seconds), **[run it yourself](#run-it-yourself)**, or
**[read the guide](docs/guide.md)**.

## Start from the code you have

Point MavisDraw at a GitHub repository, a whole organization or a folder on your computer. You get a
box for each service, linked to its code, with the databases, caches and topics it uses and the services
it calls. It works this out from build files, `docker-compose`, Kubernetes, Helm, Terraform and Spring
config, and never reads a real `.env`. [How a repository becomes a map](docs/topology.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/code-dark.webp">
  <img src="docs/media/code-light.webp" width="100%" alt="A map made from a repository: gateway calls bookings and sailings; bookings calls payments, publishes booking.confirmed to Kafka, and uses PostgreSQL and Redis.">
</picture>

## Keep it true

With the GitHub App installed, a pull request that changes the architecture suggests its own map update.
Read what would change, press **Apply**, and the new service is drawn beside what it talks to. You can
also check a map against the code whenever you like, and fix each difference with a click.
[Pull request checks](docs/pr-checks.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/review-dark.webp">
  <img src="docs/media/review-light.webp" width="100%" alt="A proposed update from pull request 128, “Tell crew about cancelled sailings”: add crew-alerts, add the topic sailing.cancelled, and connect them, with Apply and Dismiss.">
</picture>

## Work on it together

Everyone edits the same map at once. Comments stay with the shape they’re about, on every level. Undo
only takes back your own changes. Lose your connection and what you draw is kept, then saved when you’re
back. A view link opens for anyone, without an account.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/together-dark.webp">
  <img src="docs/media/together-light.webp" width="100%" alt="Three people on one map: Sam has the Boarding box selected, Noor points at Payments, and a comment on the crew app asks “Should crew hear about cancellations too?”">
</picture>

## Or just draw

Flowcharts, sticky notes, frames, and tables you can fill from a spreadsheet. There’s a shape for
each pattern programmers draw, from dead-letter queues to API gateways, and icons for the common services
of AWS, Google Cloud, Azure and Kubernetes. Keep it crisp or make it look drawn by hand.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/board-dark.webp">
    <img src="docs/media/board-light.webp" width="49%" alt="A board for a storm day: a flowchart from “Storm warning”, four sticky notes in a frame called “What could go wrong?”, and an on-call table.">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/board-drawn-dark.webp">
    <img src="docs/media/board-drawn-light.webp" width="49%" alt="The same board with hand-drawn lines and brighter colours.">
  </picture>
</p>

## Bring your coding agent

Claude Code, Cursor and other MCP clients can read your maps, find the component that owns a file, and
propose an update when their change alters the architecture. Nothing changes until someone applies it.
For Claude Code there’s a plugin that also draws new maps and checks existing ones:

```sh
claude plugin marketplace add nighthawk6389/mavisdraw
claude plugin install mavisdraw@mavisdraw
```

[Connecting an agent](docs/mcp.md)

## Take it with you

Paste a Mermaid flowchart and each `subgraph` becomes a box that opens. Import from draw.io,
Excalidraw and [Miro](docs/miro.md), and export to draw.io, Excalidraw, Mermaid, Structurizr, SVG,
PNG and PDF. Embed a live map in your docs, or put one in a README as a picture that keeps itself
current. [Embeds](docs/embeds.md)

On a phone, the whole editor works by touch.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/phone-dark.webp">
    <img src="docs/media/phone-light.webp" width="560" alt="MavisDraw on a phone: the Bookings box selected with an Open button above it, and the diagram inside it.">
  </picture>
</p>

## Run it yourself

You need Docker. This builds MavisDraw and starts it with its own Postgres:

```sh
git clone https://github.com/nighthawk6389/mavisdraw.git
cd mavisdraw/deploy
./setup.sh http://localhost:8080
docker compose up -d --build
```

Open http://localhost:8080, create an account, and pick **Explore a sample** to see a finished map.
[Self-hosting](docs/self-hosting.md) covers a real address with HTTPS, email, single sign-on, GitHub and
backups.

To work on the code, with Node.js 22 and pnpm 10:

```sh
pnpm install
docker compose up -d postgres
pnpm run dev    # http://localhost:3000
```

## Documentation

- [Guide](docs/guide.md): every feature and keyboard shortcut
- [Mapping code](docs/topology.md): what’s read from a repository, and teaching it your own technology
- [Pull request checks](docs/pr-checks.md): setting up the GitHub App
- [Coding agents](docs/mcp.md): MCP, sign-in, limits, and the Claude Code plugin
- [Embeds](docs/embeds.md): live maps in docs, wikis and READMEs
- [Pattern shapes](docs/patterns.md): the notation, and what each shape means
- [Miro boards](docs/miro.md): bringing them over, and what stays behind
- [Self-hosting](docs/self-hosting.md): your own server, with [single sign-on](docs/sso.md)
- [Deploying](docs/deploying.md): Docker, Render, or by hand, and running it
- [Development](docs/development.md): project layout, scripts and tests

## License

[Apache License 2.0](LICENSE). See also [NOTICE](NOTICE).
