# Database schema

PostgreSQL (Neon in production). Created **only** by Alembic (`backend/alembic/versions`); the app never calls `create_all`.

```mermaid
erDiagram
  teams ||--o{ team_memberships : has
  users ||--|| team_memberships : "belongs to exactly one"
  teams ||--o{ projects : owns
  projects ||--o{ project_assignments : ""
  team_memberships ||--o{ project_assignments : "assigned (same team, via composite FK)"
  projects ||--o{ suggestions : receives
  users ||--o{ suggestions : submits
  suggestions ||--o{ suggestion_reviews : "reviewed by lead"
  suggestions ||--o{ suggestion_status_history : audit
  suggestion_reviews ||--o| suggestion_status_history : "produces"
  users ||--o{ refresh_tokens : ""
  teams { uuid id PK  text code UK  text name UK  text description }
  users { uuid id PK  text email UK "lower-case check"  text employee_code UK  text full_name  text job_title  text profile_note  text password_hash  bool is_active }
  team_memberships { uuid id PK  uuid user_id UK  uuid team_id FK  text role "EMPLOYEE|TEAM_LEAD" }
  projects { uuid id PK  uuid team_id FK  text code  text name  text category  text description }
  project_assignments { uuid project_id PK  uuid user_id PK  uuid team_id }
  suggestions { uuid id PK  int ref_no UK "SUG-n (sequence from 101)"  uuid project_id  uuid team_id  uuid submitted_by  text category  text title  text description  text expected_improvement  text reason  text status }
  suggestion_reviews { uuid id PK  uuid suggestion_id FK  uuid reviewer_id FK  text action  text remarks }
  suggestion_status_history { uuid id PK  uuid suggestion_id FK  text from_status  text to_status  uuid changed_by FK  uuid review_id FK }
  refresh_tokens { uuid id PK  uuid user_id FK  uuid family_id  text token_hash UK  timestamptz expires_at  timestamptz revoked_at }
```

## Integrity enforced by PostgreSQL (all covered by tests in `tests/test_db_and_transactions.py`)

| Rule | Mechanism |
|---|---|
| A user belongs to exactly one team | `UNIQUE(team_memberships.user_id)` |
| A project can only be assigned to a member **of the same team** | `project_assignments`: composite FK `(project_id, team_id) → projects(id, team_id)` **and** `(user_id, team_id) → team_memberships(user_id, team_id)` |
| A suggestion's project and author are in the suggestion's team | composite FKs `(project_id, team_id)` and `(submitted_by, team_id)` |
| Approve/reject requires remarks | `CHECK (action = 'UNDER_REVIEW' OR length(btrim(remarks)) >= 5)` |
| Status values are valid | `CHECK` constraints generated for every enum column |
| E-mails are lower-case | `CHECK (email = lower(email))` |
| No orphan rows / no accidental deletes | all FKs `ON DELETE RESTRICT` (assignments and refresh tokens cascade); users are deactivated, never deleted |

> Whether the submitter is *currently assigned* to the project is checked by the service at submit time, deliberately **not** by an FK: un-assigning someone later must not be blocked by (or destroy) their historical suggestions.

## Indexes

`suggestions(team_id,status,created_at)` · `(submitted_by,created_at)` · `(project_id,status)` · `ref_no` unique · `project_assignments(user_id)` · `team_memberships(team_id,role)` · `suggestion_reviews(suggestion_id,created_at)` · `suggestion_status_history(suggestion_id,created_at)` · `refresh_tokens(user_id)`, `(family_id)`, `token_hash` unique.

## Migrations

```bash
cd backend
alembic heads                              # inspect the checked-in migration head
alembic current                            # inspect the target database revision
alembic upgrade head                      # apply
alembic revision --autogenerate -m "msg" # create (then REVIEW the file; autogenerate does not emit sequences)
alembic check                             # fails if models and migrations drifted
```
`DATABASE_URL_DIRECT` (Neon's non-pooler URL) is preferred by Alembic when set. Production changes are forward-only: inspect `alembic current`, `alembic heads`, and the reviewed migration before `alembic upgrade head`. The current initial migration's downgrade drops all application tables; never downgrade production. The test-suite runs `downgrade base` → `upgrade head`, truncates tables, and checks model/migration drift, so it must run only against a disposable PostgreSQL database whose name ends in `_test`.

After upgrading a target, verify `alembic current` reports the head and inspect the application's tables in the `public` schema:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
```

Do not treat `alembic heads` alone as evidence that the remote database is migrated; it only reports the repository's migration head.

## Disposable Neon test branch workflow

The backend test fixture runs `alembic downgrade base`, upgrades to head, and truncates every application table before each test. Never aim it at production. Prepare an isolated, data-free test branch only after the production branch ID is verified and branch creation is explicitly approved:

1. Authenticate the Neon CLI, list existing branches, and confirm the exact production branch ID. If an appropriately isolated test branch already exists, verify it instead of creating a duplicate.
2. If approved and none exists, create a uniquely named, expiring **schema-only** branch from the verified production branch. Do not fall back to a data-copy branch without separate approval.
3. On that test branch, create a database named `teamsuggest_test`, then obtain its **direct** TLS connection string locally (not the pooled URL).
4. Set `TEST_DATABASE_URL`, `NEON_PRODUCTION_BRANCH_ID`, and `NEON_TEST_BRANCH_ID` only in the local test process. Keep production `DATABASE_URL` / `DATABASE_URL_DIRECT` values, if configured, available to the guard so it can detect endpoint overlap.
5. Inspect the target branch/database once more, then run `pytest` only after explicit test-target approval. The harness requires the `_test` suffix, rejects `ENVIRONMENT=production`, rejects configured production endpoint overlap, and requires distinct production/test branch IDs for Neon URLs.

Read-only branch inventory:

```powershell
npx neon branches list --project-id <PROJECT_ID> --output json
```

Only after explicit approval and inventory confirms no duplicate exists:

```powershell
npx neon branches create --project-id <PROJECT_ID> --name teamsuggest-test-<unique-suffix> --parent <VERIFIED_PRODUCTION_BRANCH_ID> --schema-only --expires-at <UTC_EXPIRY> --no-secrets --output json
npx neon databases create --project-id <PROJECT_ID> --branch <TEST_BRANCH_ID> --name teamsuggest_test
npx neon connection-string <TEST_BRANCH_ID> --project-id <PROJECT_ID> --database-name teamsuggest_test --ssl require
```

The last command prints a credential-bearing URL. Capture it only in a local secure environment setting; never paste it into chat, commit it, or put it in a `VITE_*` variable. Do not run these commands until the production branch ID and test-target approval are confirmed. Do not automatically delete the test branch.
