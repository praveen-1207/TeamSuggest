# UI Implementation Mapping (Stitch → React)

Source: `stitch_teamsuggest_saas_frontend.zip` — 10 HTML screens + `teamsuggest_editorial_cue_sheet_design_system.md`.
All 10 screens were read in full. The Tailwind config block is **byte-identical in all 10 files** (md5 verified), so it is
ported once into `frontend/tailwind.config.js` and every token (colors, radii, spacing, font sizes, transition durations) is preserved.

## Screen → route → component → API

| # | Stitch screen | Route | Page component | Role | API used |
|---|---|---|---|---|---|
| 01 | login_teamsuggest | `/login` | `pages/auth/LoginPage` | public | `POST /auth/login` |
| 02 | employee_home | `/employee` | `pages/employee/EmployeeHomePage` | EMPLOYEE | `GET /employee/dashboard` |
| 03 | my_suggestions | `/employee/suggestions` | `pages/employee/MySuggestionsPage` | EMPLOYEE | `GET /employee/suggestions`, `GET /employee/suggestions/{id}` (detail dialog) |
| 04 | submit_suggestion | `/employee/submit` (`?project=<code>`) | `pages/employee/SubmitSuggestionPage` | EMPLOYEE | `GET /employee/projects`, `POST /employee/suggestions` |
| 05 | employee_profile | `/employee/profile` | `pages/employee/EmployeeProfilePage` | EMPLOYEE | `GET/PATCH /employee/profile` |
| 06 | team_lead_dashboard | `/lead` | `pages/teamlead/LeadDashboardPage` | TEAM_LEAD | `GET /team-lead/dashboard` |
| 07 | team_overview | `/lead/team` | `pages/teamlead/TeamOverviewPage` | TEAM_LEAD | `GET /team-lead/members` |
| 08 | project_access | `/lead/projects` (`?project=<code>`) | `pages/teamlead/ProjectAccessPage` | TEAM_LEAD | `GET /team-lead/projects`, `GET /team-lead/suggestions?project_id=` |
| 09 | suggestion_review | `/lead/review/:suggestionId?` | `pages/teamlead/SuggestionReviewPage` | TEAM_LEAD | `GET /team-lead/suggestions[/{id}]`, `PATCH .../status` |
| 10 | team_lead_profile | `/lead/profile` | `pages/teamlead/LeadProfilePage` | TEAM_LEAD | `GET/PATCH /team-lead/profile` |

## Shared elements extracted into reusable components

- **Sidebar shell** (screens 02–10, identical structure; only nav items differ by role) → `layouts/AppShell` + `components/layout/Sidebar`, `TopBar`.
- **StatusBadge** (repeated 6×, pill, fixed `w-32`, dot + mono label, 4 colour variants) → `components/common/StatusBadge`.
- **DataTable shell** (rule-gray cell borders, `bg-surface-container-low` head, ink bottom rule) → `components/tables/DataTable` styles.
- **Cards**: `card-action` (project card), `card-elevated` (KPI) → `components/common/Card*`.
- **Buttons**: primary (mineral-blue → ink on hover), outline (ink border), danger (secondary) → `components/common/Button`.
- **Form fields**: label (Red Hat Mono, uppercase), input/select/textarea, counter, inline error → `components/forms/*`.
- **Alerts/Toasts** (success / error banners) → `components/common/Alert`.
- **Dialog** (native `<dialog>` for suggestion details and confirm) → `components/common/Dialog`.
- **Profile layout** (screens 05 & 10 are the same layout) → `components/common/ProfileView`.

## Design-system conflicts found and how they were resolved

1. **Corner radius.** The design-system *Overview* says "square 0px geometry", but its *Shapes* section (6/10/12/16/20px) and **every one of the 10 HTML files** use rounded corners. The HTML + Shapes section are used (they agree); `rounded-none` is not applied.
2. **Stray `rounded-none`.** Screen 06 "Open Review Queue" button and screen 09 queue selector use `rounded-none`, and the screen 09 confirm-dialog buttons have no radius; all other buttons use `rounded-md`. Normalised to `rounded-md` for consistency.
3. **"Never use ... shadows".** Honoured: no shadows anywhere; hierarchy via 1px rules only.
4. **`components/` folder referenced but absent from the ZIP.** The design doc points to `@components/*.html` sticker sheets that are not in the ZIP. Component styling was derived from the `data-component-id` blocks inline in the screens instead.
5. **Icons.** Stitch uses the Google *Material Symbols* font. The project spec requires **Lucide React**, so icons are mapped 1:1 (mail→`Mail`, lock→`Lock`, visibility→`Eye`/`EyeOff`, home→`Home`, list_alt→`ClipboardList`, person→`User`, logout→`LogOut`, menu→`Menu`, add→`Plus`, search→`Search`, filter_list_off→`FilterX`, close→`X`, dashboard→`LayoutDashboard`, groups→`Users`, folder_managed→`FolderCog`, rate_review→`ClipboardCheck`). Deliberate deviation, drops an external font request.
6. **Fonts** (Syne / Lato / Red Hat Mono) are self-hosted through `@fontsource/*` instead of the Google CDN: same faces, no third-party request.

## Prototype behaviours that must NOT be carried into the real app

| Prototype behaviour | Problem | Real implementation |
|---|---|---|
| Suggestions in `localStorage` (`ts_suggestions_v1`) shared by both roles; employee view filtered client-side by `author === 'Maya Lin'` | Data isolation purely client-side (exactly what rule 12 forbids) | All filtering/authorisation server-side |
| Login and account registration | Real JWT auth; login has no demo credential controls; Team Lead and Employee registration use backend endpoints and joining codes |
| Team Lead settings | Team Lead-owned joining code can be viewed, copied, shared, regenerated, or revoked |
| Login page footer text "MOCK AUTHENTICATION / NO BACKEND CONNECTED", header "FRONTEND-ONLY DEMO" | No longer true | Replaced with "JWT SESSION" / "FASTAPI + NEON" style metadata |
| Review page lets a lead set **any** status from **any** status (incl. re-reviewing APPROVED) | Violates "no invalid transitions" | Server state machine (see below); UI disables impossible actions |
| Client-generated IDs `SUG-<random>` | Collisions | DB sequence → `SUG-<n>` |
| Profile "save" only changes the heading in memory; Lead "Review Cadence Note" input has no `id`/persistence | Dummy button | Persisted via `PATCH .../profile` |
| Status labels `Pending / Under Review ...` strings | Free-text status | Enum `PENDING / UNDER_REVIEW / APPROVED / REJECTED`, rendered as in design |

## Data the screens require that the spec did not list explicitly

Human-readable codes (`EMP-204`, `LEAD-012`, `PRJ-01`, `SUG-104`, `TEAM-FE`), project `category` ("Web Commerce") + `description`,
user `job_title`, editable `profile_note` (employee "Engineering Focus" / lead "Review Cadence Note"), suggestion `category`
(7 values seen across the screens), and `expected_improvement` + `reason` fields. All are included in the schema.

Form limits taken from screen 04: title 5–120, description 15–500, expected improvement 10–250, reason 10–250. Review remarks ≥ 5 chars (screen 09).

## Status state machine (server-enforced)

```
PENDING ──► UNDER_REVIEW ──► APPROVED
   │              │
   │              └────────► REJECTED
   ├────────────────────────► APPROVED     (screen 09 shows all three actions on a Pending item)
   └────────────────────────► REJECTED
APPROVED / REJECTED are terminal.
```
Remarks are required (≥5 chars) for APPROVED/REJECTED and optional for UNDER_REVIEW.
