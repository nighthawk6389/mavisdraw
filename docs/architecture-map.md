# Architecture: MavisDraw

### Elements

- [rectangle] "Browser / User" (pattern: person)
- [rectangle] "Coding Agent (Claude Code, Cursor…)" (pattern: external-system)
- [portal] "Web App" → drills into "Web App"
  - github: nighthawk6389/mavisdraw @ apps/web
- [portal] "API Server" → drills into "API Server"
  - github: nighthawk6389/mavisdraw @ apps/server
- [portal] "Shared Packages" → drills into "Shared Packages"
  - github: nighthawk6389/mavisdraw @ packages
- [cylinder] "PostgreSQL"
- [rectangle] "Anthropic API" (pattern: external-system)
- [rectangle] "GitHub" (pattern: external-system)
- [rectangle] "SMTP Mail" (pattern: external-system)
- [rectangle] "SSO Identity Provider (OIDC)" (pattern: external-system)
- [rectangle] "Sentry" (pattern: external-system)

### Connections

- "Browser / User" -->[HTTPS] "Web App"
- "Web App" -->[REST /api] "API Server"
- "Web App" -->[WebSocket (Yjs)] "API Server"
- "Coding Agent (Claude Code, Cursor…)" -->[MCP /api/mcp] "API Server"
- "Web App" --> "Shared Packages"
- "API Server" --> "Shared Packages"
- "API Server" -->[Drizzle] "PostgreSQL"
- "API Server" -->[AI SDK] "Anthropic API"
- "API Server" -->[OAuth, App, webhooks] "GitHub"
- "API Server" -->[nodemailer] "SMTP Mail"
- "API Server" -->[OIDC] "SSO Identity Provider (OIDC)"
- "API Server" --> "Sentry"
- "Web App" --> "Sentry"

## Web App

### Elements

- [rectangle] "Routes & Layout"
- [rectangle] "Editor Components"
- [rectangle] "Canvas Renderer (static + interactive)"
- [rectangle] "InteractionManager"
- [rectangle] "Zustand Stores"
- [rectangle] "History (undo/redo)"
- [rectangle] "Collaboration (Yjs)"
- [rectangle] "API Services"
- [rectangle] "Diagram / Model Sync"
- [rectangle] "Offline Journal & Local Store"
- [rectangle] "Agent Panel"
- [rectangle] "Import (drawio, excalidraw, mermaid, miro)"
- [rectangle] "Present & Embed"

### Connections

- "Routes & Layout" --> "Editor Components"
- "Editor Components" --> "Canvas Renderer (static + interactive)"
- "Editor Components" --> "InteractionManager"
- "InteractionManager" --> "Zustand Stores"
- "Editor Components" --> "Zustand Stores"
- "Canvas Renderer (static + interactive)" -->[reads] "Zustand Stores"
- "Zustand Stores" --> "History (undo/redo)"
- "Zustand Stores" --> "Collaboration (Yjs)"
- "Zustand Stores" --> "Diagram / Model Sync"
- "Diagram / Model Sync" --> "API Services"
- "Diagram / Model Sync" --> "Offline Journal & Local Store"
- "Agent Panel" -->[proposals] "Zustand Stores"
- "Agent Panel" --> "API Services"
- "Import (drawio, excalidraw, mermaid, miro)" --> "Zustand Stores"
- "Present & Embed" --> "Canvas Renderer (static + interactive)"

## API Server

### Elements

- [rectangle] "Fastify App"
- [rectangle] "Auth & Sessions (auth, oauth, sso, tokens)"
- [rectangle] "Projects, Diagrams & Workspaces"
- [rectangle] "Sharing, Comments & Tours"
- [rectangle] "Architecture Model"
- [rectangle] "Proposals"
- [rectangle] "AI Agent Chat"
- [rectangle] "Repo Investigations"
- [rectangle] "MCP Server"
- [rectangle] "GitHub Integration (OAuth + App)"
- [rectangle] "PR Checks & Drift"
- [rectangle] "Code Check"
- [rectangle] "Embeds"
- [rectangle] "Mailer"
- [rectangle] "Hocuspocus Collab (WebSocket)"
- [cylinder] "Drizzle DB Layer"

### Connections

- "Fastify App" --> "Auth & Sessions (auth, oauth, sso, tokens)"
- "Fastify App" --> "Projects, Diagrams & Workspaces"
- "Fastify App" --> "Sharing, Comments & Tours"
- "Fastify App" --> "Architecture Model"
- "Fastify App" --> "Proposals"
- "Fastify App" --> "AI Agent Chat"
- "Fastify App" --> "Repo Investigations"
- "Fastify App" --> "MCP Server"
- "Fastify App" --> "GitHub Integration (OAuth + App)"
- "Fastify App" --> "Embeds"
- "Fastify App" --> "Hocuspocus Collab (WebSocket)"
- "MCP Server" --> "Architecture Model"
- "MCP Server" -->[propose_update] "Proposals"
- "MCP Server" -->[check_code] "Code Check"
- "AI Agent Chat" -->[propose_changes] "Proposals"
- "AI Agent Chat" --> "GitHub Integration (OAuth + App)"
- "Repo Investigations" --> "GitHub Integration (OAuth + App)"
- "GitHub Integration (OAuth + App)" -->[webhooks] "PR Checks & Drift"
- "PR Checks & Drift" --> "Code Check"
- "Auth & Sessions (auth, oauth, sso, tokens)" --> "Mailer"
- "Sharing, Comments & Tours" --> "Mailer"
- "Projects, Diagrams & Workspaces" --> "Drizzle DB Layer"
- "Architecture Model" --> "Drizzle DB Layer"
- "Proposals" --> "Drizzle DB Layer"
- "Hocuspocus Collab (WebSocket)" -->[Yjs docs] "Drizzle DB Layer"
- "Auth & Sessions (auth, oauth, sso, tokens)" --> "Drizzle DB Layer"

## Shared Packages

### Elements

- [rectangle] "@mavisdraw/types"
- [rectangle] "@mavisdraw/math"
- [rectangle] "@mavisdraw/llm"
- [rectangle] "@mavisdraw/compat"
- [rectangle] "@mavisdraw/export"

### Connections

- "@mavisdraw/math" --> "@mavisdraw/types"
- "@mavisdraw/llm" --> "@mavisdraw/types"
- "@mavisdraw/compat" --> "@mavisdraw/types"
- "@mavisdraw/export" --> "@mavisdraw/types"
- "@mavisdraw/export" --> "@mavisdraw/math"
