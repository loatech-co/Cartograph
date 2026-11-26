# Cartograph — QA status (v0.1)

How each edge case in [REQUIREMENTS.md](REQUIREMENTS.md) is covered today.

- **Verified**: run end to end on 2026-11-26 against local Supabase and the AutoPouncer prototype (21 screens, 25 arrows).
- **Built**: the code handles it but it hasn't been exercised yet.
- **Gap**: known missing or partial.

## End-to-end runs (verified)

| Flow | Result |
|---|---|
| Sign up → projects (empty state) → new project with invalid URL → fix → project page | Verified. The typed name is kept after a validation error. |
| Create API token → shown once | Verified |
| `inspect` on prototypes (hash router + ROUTES table) | Verified: 20 routes found, each with file and line |
| `validate` / `write_spec` | Verified. Reports shape, duplicate-key and unknown-reference problems in one pass. |
| `sync --recapture` (21 screens, dark, 393×852 @2x, signed-in state through localStorage) | Verified: 21 ok, 0 failed |
| Resync with the same spec | Verified. Nothing duplicated (0 created, 0 new arrows) and positions kept. |
| Canvas: drag a card; arrows stay attached and re-route | Verified |
| Detail panel, capture viewer, list view | Verified, with no console errors |
| Local MCP over stdio: initialize, tools/list, typed errors | Verified |
| Remote MCP over HTTP: initialize, 13 tools, list_maps, MAP_NOT_FOUND, TOKEN_INVALID | Verified |
| Second account: reads and syncs another account's map | Verified: blocked with `MAP_NOT_FOUND` (no id probing) |
| RLS as user B: select, update and storage on A's data | Verified: 0 rows |
| Last owner leaves | Verified: `LAST_OWNER` from the trigger |
| Concurrent sync | Verified: `SYNC_IN_PROGRESS` |

## Edge cases

| EC | Status | Notes |
|---|---|---|
| 1.1 no account enumeration | Built | Magic link and reset give the same answer either way |
| 1.2 wrong password | Built | |
| 1.3 unconfirmed email and resend | Built | Local Supabase has confirmations off |
| 1.4 expired link | Built | `/auth/callback` → `/login?error=link` |
| 1.5 open redirect | Built | `safeNext()` |
| 1.6 session expires mid-edit | Built | Saver pauses, banner, resumes on focus |
| 1.7 account deleted elsewhere | Built | Proxy redirects |
| 1.8 rate limit | Built | Mapped message |
| 2.1 / 2.2 delete account | Built | |
| 2.3 – 2.6 tokens | Verified for creation and invalid tokens; revoked and expired are Built | |
| 3.1 duplicate names → slug suffix | Built | |
| 3.2 base URL validation | Verified | |
| 3.3 / 3.4 invites (members and pending) | Built | Auto-accepted on sign-up and sign-in |
| 3.5 last owner | Verified | |
| 3.6 removed member | Verified through the API | |
| 3.7 delete cascade and storage | Built | |
| 3.8 archived = read-only | Built | `can_write()` in RLS plus `PROJECT_ARCHIVED` in the API |
| 4.2 duplicate map shares captures | Built | Map delete keeps the folder while another map uses it |
| 4.3 realtime | Built | Supabase Realtime on screens and connections |
| 4.4 large maps | Built | `onlyRenderVisibleElements` above 150 nodes |
| 5.1 – 5.9 canvas | 5.1, 5.3 and 5.4 Built; drag Verified; 5.9 Built (phones get the list and a view-only canvas) | |
| 6.1 no full page | Verified | **Gap**: apps that scroll inside a container (like the prototype) have no document scroll, so only the viewport is captured. V2: capture the main scroll container. |
| 8.1 / 8.2 versions | Built | Every sync and restore makes a version |
| 9.1 – 9.4 sharing and export | Built | |
| 10.1 | Verified | `REPO_NOT_ACCESSIBLE` |
| 10.2 / 10.3 | Built | |
| 10.4 – 10.6 | Verified | |
| 10.7 – 10.11 | Built | 10.9: redirects are flagged as warnings |
| 10.12 retry without recapture | Built | Runs are kept in `.cartograph/runs` |
| 10.13 stale and prune | Built | |
| 10.14 lock | Verified | |
| 10.15 – 10.17 | Built | |
| 11.x crawl | Built | Not yet run against a real site |
| 12.1 – 12.4 remote MCP | 12.1 Verified; others Built | Rate limit is per server instance |

## UX audit (PrivateToolkit, 2026-11-26)

Report: `.ux-audit/2026-11-26-1503/report.md` (local, gitignored). 54 findings after reconciling: 8 sev 3, 31 sev 2, 15 sev 1. The main flow (connect an agent) scored 3 of 10. The fixes for all sev 3 groups and most sev 2 groups are listed in section 9 of the report; the deferred items are listed there too.

## Known gaps for the next pass

1. Full-page capture for apps that scroll inside a container (see 6.1).
2. Email flows (confirm, magic link, reset) not yet clicked through Mailpit.
3. Crawl not yet run against a live site.
4. There are no automated tests yet; these checks were scripted by hand with Playwright.
