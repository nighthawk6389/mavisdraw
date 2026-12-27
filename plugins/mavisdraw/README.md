# MavisDraw plugin for Claude Code

**draw-map** draws an architecture map from scratch as a `.mavisdraw` file: from a description, a
conversation or a codebase. Claude writes the map as MavisDraw's Markdown, using the right shape
for each part (a topic for a Kafka topic, a gateway for an API gateway, a queue, a database, a
cache, an outside system…), and keeps each level small enough to read, with detail on nested
levels. A script lays it out in layers, picks the direction that crosses fewest connectors, and
reports what would still read badly (crossings, hubs, loose shapes, names that don't match) so
Claude can fix the map before you open it. With MavisDraw connected (step 1 below), Claude creates
the map there, or, when the system has a map already, proposes the changes to it for someone to
review and apply. Without it, import the file (or paste it) with **Import** (Ctrl/⌘+O). Ask Claude
to "draw the architecture of this repo as a MavisDraw map", or run `/mavisdraw:draw-map`.

**check-map** checks the repository you're working in against its MavisDraw architecture map: what
changed in its services, packages, databases, caches, topics, queues and outside services since the
map was made, whether the map shows each change yet, and the update the map needs. Claude reads the
files behind each change to explain it, and, when you agree, proposes the update for someone to
review in MavisDraw.

It's what MavisDraw's pull request checks do, for work that isn't a pull request yet, with no
GitHub App to set up.

## Install

```sh
# 1. Connect Claude Code to your MavisDraw (your server's address; signs in through the browser)
claude mcp add --transport http mavisdraw https://<MavisDraw API host>/api/mcp

# 2. Add the plugin
claude plugin marketplace add nighthawk6389/mavisdraw
claude plugin install mavisdraw@mavisdraw
```

Then ask Claude to "check the architecture map", or run `/mavisdraw:check-map`. (draw-map works
with step 2 alone, writing a file you import.)

## What runs on your computer

`skills/check-map/scripts/analyze.mjs` lists the repository's files (git's list: tracked and new,
without what's ignored) and reads its build files, compose, Kubernetes manifests, Helm charts, Terraform, example env
files and Spring configuration. In services that use a message broker it also reads source files, for
the names of topics and queues (`source: false` in `.mavisdraw/topology.yml` turns that off). It
never reads `.env`, and sends nothing anywhere: it
prints the architecture it found, and Claude passes that to MavisDraw's `check_code` tool.

`skills/draw-map/scripts/build.mjs` reads the Markdown file you give it and writes the
`.mavisdraw` file next to it (or where `--out` says). It reads nothing else and sends nothing
anywhere.

The scripts are generated from `packages/compat/src/repo/skillCli.ts` (the analyzer MavisDraw
itself uses) and `packages/compat/src/draw/drawCli.ts` (MavisDraw's own Markdown reader and import
layout) by `pnpm --filter @mavisdraw/compat run build:skill`; a test fails if either is out of date.
