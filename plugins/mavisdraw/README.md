# MavisDraw plugin for Claude Code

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

Then ask Claude to "check the architecture map", or run `/mavisdraw:check-map`.

## What runs on your computer

`skills/check-map/scripts/analyze.mjs` lists the repository's files (git's list: tracked and new,
without what's ignored) and reads its build files, compose and Kubernetes manifests, example env
files and Spring configuration. It never reads source code or `.env`, and sends nothing anywhere: it
prints the architecture it found, and Claude passes that to MavisDraw's `check_code` tool.

The script is generated from `packages/compat/src/repo/skillCli.ts` (the analyzer MavisDraw itself
uses) by `pnpm --filter @mavisdraw/compat run build:skill`; a test fails if it's out of date.
