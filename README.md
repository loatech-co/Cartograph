# Cartograph

Visual maps of a product's screens and flows. An agent reads the repo, captures every screen in the
right state with Playwright, and Cartograph draws them on a canvas connected by arrows that say what the
user does. Requirements: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md). QA status: [docs/QA.md](docs/QA.md).

## Stack

- Next.js 16 (App Router) + TypeScript + Tailwind 4, deployed on Vercel
- Supabase (shared project loatech-apps, schemas `cartograph` + `cartograph_private`): Auth (email + password, magic link), Postgres with RLS, Storage (`captures`, private), Realtime
- React Flow 13 canvas, dagre auto layout
- `cli/`: the `cartograph` CLI and local stdio MCP (Playwright)
- `/api/mcp`: remote MCP (Streamable HTTP, API token)
- `shared/`: error catalog and spec schema used by the app and the CLI

## Local development

```bash
colima start                      # or any Docker runtime
supabase start -x vector,logflare,edge-runtime,imgproxy
supabase status -o env            # copy URL + keys into .env.local (see .env.example)
npm install
npm run dev                       # http://localhost:3100
```

Local Supabase runs on ports 544xx (Studio 54423, Mailpit 54424) so it can live next to other local
projects. Email confirmation is off locally; turn it on in production.

### Database

Production is the shared Supabase project **loatech-apps** (with KeepMyRide and FeedPilot). Cartograph
owns only the `cartograph` and `cartograph_private` schemas. Locally, `supabase db reset` applies the
migrations. For production **never run `supabase db push`** (the CLI keeps one history per database and
would collide with the other apps): use `npm run db:migrate` (`scripts/db-migrate.sh`, history in
`cartograph_private.schema_migrations`, `DATABASE_URL` in the git-ignored `.env.db`). Auth users are
shared between apps: follow `lib/shared-auth.ts` and never call `auth.admin.deleteUser` directly.

## CLI and local MCP

```bash
cd cli && npm install && npm run build && npx playwright install chromium
node cli/dist/cartograph.mjs login --token cgt_… --url http://localhost:3100
node cli/dist/cartograph.mjs inspect --root ../my-app
node cli/dist/cartograph.mjs sync --root ../my-app --recapture
node cli/dist/cartograph.mjs crawl https://example.com --project "Example"
```

Agents add it as an MCP server (`node cli/dist/cartograph.mjs mcp` with `CARTOGRAPH_URL` and
`CARTOGRAPH_TOKEN`). The in-app page **Connect an agent** has the config to copy.

## Layout

```
app/            routes: (auth), (app) projects/settings/docs, maps/[mapId], share/[token], api/v1, api/mcp
components/     ui primitives, canvas (editor, nodes, edges, panels, viewer, export)
lib/            supabase clients, domain (maps, tokens, authorize, projects), layout, format
shared/         errors.ts (catalog), spec.ts (cartograph.json), types.ts
supabase/       config.toml, migrations (apply to production with scripts/db-migrate.sh)
cli/            src/{index,mcp,inspect,capture,crawl,sync,api,config}.ts → dist/cartograph.mjs
docs/           REQUIREMENTS.md, QA.md
```
