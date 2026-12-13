# Known limitations & honest status

**Update (deployment audit):** still NOT deployed and Neon still NOT verified. Backend-restart (R9) and DB-interruption (R10) browser scenarios did not complete (test-harness PID handling); those behaviours are covered only by unit tests (503 mapping, connect retry, readiness). Vercel is emulated locally (`scripts/prod-sim.mjs`), not tested on the real platform. `TRUSTED_PROXY_HOPS=2` is unverified on Render/Vercel. Windows instructions unverified on Windows.


**Verification gaps**
1. **Neon was never contacted.** The sandbox that built this has no route to Neon and no credentials. Everything was verified on **local PostgreSQL 16**. Neon is standard PostgreSQL and the code handles its specifics (SSL URLs, pooler, scale-to-zero reconnects), but those code paths are unexercised against the real service.
2. **Not deployed** to Render/Vercel; `render.yaml`/`vercel.json` are untested against those platforms.
3. **OpenRouter never called for real** (mocked transport only).
4. Browser E2E ran in headless Chromium only (not Firefox/Safari); no automated accessibility audit (axe/Lighthouse) was run.
5. Visual fidelity was judged by eye against the Stitch HTML/design doc; **no pixel-diff** was done (the Stitch pages load Tailwind/fonts from CDNs that were unreachable from the sandbox).

**Design/scope limits**
* **Rate limiting is per process, in memory.** Several API instances multiply the allowed attempts; restarts reset counters. Use Redis (or an edge WAF) for multi-instance production.
* **No user/team/project/assignment management UI or API.** Per the brief, those come from seed data/SQL. There is no self-registration, password reset or e-mail flow; passwords can only change via script.
* One team per user; a team may have several Team Leads (all see the whole team). Team Leads cannot submit suggestions (only EMPLOYEE accounts can).
* Remarks are optional when marking *Under Review* and required (≥ 5 chars) to approve/reject; the design only states the latter. Recorded in `UI_MAPPING.md`.
* Status flow allows `PENDING → APPROVED/REJECTED` directly (the Stitch review screen offers all three actions on a Pending item). If you want a mandatory review step, remove those two edges in `app/models/enums.py:TRANSITIONS`.
* Search is `ILIKE` (fine for thousands of rows per team; add a `pg_trgm` index beyond that). Offset pagination.
* Access-token revocation is by short expiry (15 min) + per-request DB re-check of the user (deactivation takes effect immediately); there is no token deny-list.
* Dates are shown in UTC (`YYYY-MM-DD`) like the design's cue-sheet style; no per-user time-zone preference.
* Icons use Lucide instead of Stitch's Material Symbols (spec requirement); fonts are self-hosted via `@fontsource`.
* No e-mail/notification when a status changes — employees see updates on next visit.
* Cross-site cookie caveat (see DEPLOYMENT.md): use the Vercel `/api` proxy for Safari.

## Independent review update (2026-12-12)

- Production configuration now requires a direct, non-pooler, TLS-enabled `DATABASE_URL_DIRECT` for Alembic; the pooled `DATABASE_URL` remains the runtime connection.
- Production cookie-authenticated refresh/logout now fail closed if neither an allow-listed `Origin` nor an allow-listed `Referer` is present.
- This review environment could not install pinned dependencies (package index/network unavailable). Backend test discovery collected 124 tests, but execution was blocked at setup because `psycopg` is absent. Frontend installation/build/tests were blocked: `npm ci` timed out, and available Node v22.16.0 is below the engine range declared by locked `jsdom@31.2.0`.
- API restart (R9), DB interruption/recovery (R10), local PostgreSQL restart behavior, and the full browser E2E suite remain unverified in this review. The harness exists and requires a local PostgreSQL instance plus explicit restart/stop/start commands.
- No cloud deployment was attempted. Neon, Render and Vercel remain external verification blockers; the Vercel config intentionally retains a placeholder and its build guard fails until the real Render host is configured.
