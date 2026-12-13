# Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React + TS SPA<br/>(Vite, Tailwind, React Query)"]
  end
  subgraph Vercel
    STATIC["Static assets<br/>+ /api rewrite (recommended)"]
  end
  subgraph Render
    API["FastAPI<br/>routers → services → repositories"]
    MW["Middleware: request-id · security headers<br/>CORS · body-size limit · error shaping"]
  end
  subgraph Neon
    PG[("PostgreSQL<br/>teams · users · memberships · projects<br/>assignments · suggestions · reviews · history · refresh_tokens")]
  end
  AI["OpenRouter (optional, OFF by default)"]
  SPA -->|HTML/JS| STATIC
  SPA -->|"/api/v1 (Bearer access token + httpOnly refresh cookie)"| STATIC
  STATIC -->|rewrite| MW --> API
  API -->|SQLAlchemy 2 / psycopg 3| PG
  API -.->|"backend-only, not wired to any route"| AI
```

## Layers (backend)

| Layer | Folder | Responsibility |
|---|---|---|
| Routers | `app/api/v1` | HTTP only: parse/validate input, call a service, shape the response. **No DB access.** |
| Dependencies | `app/api/deps.py` | `require_authenticated_user`, `require_employee`, `require_team_lead`, `verify_team_access`, `verify_project_assignment`, `enforce_trusted_origin` |
| Services | `app/services` | Business rules + transactions (login/refresh, submit, the review state machine, dashboards) |
| Repositories | `app/repositories` | All SQL. Every team-scoped query takes `team_id` from the server-derived `Principal` |
| Models / schemas | `app/models`, `app/schemas` | SQLAlchemy tables / Pydantic I/O (`extra="forbid"` → unknown fields are rejected) |
| AI (optional) | `app/ai` | Isolated OpenRouter client, disabled unless configured, wired to no route |

## Request authorisation flow

```mermaid
sequenceDiagram
  participant C as Client
  participant D as require_authenticated_user
  participant DB as PostgreSQL
  C->>D: Authorization: Bearer <JWT>
  D->>D: verify signature, exp, iss, type=access (HS256 only)
  D->>DB: SELECT user + membership(role, team) WHERE id=sub AND is_active
  DB-->>D: Principal(user_id, role, team_id)
  Note over D: Role/team come from the DB on EVERY request,<br/>never from the token or the request body
  D-->>C: 401 if invalid/unknown/inactive
  C->>D: (route) require_team_lead → 403 if role ≠ TEAM_LEAD
  D->>DB: repository query WHERE team_id = principal.team_id [AND submitted_by = principal.user_id]
  DB-->>C: 404 if not in scope (never 403 → ids can't be probed)
```

## Authentication

* **Access token**: JWT (HS256, 15 min). Held **in JS memory only** (no localStorage). Carries only `sub`, `jti`, `iat`, `exp`, `iss`, `type`; **no role/team**.
* **Refresh token**: 384-bit opaque random value, stored only as a SHA-256 hash, in an `httpOnly`, `Secure` (prod), path-scoped (`/api/v1/auth`) cookie. **Rotated on every use**; replaying an already-rotated token (outside a 10 s double-click grace window) revokes the whole token family.
* **CSRF** for the two cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`): `Origin` must be in `CORS_ORIGINS`; all other endpoints use `Authorization` headers, which browsers never attach cross-site automatically.
* **Passwords**: argon2id. A dummy hash is verified for unknown e-mails (timing equalisation); identical error for wrong-password / unknown-user / inactive.
* **Brute-force**: 5 failed attempts per (email, IP) per 15 min → 429 + `Retry-After`; 30 login calls / IP / min. In-memory, per process (see limitations).

## Review state machine (server-enforced)

```mermaid
stateDiagram-v2
  [*] --> PENDING: employee submits
  PENDING --> UNDER_REVIEW: lead (remarks optional)
  PENDING --> APPROVED: lead (remarks required)
  PENDING --> REJECTED: lead (remarks required)
  UNDER_REVIEW --> APPROVED: lead (remarks required)
  UNDER_REVIEW --> REJECTED: lead (remarks required)
  APPROVED --> [*]
  REJECTED --> [*]
```
Anything else → `409 INVALID_TRANSITION`. One transaction does: `SELECT … FOR UPDATE` (team-scoped) → validate → insert `suggestion_reviews` → update status → insert `suggestion_status_history` → commit. The row lock serialises concurrent reviewers (tested with two racing threads: exactly one wins, the other gets 409).

## Key design & performance decisions

| Decision | Why |
|---|---|
| Role lives on `team_memberships`, read from DB per request | A demoted/deactivated user loses access immediately; nothing to revoke in a token |
| Composite foreign keys for team integrity | The **database** refuses a cross-team assignment or suggestion even if application code has a bug |
| 404 (not 403) for out-of-scope records | Prevents ID enumeration; UUIDs are also non-guessable |
| Aggregations done in SQL (`COUNT(*) FILTER (WHERE …)` grouped by project) | One query for all project stats instead of N |
| Constant query count | Measured in `tests/test_query_budget.py`: 2–6 statements per endpoint, unchanged when data grows 10× |
| Offset pagination, `page_size ≤ 100`, indexes on `(team_id,status,created_at)`, `(submitted_by,created_at)`, `(project_id,status)` | Fits the workload (small per-team lists); keyset pagination would be over-engineering |
| `ILIKE` search with escaped wildcards | Adequate at this scale; `pg_trgm` GIN index is the documented upgrade path |
| React Query (30–60 s stale time, invalidate on mutation) + route-level code splitting | Dedupes repeated requests (sidebar + page share one cache entry); login loads no dashboard code |
| Neon-specific: `pool_pre_ping`, `pool_recycle=300`, pooler detection (`prepare_threshold=None`), optional direct URL for migrations | Neon scales to zero and offers PgBouncer endpoints |
