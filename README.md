# Orbital

A self-hostable team workspace foundation for feature planning, Kanban, documentation, and chat.

## Requirements

- Node.js 24 LTS recommended (`nvm use`), npm 11+
- PostgreSQL 17, locally installed or running through Docker Compose

## Run locally

```sh
npm ci
cp .env.example .env
# Replace BETTER_AUTH_SECRET with a random secret (openssl rand -hex 32).
docker compose up -d
npm run db:migrate
npm run dev
```

Without Docker, create a PostgreSQL database and update DATABASE_URL in .env.
Web: http://127.0.0.1:5173 · API: http://127.0.0.1:3001/api/health · Pages collaboration: ws://127.0.0.1:5173/api/pages/collaboration

## Checks

```sh
npm run typecheck
npm test
npm run build
```

`build` produces web assets; backend workspaces currently perform TypeScript checks and run through tsx in development. Production deployment is not configured.

## Layout

- apps/web: React, Vite, TanStack Router/Query, Tailwind, official shadcn/ui components with the default neutral theme, lazy-loaded Tiptap editor
- apps/api: Fastify, Better Auth, authenticated WebSocket connectivity
- apps/collab: legacy standalone placeholder; not started by npm run dev. Page collaboration runs inside apps/api.
- packages/db: PostgreSQL, Drizzle schema and migrations
- packages/shared: workspace permissions and shared types

## Current boundaries

The UI is a foundation shell, not a finished MVP. Pages supports persistent collaborative editing and private user/Team sharing. Email/password signup, login, persistent cookie sessions, logout, and workspace route protection are implemented. Profile editing and workspace onboarding are not built. Organization roles come from Better Auth; project roles are modeled separately. Shared permissions are an initial policy helper, not a complete authorization implementation. Direct chats, Teams, membership administration, persistent messages, and live invalidations are implemented. Team-owned tickets, boards, sprint/version planning, message notifications, voice calls, Home and personal widgets are implemented. Home → Orbital includes a review-and-approve Page-to-tickets assistant workflow; Demo mode works without credits and the OpenAI adapter requires a server API key. See [assistant setup](docs/assistant.md). General autonomous agent actions are not implemented. Pages collaboration authenticates sessions and checks effective page permissions.

Chat is company-wide: any registered user can start a direct chat by exact email. Direct chats require explicit participant membership; Team chats require Team membership. Server enforcement is required on every resource operation and realtime subscription. Agent actions will use the same permissions plus explicit action approval policies.

Message creation and membership mutations use database transactions and access checks. Future mentions must also check recipient access. Never trust a client-provided sender identity. Keep document CRDT state separate from relational ticket/chat state. Canvas rendering belongs in a lazy-loaded feature module; no WASM dependency is needed yet.

## Database changes

Edit packages/db/src/schema.ts, run `npm run db:generate`, review the generated SQL, then `npm run db:migrate`. Auth tables are generated from the Better Auth configuration with `npm run auth:schema`; generate and review a migration afterward. Commit migrations and package-lock.json. Never commit .env.

## Dependency audit

The initial audit reports four moderate findings in the Drizzle Kit → esbuild-kit → esbuild tooling chain, stemming from GHSA-67mh-4wv8-2f99. npm also includes this chain in its production audit because of peer dependency classification. The suggested automatic fix downgrades Drizzle Kit and was not applied. Keep database tooling local and revisit when upstream removes the old loader dependency.

## Authentication

Open `/signup` to create an account or `/login` to sign in. Signup signs the user in automatically. Workspace routes require a session. Logout revokes the session on the server and clears client query data. API access is checked independently of the frontend.

The development database is local PostgreSQL 17. Start it when needed with:

```sh
/opt/homebrew/opt/postgresql@17/bin/pg_ctl -D /opt/homebrew/var/postgresql@17 -l "$PWD/.local/postgres.log" -o "-h 127.0.0.1 -p 5432" start
```

It was started for this project without enabling automatic startup at login. Docker Compose remains an alternative; use only one server on port 5432.

`npm run test:integration` applies migrations to TEST_DATABASE_URL (must end in `_test`) and verifies signup, duplicate email rejection, password hashing, login, authenticated requests, and session revocation. It creates and removes its own test user. Never point this at a shared or production database.

Passwords use Better Auth's hashing and are never stored as plaintext. Email is unique. Sessions and credential accounts reference users and cascade on deletion. See `docs/authentication.md` for schema details.

The initial flow deliberately has no email verification, password reset, social login, or invitation onboarding. Rate limiting is enabled with the server-observed client address; multi-instance deployment will need a shared rate-limit store and explicit trusted proxy configuration.

## Chat and Teams

Open `/chat` to start a direct chat by a registered user's email or create a Team. The creator is the first admin. Admins can edit/delete a Team, add/remove members, and promote/demote admins. Members can chat and leave; at least one admin must remain. See `docs/chat-policies.md` for the schema, endpoints, and policy matrix.

`npm run test:integration` also checks Team CRUD, unauthorized/non-member access, removal, direct-chat uniqueness, message retry deduplication, pagination precision, concurrent admin changes, and revoked WebSocket sessions.

## Spaces

Orbital uses a route-derived space switcher in the sidebar header. Conversations shows Teams and Chats; Work shows Overview, Feature planning, and Kanban; Pages shows All pages; Releases shows its overview placeholder. The switcher remembers the last visited view in each space during the current session. Sidebar branding is a temporary monochrome orbital icon. Typography uses the existing role classes and shadcn theme.

## Pages

Open /pages for the Pages table. Create private standalone pages, edit collaboratively, and share with people or Teams as Viewer/Editor. Owners manage grants and deletion. See docs/pages.md for schema, policies, persistence, and deployment limits.
