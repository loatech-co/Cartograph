# Cartograph — Requirements

Cartograph turns a product into a visual map: every screen as a real screenshot on an infinite canvas,
connected by arrows that say what the user does to get from one screen to the next. Maps are built from
the code (an agent reads the repo and describes screens, states and flows) or by crawling a running app
with Playwright. Interaction model follows the visual sitemap genre (canvas, cards, arrows, detail panel);
the look is Cartograph's own.

Status: v0.1 (MVP). Owner: loatech-co. Last update: 2026-11-26.

---

## 1. Principles

1. **Precision over guessing.** When the repo is available, the map comes from the code (routes, guards,
   states), not from what a crawler happens to reach. The crawler is a fallback and a cross-check.
2. **Free to run.** Captures run on the user's machine (local CLI/MCP with Playwright). The cloud only
   stores maps and images (Supabase) and serves the app (Vercel). No paid third-party APIs.
3. **No extra GitHub permissions.** Cartograph never asks for GitHub OAuth or repo scopes. Repo access is
   whatever the agent already has on the machine. If it can't read the repo, the tool says so with a typed
   error and stops.
4. **Every failure is named.** Every MCP/CLI/API error has a stable code, a human message, a hint with the
   next step and a `retryable` flag (section 9).
5. **Multi-project.** One account owns many projects (Pouncer today, others later), each with its own maps,
   members and tokens.

## 2. Users and roles

| Role | Scope | Can |
|---|---|---|
| Owner | project | Everything, including delete project, transfer ownership, manage members |
| Editor | project | Create/edit maps, screens, connections, comments, run syncs |
| Viewer | project | Read maps, add comments |
| Public viewer | share link | Read one map, no comments, no captures beyond what the map shows |

A user's role is per project. There is no global admin in the MVP.

## 3. Glossary

- **Project**: a product (e.g. "AutoPouncer"). Has a base URL, members, maps, API tokens usage.
- **Map**: one canvas inside a project ("Sitemap", "Onboarding flow"). Has screens, connections, versions.
- **Screen**: a node. One route in one state (`/home` signed in with no Hunts ≠ `/home` with Hunts).
  Stable identity is `key` (unique per map), chosen by the source (route + state slug).
- **Connection**: a directed arrow between two screens with an action label ("Tap Save") and a kind
  (`navigate`, `back`, `modal`, `redirect`).
- **Capture**: screenshots of a screen: `viewport` (what the user sees first) and `full` (full page).
- **Sync**: one run that upserts screens/connections/captures into a map from the repo, a crawl or a file.
- **Spec file**: `cartograph.json` in the user's repo, written by the agent, describing screens, states,
  setup steps and connections. The local tool captures from it.

## 4. Features and edge cases

Each feature lists behavior, then edge cases (EC) with the expected outcome.

### F1. Authentication (Supabase Auth)

Email + password and email magic link. No social login (no GitHub OAuth, principle 3).

- Sign up → confirmation email → first sign-in creates `profiles` row (trigger) and lands on Projects.
- Sign in, sign out, forgot password (email link → set new password).
- Session refreshed by middleware on every request; protected routes redirect to `/login?next=…`.

EC:
- **EC1.1** Email already registered on sign-up → generic "Check your email" (no account enumeration).
- **EC1.2** Wrong password → "Email or password is wrong" (never which one).
- **EC1.3** Unconfirmed email signs in → message with "Resend confirmation" action, rate-limited.
- **EC1.4** Magic link expired or reused → `/auth/error` explains and offers a new link.
- **EC1.5** `next` param pointing off-site → ignored, go to `/projects` (open-redirect guard).
- **EC1.6** Session expires mid-edit → pending canvas saves are kept in memory, a banner asks to sign in
  again; after sign-in the queue flushes.
- **EC1.7** Account deleted in another tab → next request 401 → redirect to login.
- **EC1.8** Too many attempts → Supabase rate limit surfaced as "Too many tries. Wait a minute."
- **EC1.9** Password policy: min 8 chars; shown inline before submit.

### F2. Account and user management

- Profile: display name, avatar initials (no upload in MVP), email (read-only).
- Change password, sign out everywhere.
- API tokens (for MCP/CLI): create (shown once), name, last used, revoke.
- Delete account.

EC:
- **EC2.1** Delete account while owning projects with other members → blocked until ownership is
  transferred or projects are deleted; the dialog lists them.
- **EC2.2** Delete account as sole member → projects, maps, captures (storage) deleted in cascade.
- **EC2.3** Token shown once; closing the dialog without copying → can only revoke and create another.
- **EC2.4** Revoked token used → `TOKEN_REVOKED`; expired → `TOKEN_EXPIRED`; unknown → `TOKEN_INVALID`.
- **EC2.5** Token names duplicate → allowed (id differs); max 20 active tokens per user (`LIMIT_REACHED`).
- **EC2.6** Tokens are stored hashed (SHA-256); only the prefix `cgt_xxxx` is displayed later.

### F3. Projects

- List (cards with map count, member count, last update), create, rename, edit base URL/description,
  archive/unarchive, delete (type name to confirm).
- Members: invite by email with role, change role, remove, leave project, transfer ownership.

EC:
- **EC3.1** Duplicate project name for the same owner → allowed; slug gets a suffix (`pouncer-2`).
- **EC3.2** Invalid base URL (no scheme, `javascript:`) → validation error; `localhost` allowed (local dev).
- **EC3.3** Invite an email that already is a member → "Already a member" (no duplicate).
- **EC3.4** Invite an email with no account → invite stays pending; when that email signs up and
  confirms, the invite is accepted automatically. Invites expire after 14 days.
- **EC3.5** Last owner tries to leave or demote themselves → blocked: transfer ownership first.
- **EC3.6** Removed member has the project open → next action returns `FORBIDDEN`, UI goes to Projects.
- **EC3.7** Delete project → cascades maps, screens, connections, versions, comments, share links and
  storage objects under `{project_id}/`.
- **EC3.8** Archived project → read-only in UI and MCP (`PROJECT_ARCHIVED` on writes).
- **EC3.9** Empty state (no projects) → one primary action "New project" + how the MCP flow works.

### F4. Maps

- A project has many maps. Create (blank, from spec file, from crawl), rename, duplicate, delete.
- Map list shows a mini-preview (first captures), screen count, last sync, source badge.

EC:
- **EC4.1** Map name empty → defaults to "Untitled map".
- **EC4.2** Duplicate a map → copies screens, connections and positions; captures are shared by path
  until replaced (copy-on-write); comments and versions are not copied.
- **EC4.3** Two editors open the same map → realtime: positions and new nodes from others appear
  (Supabase Realtime); last write wins per field; an edit to a deleted screen shows "This screen was
  removed by someone else".
- **EC4.4** Very large map (500+ screens) → canvas virtualizes off-screen nodes (React Flow
  `onlyRenderVisibleElements`), thumbnails lazy-load, list view stays usable.

### F5. Canvas (core)

Infinite canvas with pan/zoom, minimap, controls. Screens are cards with the viewport capture, title,
route and section color. Connections are arrows with labels.

- Drag a screen → connections stay attached and re-route live; position saved (debounced 600 ms).
- Multi-select (shift-click, box select), move together, align, delete.
- Connect: drag from a screen's handle to another screen → new connection, label editable inline.
- Edit connection label/kind, delete connection.
- Auto-layout: tree (top-down) or flow (left-right), computed with dagre; undoable.
- Fit view, zoom to 100%, zoom to selection, search screens (⌘K) and jump to them.
- Sections: color tag per screen (`section`), legend chip filter (show/hide sections).
- Undo/redo for moves, connects, deletes, layout (⌘Z / ⇧⌘Z), session-scoped.
- Click a screen → detail panel (F6). Double click → full-screen capture viewer.
- Keyboard: arrows nudge selection, Delete removes (with undo), Esc closes panels.

EC:
- **EC5.1** Screen without capture → placeholder card with route and status (`pending`, `failed` with
  error code, `manual`).
- **EC5.2** Capture image fails to load (signed URL expired) → card refetches a fresh URL once, then
  shows the placeholder with "Reload".
- **EC5.3** Self-connection (A → A) → allowed only with kind `redirect`/`back` and drawn as a loop;
  otherwise rejected.
- **EC5.4** Duplicate connection (same source, target, label) → ignored with a toast.
- **EC5.5** Delete a screen with connections → connections deleted too; undo restores both.
- **EC5.6** Overlapping screens after a sync → new screens without a position are placed by auto-layout
  around the existing ones, never on top of moved ones (user positions win).
- **EC5.7** Viewer role → canvas is read-only (no drag, no connect), panning and zoom still work.
- **EC5.8** Save fails (offline) → "Offline. Changes will save when you're back." and retry with backoff.
- **EC5.9** Touch/trackpad: pinch to zoom, two-finger pan; on phones the canvas is view-only and the
  list view is the main surface.

### F6. Screen detail

Side panel with: viewport capture, toggle to full-page capture, title, route/URL (open in new tab), state
label, section, "What the user does here" (markdown), notes, incoming and outgoing connections (click to
jump), capture metadata (size, device, captured at, source), comments.

- Full viewer: zoomable full-page image, scrollable, keyboard ← → to previous/next screen in the flow.

EC:
- **EC6.1** Full capture missing but viewport exists → toggle disabled with "Full page not captured".
- **EC6.2** Extremely tall full capture (> 16 000 px) → stored as is, viewer streams it with lazy
  decode; thumbnails generated from the top crop.
- **EC6.3** Route with params (`/car/:id`) → shows pattern and the sample URL that was captured.
- **EC6.4** Edits to text while another editor edits the same field → last write wins with a "Updated
  by X just now" note.

### F7. Comments

Threaded comments on a screen; resolve/unresolve; count badge on the card.

EC:
- **EC7.1** Comment author removed from project → comment stays, author shown as "Former member".
- **EC7.2** Empty or > 4 000 chars → validation.

### F8. Versions

- Every sync creates a version snapshot automatically; editors can save a named version manually.
- Version list (who, when, source, counts), preview a version read-only, restore (creates a new version
  first, so restore is undoable), compare two versions: added / removed / changed screens and connections.

EC:
- **EC8.1** Restore a version whose captures were replaced → snapshot stores capture paths; captures are
  never overwritten in place (new path per capture), so old versions keep their images. Storage cleanup
  only removes objects not referenced by any version older than 90 days.
- **EC8.2** More than 100 versions → oldest automatic versions pruned; named versions never pruned.

### F9. Sharing and export

- Share link (read-only, public, revocable, optional expiry) per map.
- Export: PNG of the canvas, JSON (full map), CSV (screens), sitemap XML (screens with absolute URLs).

EC:
- **EC9.1** Revoked or expired link → "This link no longer works".
- **EC9.2** Share link never exposes comments, notes marked private, member emails or tokens.
- **EC9.3** Sitemap XML skips screens without an absolute URL and screens that are states of the same URL.
- **EC9.4** PNG export of a huge canvas → capped at 8 000 px on the long side, with a notice.

### F10. Map from the repo (agent + MCP) — primary path

1. The agent (Claude Code or any MCP client) uses the **local Cartograph MCP** (`cartograph mcp`, stdio)
   inside the user's repo. It already has file access; Cartograph asks for nothing else.
2. `inspect_repo` detects the framework and route sources (Next.js `app/` and `pages/`, React Router,
   hash routers with a `ROUTES` table, Expo Router) and returns candidates with file:line.
3. The agent reads the code (guards, states, flows) and writes `cartograph.json` with `write_spec`, which
   validates it against the schema (section 7) and reports exact JSON paths of errors.
4. `capture` runs Playwright against `baseUrl` for each screen: applies `setup` steps (localStorage,
   cookies, clicks, waits), takes viewport + full-page screenshots, records title, final URL, console
   errors and redirects.
5. `sync` uploads captures to Storage via signed upload URLs and upserts screens/connections into the map
   through the Cartograph API, creating a version.

EC:
- **EC10.1** Agent has no read access to the path → `REPO_NOT_ACCESSIBLE` (hint: open the repo folder in
  the agent or pass `root`).
- **EC10.2** Path exists but is not a project (no `package.json`/routes) → `ROUTES_NOT_FOUND` with what was
  searched.
- **EC10.3** Unsupported framework → `FRAMEWORK_UNSUPPORTED`, still allows a hand-written spec.
- **EC10.4** Spec invalid → `SPEC_INVALID` with a list of `{path, problem}`.
- **EC10.5** Duplicate screen keys in spec → `SPEC_INVALID` naming both entries.
- **EC10.6** Connection to an unknown key → `SPEC_INVALID`.
- **EC10.7** `baseUrl` down → `BASE_URL_UNREACHABLE` (hint: start the dev server, e.g. `npm run dev`).
- **EC10.8** Playwright browsers not installed → `PLAYWRIGHT_MISSING` (hint: `npx playwright install
  chromium`).
- **EC10.9** A screen redirects to another route (guard) → capture marked `redirected` with the final URL,
  status `warning`; the sync does not fail.
- **EC10.10** A screen times out → that screen `failed` with `CAPTURE_TIMEOUT`, others continue; summary
  lists failures. A run with every screen failed returns `CAPTURE_FAILED`.
- **EC10.11** Setup step selector not found → `SETUP_STEP_FAILED` with the step index and selector.
- **EC10.12** Remote map was deleted between capture and sync → `MAP_NOT_FOUND`; captures kept locally in
  `.cartograph/runs/<id>` so a retry needs no recapture.
- **EC10.13** Screens removed from the spec → not deleted by default; marked `stale` on the canvas.
  `sync --prune` deletes them.
- **EC10.14** Two syncs at once for the same map → second gets `SYNC_IN_PROGRESS` (lock with 10 min TTL).
- **EC10.15** No token configured → `AUTH_REQUIRED` (hint: create a token in Settings → API tokens and set
  `CARTOGRAPH_TOKEN`).
- **EC10.16** Upload fails mid-run → retried 3× with backoff, then `UPLOAD_FAILED` for those screens.
- **EC10.17** Pages needing sign-in → spec `setup` (localStorage/cookies/steps) or `auth.storageState` file;
  secrets are read from env vars referenced as `${VAR}`, never stored in the spec or the cloud.

### F11. Map from a crawl — fallback path

`crawl` (CLI or MCP) opens `startUrl` in Playwright, follows same-origin links breadth-first up to
`maxDepth` (default 3) and `maxPages` (default 100), captures each page, and builds a tree by URL path with
connections from the page where each link was found.

EC:
- **EC11.1** SPA without `<a href>` (click handlers) → few pages found; result warns `LOW_COVERAGE` and
  suggests the repo path.
- **EC11.2** Hash routes (`#/home`) → treated as distinct pages.
- **EC11.3** Infinite URL spaces (calendars, `?page=`) → query strings normalized away unless
  `keepQuery: true`; `maxPages` caps the rest.
- **EC11.4** `robots.txt` disallows → respected by default; `ignoreRobots: true` only for your own sites.
- **EC11.5** Off-origin links, `mailto:`, `tel:`, files (pdf, zip) → recorded as external, not crawled.
- **EC11.6** Login wall → `AUTH_REQUIRED_SITE` when every page redirects to the same login URL.

### F12. Remote MCP (`/api/mcp`)

Streamable HTTP MCP on the deployed app, authenticated with a Bearer API token. For agents that are not
on the user's machine or for reading/editing maps without the local tool. Tools: `list_projects`,
`create_project`, `list_maps`, `create_map`, `get_map`, `upsert_screens`, `upsert_connections`,
`delete_screens`, `auto_layout`, `request_capture_upload`, `add_comment`, `create_version`,
`get_share_link`. It cannot capture (no browser on the server); `capture` lives only in the local MCP.

EC:
- **EC12.1** Missing/invalid token → `AUTH_REQUIRED` / `TOKEN_INVALID` as MCP tool errors (isError) with
  code and hint, never a stack trace.
- **EC12.2** Payload too large (> 4 MB) → `PAYLOAD_TOO_LARGE`; images must go through upload URLs.
- **EC12.3** Rate limit: 120 calls/min per token → `RATE_LIMITED` with `retryAfter`.
- **EC12.4** Viewer token tries to write → `FORBIDDEN`.

## 5. Non-functional

- **Security**: RLS on every table; membership checked in SQL helpers; Storage bucket private, read via
  short-lived signed URLs (1 h); API tokens hashed; service-role key only on the server, never in client
  bundles; CSP and `X-Frame-Options` headers; share links use 32-byte random tokens.
- **Performance**: canvas interactive within 1 s for 200 screens; thumbnails ≤ 120 KB (WebP 640 px wide);
  full captures PNG.
- **Accessibility**: keyboard-operable canvas (focusable nodes, arrows), visible focus, 4.5:1 text
  contrast in light and dark, reduced motion respected.
- **Cost**: Vercel Hobby/Pro + existing Supabase Pro. No paid APIs. Captures run locally.
- **Privacy**: captures may contain personal data from the app being mapped; projects are private by
  default; nothing leaves the user's machine except what `sync` uploads.
- **Language**: US English UI.

## 6. Architecture

```
┌──────────── user machine ────────────┐        ┌──────── Vercel ────────┐     ┌──── Supabase ────┐
│ Agent (Claude Code)                   │        │ Next.js app (UI)        │     │ Auth             │
│  └─ cartograph mcp (stdio)            │ HTTPS  │ /api/v1/* (REST, token) │────►│ Postgres + RLS   │
│      inspect_repo · write_spec        │───────►│ /api/mcp (remote MCP)   │     │ Storage captures │
│      capture (Playwright) · sync      │        └─────────────────────────┘     │ Realtime         │
│      crawl                            │──── signed upload URLs ───────────────►│                  │
└───────────────────────────────────────┘                                        └──────────────────┘
```

- `app/` Next.js App Router UI + route handlers. `lib/` domain, Supabase clients, errors, validation.
- `cli/` the `cartograph` CLI + local stdio MCP (Node, Playwright as optional peer dependency).
- `shared/` schemas (zod) and the error catalog used by the app and the CLI.
- `supabase/` migrations, seed, config.

## 7. Spec file (`cartograph.json`)

```json
{
  "$schema": "https://cartograph.app/schema/v1.json",
  "version": 1,
  "project": "AutoPouncer",
  "map": "Prototype",
  "baseUrl": "http://localhost:5173",
  "viewport": { "width": 393, "height": 852, "deviceScaleFactor": 2 },
  "colorScheme": "dark",
  "defaults": { "waitFor": "networkidle", "timeoutMs": 15000 },
  "screens": [
    {
      "key": "home.signed-in",
      "title": "Home",
      "route": "/home",
      "url": "/#/home",
      "state": "Signed in, one Hunt",
      "section": "Tabs",
      "does": "Scans new matches and opens a car.",
      "source": "src/screens/home.tsx:1",
      "setup": [
        { "localStorage": { "autopouncer.session": "{\"phone\":\"+15550100\"}" } },
        { "click": "text=Skip" },
        { "waitFor": ".route" }
      ]
    }
  ],
  "connections": [
    { "from": "home.signed-in", "to": "car.detail", "label": "Tap a car", "kind": "navigate" }
  ]
}
```

## 8. Data model (Postgres)

`profiles`, `projects`, `project_members`, `project_invites`, `maps`, `screens`, `connections`,
`comments`, `map_versions`, `share_links`, `api_tokens`, `sync_runs`. Storage bucket `captures`
(private), object path `{project_id}/{map_id}/{screen_id}/{capture_id}-{viewport|full|thumb}.{webp|png}`.

## 9. Error catalog

Every error: `{ code, message, hint, retryable, details? }`. HTTP status in parentheses.

| Code | When | Retryable |
|---|---|---|
| `AUTH_REQUIRED` (401) | No session/token | no |
| `TOKEN_INVALID` (401) | Unknown token | no |
| `TOKEN_REVOKED` (401) | Revoked token | no |
| `TOKEN_EXPIRED` (401) | Expired token | no |
| `FORBIDDEN` (403) | Role too low or not a member | no |
| `PROJECT_NOT_FOUND` (404) | | no |
| `PROJECT_ARCHIVED` (409) | Write on archived project | no |
| `MAP_NOT_FOUND` (404) | | no |
| `SCREEN_NOT_FOUND` (404) | | no |
| `VALIDATION_FAILED` (400) | Input failed schema | no |
| `SPEC_INVALID` (400) | Spec file failed schema/refs | no |
| `PAYLOAD_TOO_LARGE` (413) | | no |
| `LIMIT_REACHED` (409) | Tokens, members, etc. | no |
| `CONFLICT` (409) | Duplicate member, slug race | no |
| `SYNC_IN_PROGRESS` (409) | Map locked | yes |
| `RATE_LIMITED` (429) | | yes |
| `REPO_NOT_ACCESSIBLE` | Local: path unreadable | no |
| `ROUTES_NOT_FOUND` | Local: no route sources | no |
| `FRAMEWORK_UNSUPPORTED` | Local | no |
| `BASE_URL_UNREACHABLE` | Local: dev server down | yes |
| `PLAYWRIGHT_MISSING` | Local | no |
| `CAPTURE_TIMEOUT` | Local: one screen | yes |
| `CAPTURE_FAILED` | Local: all screens failed | yes |
| `SETUP_STEP_FAILED` | Local | no |
| `AUTH_REQUIRED_SITE` | Crawl hit a login wall | no |
| `LOW_COVERAGE` (warning) | Crawl found few pages | — |
| `UPLOAD_FAILED` | Storage upload failed | yes |
| `NETWORK_ERROR` | Local → API unreachable | yes |
| `INTERNAL` (500) | Unexpected; logged with an id | yes |

## 10. Out of scope for v0.1

Billing, SSO, GitHub OAuth, server-side crawling, video recordings of flows, Figma export, AI
auto-description in the cloud (the local agent writes descriptions instead).

## 11. Acceptance

- Sign up, create project "AutoPouncer", create token, run the local MCP against the prototype repo,
  get a map with real captures and labeled arrows; drag screens and arrows stay connected; click a screen
  and see viewport and full-page captures with what the user does there.
- Every edge case above has either a test or a manual check listed in `docs/QA.md`.

---

## 12. V2 — Full visual sitemap feature set

Goal: cover everything a mature visual sitemap tool offers, without breaking the principles in section 1.
Reference: the public feature pages of an established visual sitemap product (read 2026-11-26). Capabilities
are described in Cartograph's terms; nothing is copied. The principles still apply: free to run, captures
and any AI work run on the user's machine, no GitHub OAuth or extra third-party permissions, typed errors
(section 9 format `{code, message, hint, retryable}`), multi-project, US English UI.

### 12.1 Coverage

Status: **Covered** (already in v0.1), **Partial** (v0.1 has part of it, V2 completes it), **New** (V2 adds
it), **Adapted** (V2 adds it with a free/local alternative because the reference approach conflicts with
the principles), **Not adopted**.

| # | Reference capability | Cartograph | Status |
|---|---|---|---|
| 1 | Crawl a site from one URL into a visual sitemap | F11 | Covered (local, not cloud) |
| 2 | Crawling runs in the vendor's cloud, no local setup | F11 + V2-F2 | Adapted: crawls stay local (principle 2) |
| 3 | HD full-page screenshot per page | F10, F11 (`viewport` + `full`) | Covered |
| 4 | Large sites (1,000+ pages) | F11 (`maxPages` 100), EC4.4 + V2-F2 | Partial |
| 5 | Desktop and mobile screenshots of the same page | Spec `viewport` (one per map) + V2-F1 | Partial |
| 6 | Crawl sites behind a login | EC10.17 (spec path only) + V2-F3 | Partial |
| 7 | Tree layout of pages by hierarchy | F5 auto-layout, F11 tree by path | Covered |
| 8 | Drag-and-drop restructuring of the sitemap | F5 (positions only) + V2-F4 | Partial |
| 9 | Add new sections / planned pages to a crawled map | V2-F4 | New |
| 10 | Group pages with tags, batch apply, search and filter by tag | F5 `section` (one per screen) + V2-F5 | Partial |
| 11 | Comments and replies | F7 | Covered |
| 12 | Annotations pinned on a screenshot (desktop and mobile) | V2-F6 | New |
| 13 | Review status per screenshot | V2-F6 | New |
| 14 | Flag, resolve and share visual issues | F7 resolve + V2-F7 | Partial |
| 15 | Scheduled recrawls of a site | V2-F8 | Adapted: local scheduler or the user's own CI |
| 16 | Side-by-side comparison of two crawls | F8 compare (structure only) + V2-F9 | Partial |
| 17 | Automated visual change detection | V2-F9 | Adapted: local pixel diff, optional agent summary |
| 18 | Alerts when a tracked site changes | V2-F10 | New |
| 19 | Archived change history over time | F8 | Covered |
| 20 | Tracking competitor sites | F11 + V2-F8 | Partial (robots respected) |
| 21 | Real-time multi-user editing | EC4.3 | Covered |
| 22 | Autosave | F5 (debounced save) | Covered |
| 23 | Several boards per project for alternative plans | F4 (many maps, duplicate) | Covered |
| 24 | Freeform flow canvas: shapes, lines, text, sticky notes, images, icons | V2-F11 | New |
| 25 | Styling of elements (color, font, size) | F5 section colors + V2-F11 | Partial |
| 26 | Templates for flows, journeys and sitemaps | V2-F12 | New |
| 27 | Low-fidelity wireframe blocks for planned pages | V2-F12 | New |
| 28 | Content brief, SEO fields and assets per page | F6 notes + V2-F13 | Partial |
| 29 | Content planning shared through a cloud drive | V2-F13 | Adapted: links and CSV/Markdown round trip, no drive OAuth |
| 30 | Web analytics data on pages (announced) | V2-F14 | Adapted: CSV import, no analytics OAuth |
| 31 | More data visualization on the map (announced) | V2-F14 | New |
| 32 | AI audit of structure (15+ heuristics) and proposed new structure | V2-F15 | Adapted: run by the local agent, not in the cloud |
| 33 | Audit report as PDF and Markdown | V2-F15, V2-F17 | New |
| 34 | Redirected URLs report (CSV) | EC10.9 (recorded) + V2-F16 | Partial |
| 35 | Export XML, CSV, JSON | F9 | Covered |
| 36 | Export PDF | V2-F17 | New |
| 37 | Export to design tools (Figma, Sketch) | V2-F17 | Adapted: SVG/PNG frames, no design-tool API |
| 38 | Public share link | F9 | Covered |
| 39 | High-resolution PNG export | F9 (capped 8,000 px) + V2-F17 | Partial |
| 40 | Embed a map in a website, wiki or docs | V2-F17 | New |
| 41 | Use the canvas without an account | V2-F18 | Adapted: local offline HTML map |
| 42 | Two-factor authentication | V2-F19 | New |

Totals: 42 capabilities. Covered 10, partial 12, new 12, adapted 8 (new, built a free/local way).
Pricing tiers, page quotas and vendor compliance claims are not features and are not tracked.

### 12.2 V2 features and edge cases

Same format as section 4: behavior, architecture fit, edge cases (EC) with the expected outcome. New error
codes are listed in 12.3.

### V2-F1. Multi-device captures

Each screen can hold captures for several devices (default set: `desktop` 1440×900, `tablet` 834×1194,
`mobile` 393×852). The card shows the map's active device; a device switch in the toolbar changes every
card at once; the detail panel shows all devices side by side.

- Local: spec gets `devices: [{ id, width, height, deviceScaleFactor, isMobile, userAgent? }]` (the v1
  `viewport` stays valid and means one device `default`). `capture` and `crawl` take `--devices`.
- Data: `captures.device` (text, default `default`); storage path adds the device:
  `{…}/{capture_id}-{device}-{viewport|full|thumb}.{ext}`. `maps.active_device`.
- MCP: `capture` and `crawl` accept `devices`; remote `request_capture_upload` takes `device`.

EC:
- **EC-V2-1.1** A screen redirects only on mobile (responsive guard) → that device is `warning` with the
  final URL; other devices are unaffected.
- **EC-V2-1.2** Device missing for some screens → card falls back to the first available device with a
  small device badge; never an empty card when any capture exists.
- **EC-V2-1.3** Duplicate device ids in the spec → `SPEC_INVALID` naming both.
- **EC-V2-1.4** More than 5 devices → `LIMIT_REACHED` (storage and run time grow per device).

### V2-F2. Large and resumable crawls

Crawls of 1,000–5,000 pages on the user's machine, resumable and polite.

- Local: crawl state (queue, visited, failures) checkpointed to `.cartograph/runs/<id>/state.json` every
  25 pages; `crawl --resume <id>` continues. Concurrency (default 3 pages), per-host delay (default
  500 ms), `include`/`exclude` URL globs, seed from the site's `sitemap.xml` when present.
- Sync streams in batches of 100 screens so the canvas fills while the crawl runs; one version at the end.
- Canvas: maps over 1,000 screens open collapsed by top-level path; groups expand on click.
- Server-side crawling stays out of scope (principle 2): it needs paid compute and a browser on Vercel.

EC:
- **EC-V2-2.1** Machine sleeps or the process is killed → `crawl --resume` restarts from the last
  checkpoint; at most 25 pages are recaptured.
- **EC-V2-2.2** `--resume` with an id whose state is missing or from another start URL →
  `CRAWL_STATE_INVALID` (hint: start a new crawl).
- **EC-V2-2.3** Site answers 429/503 → back off per host (doubling up to 60 s); after 5 tries the page is
  `failed` with `SITE_RATE_LIMITED`; the crawl continues.
- **EC-V2-2.4** `maxPages` hard cap 5,000 → higher values rejected with `VALIDATION_FAILED`.
- **EC-V2-2.5** Local disk below 1 GB free → crawl pauses with `DISK_FULL` and keeps the state for resume.
- **EC-V2-2.6** `sitemap.xml` lists URLs off-origin → recorded as external, not crawled (same as EC11.5).

### V2-F3. Signed-in crawling

Crawl and capture pages behind a login, with secrets kept on the user's machine.

- Local: three ways, in order of preference: (1) `auth.storageState` from `cartograph login <url>`, which
  opens a headed browser, lets the user sign in by hand (MFA included) and saves cookies/storage to
  `.cartograph/auth/<host>.json` (git-ignored, file mode 600); (2) a login recipe in the spec
  (`auth.steps`: fill, click, waitFor) using `${VAR}` secrets from env; (3) HTTP basic auth via
  `${VAR}` env references.
- Credentials and session files never go to the cloud; `sync` uploads captures only. Captures made while
  signed in are tagged `signed_in` so viewers know they may show personal data.
- Crawl detects the session ending (redirect to the login URL) and re-runs the recipe once.

EC:
- **EC-V2-3.1** Saved session expired → `AUTH_SESSION_EXPIRED` (hint: run `cartograph login <url>`
  again); no pages captured as the login page.
- **EC-V2-3.2** Recipe step fails → `SETUP_STEP_FAILED` with step index and selector (same as EC10.11).
- **EC-V2-3.3** Env var referenced but unset → `SECRET_MISSING` naming the variable; nothing is captured.
- **EC-V2-3.4** Site needs MFA on each login and only a recipe is given → `AUTH_INTERACTIVE_REQUIRED`
  (hint: use `cartograph login` for a saved session).
- **EC-V2-3.5** Crawler would follow "Sign out" or destructive links (`/logout`, `/delete`, forms with
  POST) → never clicked or submitted; default exclude list plus `exclude` globs.
- **EC-V2-3.6** A secret value appears in a captured URL → the query value is redacted before sync.

### V2-F4. Sitemap tree editing and planned pages

Treat the map as an editable hierarchy, not only free positions.

- Each screen gets an optional parent (`screens.parent_id`) and order (`screens.sort_index`). Tree layout
  uses it; crawls fill it from the URL path; specs may set `parent`.
- Drag a card onto another → reparent (children move with it); drag between siblings → reorder; both
  undoable. "Add page" creates a **planned** screen (`screens.status = 'planned'`, no capture) with title,
  intended route and section; planned cards use a dashed outline and can hold a wireframe (V2-F12).
- When a later capture matches a planned screen's route, the user is offered "Attach capture"; the planned
  screen becomes a normal one.
- MCP: remote `move_screens({ ids, parentId, index })`, `upsert_screens` accepts `parent` and `status`.

EC:
- **EC-V2-4.1** Reparent that creates a cycle (A under its own descendant) → rejected with
  `HIERARCHY_CYCLE`, drag snaps back.
- **EC-V2-4.2** Delete a parent → dialog: "Delete children too" or "Move children up one level"; undo
  restores either.
- **EC-V2-4.3** Re-sync after a manual reparent → user hierarchy wins over the URL path (same rule as
  EC5.6 for positions); the sync summary lists the screens it did not move.
- **EC-V2-4.4** Planned screen route equals an existing screen's route → allowed, with a warning badge
  "Already exists".
- **EC-V2-4.5** Depth over 12 levels → allowed; tree layout collapses levels beyond 8 by default.

### V2-F5. Tags

Many tags per screen, in addition to the one `section` color.

- Project-level tag list (name, color); add tags to one or many selected screens at once; remove in bulk;
  filter the canvas and list view by tags (any / all); ⌘K search matches tags.
- Data: `tags (id, project_id, name, color)`, `screen_tags (screen_id, tag_id)`. Spec: `tags: [...]` per
  screen, created on sync if missing.
- MCP: remote `list_tags`, `tag_screens({ screenIds, add, remove })`.

EC:
- **EC-V2-5.1** Tag name duplicate in a project (case-insensitive) → `CONFLICT`; spec sync reuses the
  existing tag.
- **EC-V2-5.2** Delete a tag in use → confirm with the count; removed from all screens; undo within the
  session.
- **EC-V2-5.3** Max 200 tags per project, 20 per screen → `LIMIT_REACHED`.
- **EC-V2-5.4** Filter hides every screen → empty state with "Clear filters".
- **EC-V2-5.5** Share links show tags but never tags marked private.

### V2-F6. Pinned annotations and review status

Feedback placed on an exact spot of a capture, and a review state per screen.

- In the capture viewer, click (point) or drag (box) to add an annotation; it opens a comment thread
  (F7) anchored to normalized coordinates `x, y, w, h` (0–1) on a given capture and device.
- Review status per screen: `none`, `in_review`, `changes_requested`, `approved`; shown as a card badge,
  filterable; who set it and when is recorded.
- Data: `comments.capture_id`, `comments.anchor jsonb`, `screens.review_status`,
  `screens.review_updated_by/at`. Viewers can annotate (they can already comment); only editors change
  review status.
- MCP: remote `add_comment` accepts `anchor`; `set_review_status`.

EC:
- **EC-V2-6.1** Capture replaced after annotating → annotations stay on the old capture; the viewer shows
  "N notes on an earlier capture" with a toggle to view them on the old image.
- **EC-V2-6.2** Anchor outside 0–1 → `VALIDATION_FAILED`.
- **EC-V2-6.3** Annotation on a full-page capture far below the fold → viewer scrolls to it when opened
  from the comment list.
- **EC-V2-6.4** Status changed by two editors at once → last write wins with "Updated by X just now".
- **EC-V2-6.5** Share links never show annotations (same rule as comments, EC9.2).

### V2-F7. Issues

A lightweight issue list for visual problems found on screens.

- Create an issue from an annotation, a visual diff (V2-F9) or a screen: title, severity (`low`,
  `medium`, `high`), assignee (project member), status (`open`, `resolved`), linked screen and capture
  region. Issue list per map with filters; card badge with open count.
- Share one issue as a read-only link (capture crop + description), revocable, like F9.
- Data: `issues`, `issue_events` (status changes, assignment). MCP: remote `list_issues`,
  `create_issue`, `update_issue` so an agent can pick up issues and fix them in the repo.

EC:
- **EC-V2-7.1** Assignee removed from the project → issue unassigned, event logged.
- **EC-V2-7.2** Linked screen deleted → issue kept, shown as "Screen removed" with its last capture.
- **EC-V2-7.3** Resolving an issue whose diff is still present on the next capture → reopened
  automatically with an event "Still visible in capture of <date>".
- **EC-V2-7.4** Issue share link opened after revoke → "This link no longer works" (EC9.1).

### V2-F8. Scheduled recaptures

Recapture a map on a schedule to keep it current and to track sites over time (own or competitor).

- Principle 2 rules out a cloud scheduler running browsers. Two free options: (1) `cartograph schedule
  add --map <id> --every daily|weekly` installs a local job (launchd on macOS, cron on Linux, Task
  Scheduler on Windows) that runs `capture`/`crawl` + `sync`; (2) a ready-made CI workflow file the user
  adds to their own CI (they own the minutes; Cartograph asks for no repo permissions), using a
  `CARTOGRAPH_TOKEN` secret.
- The app stores the schedule as metadata only (`schedules`: map, cadence, last run, last status) so the
  UI shows "Next run" and "Missed run". Runs report back through `sync_runs`.
- Third-party sites: robots rules respected (EC11.4); default cadence no faster than daily.

EC:
- **EC-V2-8.1** Machine off at the scheduled time → run happens at next wake; the UI marks the slot
  "Missed" if more than one cadence passed.
- **EC-V2-8.2** No run reported for 2× the cadence → map shows `SCHEDULE_STALE` warning with a hint to
  check the local job (`cartograph schedule status`).
- **EC-V2-8.3** Scheduled run while another sync holds the lock → waits up to 10 min, then
  `SYNC_IN_PROGRESS`, retried next slot.
- **EC-V2-8.4** Token revoked → run fails with `TOKEN_REVOKED`; the local job logs it and stops retrying
  until the token is replaced.
- **EC-V2-8.5** OS does not allow installing the job (permissions) → `SCHEDULER_UNAVAILABLE` with the
  manual cron line to add.

### V2-F9. Visual diff between versions

See what changed between two versions, page by page and pixel by pixel.

- F8 compare already lists added/removed/changed screens. V2 adds, per screen pair: a pixel diff computed
  locally during `sync` (against the previous capture of the same screen and device), stored as a diff
  overlay image and a changed-area ratio (`captures.diff_ratio`, `captures.diff_of`).
- Compare view: side by side, swipe slider, and overlay with changed regions highlighted; filter to
  "changed more than N%". Threshold per map (default 0.5%) and ignore regions (boxes for clocks, ads,
  carousels) stored on the screen.
- Optional text summary of a change is written by the local agent through the local MCP
  (`describe_diff`), never by a cloud AI (section 10 rule).

EC:
- **EC-V2-9.1** Captures differ in size (page got taller) → diff runs on the overlapping area; height
  change reported separately ("+640 px tall").
- **EC-V2-9.2** Animated or dynamic content → ignore regions and `waitFor`; repeated noise below the
  threshold is not flagged.
- **EC-V2-9.3** Previous capture deleted by storage cleanup (EC8.1) → no diff, shown as "No earlier
  capture to compare".
- **EC-V2-9.4** Diff fails (corrupt image) → capture still synced, `DIFF_FAILED` warning on that screen.
- **EC-V2-9.5** Comparing two different devices → not allowed; device picker locks to a shared device.

### V2-F10. Change alerts

Tell people when a tracked map changes.

- After a sync, if screens were added/removed or diffs exceed the threshold, the app creates
  notifications for project members who follow the map: in-app inbox (bell) and, optionally, a webhook
  URL per map (the user's own Slack/Discord/any endpoint) with a JSON summary. Email digest uses the
  existing Supabase email; no paid email provider.
- Rules per map: notify on added, removed, changed above N%, failed captures.
- Data: `map_follows`, `notifications`, `webhooks (map_id, url, secret, last_status)`; payload signed with
  HMAC.

EC:
- **EC-V2-10.1** Webhook returns non-2xx → retried 3× with backoff; then `WEBHOOK_FAILED` shown on the map
  settings; after 10 consecutive failures the webhook is paused.
- **EC-V2-10.2** Webhook URL not https or pointing to a private IP → `VALIDATION_FAILED` (SSRF guard).
- **EC-V2-10.3** A sync with hundreds of changes → one notification with counts, not one per screen.
- **EC-V2-10.4** Member leaves the project → follows and pending notifications removed.

### V2-F11. Whiteboard elements

Freeform planning on the same canvas: shapes (rectangle, ellipse, diamond), lines and arrows between any
elements, text, sticky notes, uploaded images and icons, with fill, stroke, font size and color.

- Elements are a new node type next to screens (`elements`: map_id, kind, position, size, style jsonb,
  text, image_path). Arrows may connect elements and screens; screen↔screen arrows keep using
  `connections`, anything involving an element uses `element_links`.
- Icon set: an open-license icon library bundled in the app (no paid assets). Images upload to Storage
  under `{project_id}/{map_id}/elements/`.
- Elements are excluded from sitemap XML and CSV exports; included in PNG/PDF/SVG.
- MCP: remote `upsert_elements`, `delete_elements` so an agent can draw journeys or notes.

EC:
- **EC-V2-11.1** Image over 10 MB or not png/jpg/webp/svg → `VALIDATION_FAILED`; SVGs sanitized
  (scripts stripped).
- **EC-V2-11.2** Sticky text over 2,000 chars → validation.
- **EC-V2-11.3** Delete an element with links → links deleted; undo restores both (like EC5.5).
- **EC-V2-11.4** More than 2,000 elements on a map → `LIMIT_REACHED`.
- **EC-V2-11.5** Viewer role → elements read-only (EC5.7).

### V2-F12. Templates and wireframe blocks

Start faster and sketch pages that do not exist yet.

- Map templates: blank sitemap, onboarding flow, sign-up funnel, checkout, settings area, user journey,
  mind map. A template creates elements and planned screens (V2-F4); stored as JSON in the repo
  (`shared/templates/`), not in the database.
- Users can save any map as a project template (`map_templates`).
- Wireframe blocks: low-fidelity, theme-colored blocks (header, hero, card grid, form, list, footer,
  nav bar, tab bar) stacked inside a planned screen card. Rendered as SVG, no images.

EC:
- **EC-V2-12.1** Template applied to a non-empty map → placed to the right of existing content, never on
  top.
- **EC-V2-12.2** Template JSON fails the schema (bad build) → hidden from the picker and logged as
  `INTERNAL`.
- **EC-V2-12.3** Capture attached to a planned screen with a wireframe → wireframe kept and viewable via a
  "Plan / Capture" toggle.

### V2-F13. Content and SEO plan per page

Plan what each page should say and how it should rank.

- Detail panel tab "Content": page goal, target keywords, meta title, meta description, H1, brief
  (markdown), owner, due date, status (`not_started`, `writing`, `review`, `done`), and links to assets.
- Captures already record title and final URL; V2 also records the live meta description, H1 and
  canonical during capture so the panel shows planned vs live, with a mismatch badge.
- Cloud drive integration is **adapted**: connecting a drive needs OAuth with third-party scopes, which
  goes against principle 3's spirit. Instead: asset fields accept any URL (drive docs included), and the
  whole plan exports/imports as CSV and Markdown so content teams can work in their own tools and bring
  changes back.
- Data: `page_plans (screen_id, fields jsonb, status, owner_id, due_on)`.

EC:
- **EC-V2-13.1** CSV import rows that match no screen (by key or URL) → reported per row, nothing else
  is blocked.
- **EC-V2-13.2** CSV edited while someone else changed the same field → import shows a conflict list;
  user picks per field.
- **EC-V2-13.3** Meta title over 60 chars / description over 160 → soft warning, not an error.
- **EC-V2-13.4** Asset link not http(s) → `VALIDATION_FAILED`.

### V2-F14. Analytics overlay

Show traffic or any per-page number on the map.

- Import a CSV (URL/path + metrics such as views, bounce, conversions) exported from any analytics tool.
  No analytics OAuth (adapted: avoids third-party permissions and quotas). Rows are matched to screens by
  normalized URL path.
- Overlay modes: heat color on cards by a chosen metric, card size by metric, and a ranked side list.
  Also overlays for internal data: review status, open issues, diff size, content status.
- Data: `metrics (screen_id, name, value, period_start, period_end, source)`.
- MCP: remote `import_metrics` so an agent can push numbers it computed.

EC:
- **EC-V2-14.1** URL in the CSV maps to several screens (states of one URL) → value goes to the screen
  with the shortest key; others show "shared URL".
- **EC-V2-14.2** CSV over 50,000 rows or 10 MB → `PAYLOAD_TOO_LARGE`.
- **EC-V2-14.3** Non-numeric values in a metric column → row skipped and reported.
- **EC-V2-14.4** Imports for the same period and metric → replace, after confirm.

### V2-F15. Structure audit and proposed map

Review the information architecture and propose a better one.

- Adapted: no cloud AI. The local agent runs the audit through the local MCP: `audit_map` returns
  deterministic findings Cartograph computes itself (orphan pages, depth > 4, duplicate titles, missing
  meta, near-duplicate pages by capture similarity, dead ends with no outgoing connection, redirect chains,
  pages reachable only via one path) and the agent adds judgment (what to merge, move, cut, or create).
- The agent writes the proposal with `propose_structure`, which creates a **new map** ("<map> — Proposed")
  with planned screens, new hierarchy and tags, plus a `mapping` from old to new URLs. The original map is
  never changed.
- The report (findings + rationale) is stored as markdown on the proposed map and exports as Markdown or
  PDF (V2-F17).

EC:
- **EC-V2-15.1** Map under 5 screens → audit runs but says findings are not meaningful.
- **EC-V2-15.2** Proposal references unknown screen keys → `SPEC_INVALID` with paths (same validator as
  `write_spec`).
- **EC-V2-15.3** Re-running the proposal → new version of the proposed map (F8), not a third map.
- **EC-V2-15.4** No local agent available → the deterministic findings still show in the UI ("Audit"
  tab); the proposal step needs an agent.

### V2-F16. Redirect report and redirect map

- From capture data: every screen where the requested URL differs from the final URL, with chains and
  status codes (recorded during capture/crawl). Export as CSV.
- From a proposed map (V2-F15): old URL → new URL table, exported as CSV and as ready-to-paste rules for
  common hosts (Next.js `redirects`, Vercel JSON, Netlify `_redirects`, nginx).

EC:
- **EC-V2-16.1** Redirect loop detected during capture → screen `failed` with `REDIRECT_LOOP` and the
  chain.
- **EC-V2-16.2** Mapping has two old URLs to the same new URL → allowed; one old URL to two new URLs →
  `VALIDATION_FAILED`.
- **EC-V2-16.3** Client-side (JS) redirects → recorded as `client` kind; noted that server rules may be
  needed.

### V2-F17. More exports and embed

- PDF: one page for the canvas overview plus one page per screen (capture, title, URL, notes, content
  plan), or the audit report. Generated in the browser (no server rendering cost).
- SVG of the canvas with screens as linked images and elements as vectors; importable into common design
  tools. Plus a zip of PNG frames per screen named by key. A design-tool plugin is not planned (adapted:
  no design-tool API or OAuth).
- Markdown export of the map (outline + notes) for wikis and repos.
- Embed: share links get an `?embed=1` variant (no chrome, pan/zoom only) and an iframe snippet; served
  with `frame-ancestors *` only on that route.
- PNG export gains 2× scale; long-side cap rises to 16,000 px.

EC:
- **EC-V2-17.1** PDF over 300 screens → split into parts of 300, with a notice.
- **EC-V2-17.2** Signed capture URLs inside SVG expire after 1 h → SVG export embeds images as data URIs
  up to 50 MB total, else links to the zip.
- **EC-V2-17.3** Embed of a revoked link → "This link no longer works" inside the frame.
- **EC-V2-17.4** Export of a map with private notes → private fields excluded unless the user is an
  editor and checks "Include private notes".

### V2-F18. Local offline map

Use Cartograph without an account.

- `cartograph export --html <dir>` writes a self-contained static folder (map JSON, captures, a small
  viewer) from a local run, viewable offline or hosted anywhere by the user. No account, no cloud.
- Read-only viewer with the same canvas, detail panel and device switch; no comments or editing.

EC:
- **EC-V2-18.1** Run folder missing captures → placeholders as in EC5.1.
- **EC-V2-18.2** Output dir not empty → `OUTPUT_DIR_NOT_EMPTY` unless `--force`.
- **EC-V2-18.3** Signed-in captures (V2-F3) → export warns that the folder may contain personal data.

### V2-F19. Two-factor authentication

- Optional TOTP (authenticator app) using Supabase Auth MFA; recovery codes shown once.
- Project owners can require 2FA for all members.

EC:
- **EC-V2-19.1** Wrong code → "That code didn't work"; 5 tries then wait 1 min (`RATE_LIMITED`).
- **EC-V2-19.2** Lost device → recovery code; all codes used → owner cannot reset it, user goes through
  the account recovery email.
- **EC-V2-19.3** Project requires 2FA and a member has none → member sees the project as locked with a
  "Set up 2FA" action; API tokens of that member get `MFA_REQUIRED` for that project.

### 12.3 New error codes

Same format as section 9: `{ code, message, hint, retryable, details? }`.

| Code | When | Retryable |
|---|---|---|
| `CRAWL_STATE_INVALID` | Local: resume state missing or mismatched | no |
| `SITE_RATE_LIMITED` | Local: site kept answering 429/503 | yes |
| `DISK_FULL` | Local: under 1 GB free during crawl | yes |
| `AUTH_SESSION_EXPIRED` | Local: saved session no longer signed in | no |
| `AUTH_INTERACTIVE_REQUIRED` | Local: login needs MFA/human step | no |
| `SECRET_MISSING` | Local: `${VAR}` not set | no |
| `HIERARCHY_CYCLE` (409) | Reparent creates a cycle | no |
| `SCHEDULE_STALE` (warning) | No scheduled run reported for 2× cadence | — |
| `SCHEDULER_UNAVAILABLE` | Local: OS job could not be installed | no |
| `DIFF_FAILED` (warning) | Pixel diff could not be computed | yes |
| `WEBHOOK_FAILED` | Webhook kept failing | yes |
| `REDIRECT_LOOP` | Local: capture hit a redirect loop | no |
| `OUTPUT_DIR_NOT_EMPTY` | Local: export target not empty | no |
| `MFA_REQUIRED` (403) | Project requires 2FA, user has none | no |

### 12.4 Data model additions

Tables: `tags`, `screen_tags`, `issues`, `issue_events`, `schedules`, `map_follows`, `notifications`,
`webhooks`, `elements`, `element_links`, `map_templates`, `page_plans`, `metrics`. Columns:
`captures.device`, `captures.diff_of`, `captures.diff_ratio`, `captures.signed_in`, `screens.parent_id`,
`screens.sort_index`, `screens.status` gains `planned`, `screens.review_status`,
`screens.review_updated_by`, `screens.review_updated_at`, `screens.ignore_regions`, `comments.capture_id`,
`comments.anchor`, `maps.active_device`, `maps.diff_threshold`. RLS on every new table through the same
membership helpers. Spec schema moves to `version: 2` (`devices`, `auth.steps`, `parent`, `tags`);
`version: 1` stays valid.

### 12.5 Suggested V2 order

1. V2-F1 Multi-device captures and V2-F3 Signed-in crawling (they change the capture core; do first).
2. V2-F4 Tree editing and planned pages, V2-F5 Tags.
3. V2-F9 Visual diff, then V2-F8 Scheduled recaptures and V2-F10 Change alerts.
4. V2-F6 Pinned annotations and review status, V2-F7 Issues.
5. V2-F2 Large and resumable crawls.
6. V2-F17 Exports and embed, V2-F16 Redirect report.
7. V2-F13 Content and SEO plan, V2-F14 Analytics overlay.
8. V2-F15 Structure audit and proposed map.
9. V2-F11 Whiteboard elements, V2-F12 Templates and wireframes.
10. V2-F18 Local offline map, V2-F19 Two-factor authentication.
