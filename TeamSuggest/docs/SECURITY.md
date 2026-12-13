# Security

## Controls implemented (and how each was verified)
| Area | Control | Verification |
|---|---|---|
| AuthN | argon2id; identical response for wrong password / unknown user / inactive; dummy-hash timing equalisation | backend tests |
| Sessions | 15-min JWT (HS256 only, iss/exp/type enforced) **in memory only**; 7-day opaque refresh token, SHA-256 at rest, httpOnly + Secure + path-scoped cookie, **rotation + family revocation on reuse**, 10 s grace for double-fires | backend tests + real-browser E2E (R5/R6: cookie captured from Chromium, replay → 401) |
| AuthZ | role + team re-read from DB on every request; every query team-scoped; 404 for out-of-scope ids; DB composite FKs block cross-team rows | backend tests, DB-constraint tests, mutation check (13/13 caught) |
| CSRF | production cookie endpoints require an allow-listed `Origin` or `Referer`; SameSite=Lax in proxy mode; bearer header elsewhere | test coverage added; runtime suite blocked in current review environment |
| Brute force | 5 failures / (email,IP) / 15 min; **10 failures / email from any IP**; IP derived from `X-Forwarded-For` **from the right** with `TRUSTED_PROXY_HOPS` | live attack against real uvicorn (below) |
| Transport/headers | HSTS (prod), nosniff, frame DENY, no-referrer, `Cache-Control: no-store` on `/api`, strict CSP on the SPA (`default-src 'self'`, no inline script/style, no `data:` fonts) | E2E under production headers: 0 CSP violations |
| Config | production refuses: short/placeholder JWT secret, unset/non-https/wildcard `CORS_ORIGINS`, pooled/direct DB URL without TLS, missing or pooled `DATABASE_URL_DIRECT`, missing/untrusted CSRF Origin in production, SameSite=None without Secure | source-level smoke checks; full suite blocked in current review environment |
| Secrets | none in repo; `VITE_*` carries no secrets; `npm run check:bundle` fails the build on loopback/DB URLs/JWT/keys/source maps/demo creds | build gate shown to fail when it should |
| Errors/logs | uniform error body; 500s generic; validation errors never echo input; logs mask e-mails, never log passwords/tokens | tests |
| Dependencies | `npm audit` 0 vulnerabilities; `pip-audit` none known | run this session |

## Vulnerability found and fixed during this audit
`--proxy-headers --forwarded-allow-ips='*'` (previous `render.yaml`) let a client rotate a spoofed `X-Forwarded-For` and bypass the login lockout (7 wrong guesses, then the correct password succeeded). Note uvicorn also trusts loopback peers **by default**, so the fix is explicit: start with `--no-proxy-headers`, derive the IP in-app. Re-tested live: lockout holds with and without `TRUSTED_PROXY_HOPS=2`.

## Remaining risks (not mitigated)
* Rate limits are in-memory and per process (restart resets; multi-instance multiplies). Per-email lockout lets an attacker temporarily lock a *known* e-mail.
* `TRUSTED_PROXY_HOPS=2` for Vercel→Render is **an assumption not verified on the real platforms**. A wrong value only degrades the per-IP key (it can never be spoofed), but verify after deploy (DEPLOYMENT.md).
* No token deny-list for access tokens (15 min exposure after theft). No MFA, password reset, or account-management UI.
* A lost response to a refresh call can force a re-login (rotating tokens trade availability for safety).
* Submit/review calls are intentionally not auto-retried; a user who retries manually after an ambiguous failure could create a duplicate suggestion.
* Not tested: Vercel/Render/Neon platform behaviour, other browsers than Chromium, penetration testing. Passing automated checks does not make the application "secure".
