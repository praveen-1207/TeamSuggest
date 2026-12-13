# API reference

Base path `/api/v1`. Interactive OpenAPI docs at `/docs` (development; disabled in production unless `ENABLE_DOCS=true`).
Authenticated routes need `Authorization: Bearer <access_token>`.

## Error format (every error)
```json
{ "error": { "code": "INVALID_TRANSITION", "message": "Cannot change status from APPROVED to REJECTED", "details": {"from":"APPROVED","to":"REJECTED"} } }
```
| HTTP | code | meaning |
|---|---|---|
| 401 | `UNAUTHORIZED` | missing/invalid/expired token, bad credentials, session expired |
| 401 | `REFRESH_RACE` | refresh cookie was rotated a moment ago by another tab: retry once (the SPA does) |
| 403 | `FORBIDDEN` | wrong role, or untrusted `Origin` on cookie endpoints |
| 403 | `PROJECT_NOT_ASSIGNED` | submitting to a project you are not assigned to (same answer for unknown/other-team ids) |
| 404 | `NOT_FOUND` | not found **or not in your scope** (indistinguishable by design) |
| 409 | `INVALID_TRANSITION` | status change not allowed by the state machine |
| 413 | `PAYLOAD_TOO_LARGE` | body > 64 KiB |
| 422 | `VALIDATION_ERROR` / `REMARKS_REQUIRED` | invalid input (field list in `details`; input values are never echoed) |
| 429 | `RATE_LIMITED` | login brute-force protection (`Retry-After` header) |
| 500 | `INTERNAL_ERROR` | generic message; detail only in server logs |

Lists: `{ "items": [...], "total": n, "page": 1, "page_size": 20 }` — `page ≥ 1`, `page_size 1–100`.
List filters: `q` (title or `SUG-123`), `status` (`PENDING|UNDER_REVIEW|APPROVED|REJECTED`), `project_id`.

## Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register/team-lead` | `{email,password,re_enter_password}` → transactionally creates an owned team, lead membership, active joining code, and refresh cookie; returns the code |
| POST | `/auth/register/employee/pending` | `{email,password,re_enter_password}` → temporary password hash for 30 minutes; creates no user until a valid code is submitted |
| POST | `/auth/register/employee` | `{email,joining_code}` → validates code and transactionally creates employee + one team membership |
| POST | `/auth/login` | `{email,password}` → `{access_token, token_type, expires_in, user}`; sets httpOnly refresh cookie |
| POST | `/auth/refresh` | cookie → new access token + rotated cookie (Origin-checked) |
| POST | `/auth/logout` | revokes the refresh-token family, clears cookie, `204` (Origin-checked) |
| GET | `/auth/me` | current user, role, team |
| GET | `/meta` | categories + statuses (auth required) |

## Employee (role `EMPLOYEE`)
| Method | Path | Notes |
|---|---|---|
| GET | `/employee/dashboard` | profile, assigned projects (+ own suggestion counts), total, 4 most recent |
| GET | `/employee/projects` | **only** projects assigned to the caller |
| GET | `/employee/suggestions` | **only** the caller's own; filters + pagination |
| POST | `/employee/suggestions` | `{project_id, category, title(5–120), description(15–500), expected_improvement(10–250), reason(10–250)}` → `201` detail, status `PENDING`. Author/team are taken from the token, never the body |
| GET | `/employee/suggestions/{id}` | detail + reviews (remarks, reviewer) + status history; `404` if not yours |
| GET/PATCH | `/employee/profile` | editable: `display_name`, `profile_note` only (other fields → 422) |

## Team Lead (role `TEAM_LEAD`) — everything scoped to the caller's own team
| Method | Path | Notes |
|---|---|---|
| GET | `/team-lead/dashboard` | KPIs (members, projects, pending, under_review, approved, rejected), project table, 5 recent |
| GET | `/team-lead/members` | team employees + assigned project names + suggestion counts |
| GET | `/team-lead/projects` | all team projects + stats + member names |
| GET | `/team-lead/projects/{id}` | one project; `404` for another team's id |
| GET | `/team-lead/suggestions` | all team suggestions; `project_id` of another team → `404` |
| GET | `/team-lead/suggestions/{id}` | detail; `404` for another team's id |
| PATCH | `/team-lead/suggestions/{id}/status` | `{status, remarks?}` — remarks ≥ 5 chars **required** for `APPROVED`/`REJECTED`; transitions per the state machine; records review + history atomically |
| GET | `/team-lead/joining-code` | returns the code and status for the authenticated lead's owned team; creates a code only for legacy teams with no joining-code records; raw code is encrypted at rest and never returned for revoked codes |
| POST | `/team-lead/joining-code` | creates a replacement code and revokes prior active codes; existing memberships are unchanged |
| POST | `/team-lead/joining-code/revoke` | revokes active codes for the authenticated lead's own team; existing memberships are unchanged |
| GET/PATCH | `/team-lead/profile` | same as employee |

## Ops
`GET /health` (liveness, no DB) · `GET /health/ready` (runs `SELECT 1`; `503` if the DB is unreachable).

## Example
```bash
TOKEN=$(curl -s localhost:8000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"lead@teamsuggest.demo","password":"lead1234"}' | python -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
curl -s -X PATCH localhost:8000/api/v1/team-lead/suggestions/<id>/status -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"status":"APPROVED","remarks":"Great idea, scheduled for Sprint 15."}'
```
