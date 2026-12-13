# TeamSuggest

**Project-Based Suggestion & Approval Management System**

TeamSuggest is a web-based suggestion management platform built for the fictional company **InnovateTech**. It allows employees to submit suggestions for projects assigned to them and enables Team Leads to review, approve, or reject those suggestions with mandatory remarks.

Employees can track suggestion statuses, review feedback, and access the complete audit trail of their submissions.

---

## Key Features

- **Project-Based Submissions:** Employees can submit suggestions only for projects assigned to them.
- **Suggestion Management:** Employees can create and track their submitted suggestions.
- **Team Lead Review:** Team Leads can review suggestions and approve or reject them.
- **Mandatory Review Remarks:** Every approval or rejection must include remarks.
- **Status Tracking:** Employees can monitor the progress of their suggestions.
- **Audit Trail:** Maintains a history of suggestion activities and review decisions.
- **Role-Based Access:** Separate access and functionality for Employees and Team Leads.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Styling | Tailwind CSS 3 |
| Data Fetching | React Query |
| Backend | FastAPI, Python |
| ORM | SQLAlchemy 2 |
| Database | PostgreSQL (Neon) |
| Migrations | Alembic |
| Authentication | JWT, Argon2id |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |

## Application Workflow

1. An employee logs in to the platform.
2. The employee views their assigned projects.
3. The employee submits a suggestion for an assigned project.
4. The Team Lead reviews the submitted suggestion.
5. The Team Lead approves or rejects it with mandatory remarks.
6. The employee tracks the updated status, review remarks, and audit history.

**Suggestion status flow:**

`Submitted → Under Review → Approved / Rejected`

---

## Project Status

<sub>Last reviewed: December 13, 2026 · Local integration verification</sub>

| Component | Status | Details |
|---|---|---|
| Neon / SQLAlchemy Integration | Source Reviewed | PostgreSQL driver, pooled runtime URL, direct Alembic URL, TLS checks, bounded connection pool, retry/pre-ping, and request-session cleanup reviewed. |
| Frontend Production Build | PASS | TypeScript, Vite, and bundle safety checks passed. |
| Frontend Unit Tests | PASS | 55 tests across 5 test files passed using Node 22.22.2. |
| Backend Test Discovery | PASS | 124 tests successfully collected. |
| Backend Test Execution | BLOCKED | Requires a disposable PostgreSQL `_test` database. No local PostgreSQL service or verified Neon test target is available. |
| Alembic History | PASS | Offline inspection found one existing head: `2d5b2f924556`. |
| Live Database Verification | NOT VERIFIED | Live database revision and schema have not been verified as part of this review. |
| Neon Connectivity / Migrations | NOT RUN | Production branch ID and authenticated access were not confirmed for this review. |
| Render Deployment | NOT DEPLOYED | Backend deployment pending. |
| Vercel Deployment | NOT DEPLOYED | Frontend deployment pending. |

**Important:** These statuses describe local verification and source review only. A successful local build or configuration review does not imply successful cloud connectivity, database migration, or deployment.

The local build initially exposed a Windows path-handling issue in the bundle safety check. This has been fixed, and the complete frontend build now passes.

No Neon resources or production data were accessed or changed during the verification described above.

---

## Architecture

```text
                    Employees / Team Leads
                              |
                              v
                    React 19 + TypeScript
                         (Vercel)
                              |
                              v
                     Same-Origin /api
                              |
                              v
                       FastAPI Backend
                         (Render)
                              |
                 +------------+------------+
                 |                         |
                 v                         v
          SQLAlchemy 2                 JWT Auth
                 |
                 v
             PostgreSQL
                (Neon)
                 |
                 v
              Alembic
```

**Deployment target:** Vercel → Render → Neon

The frontend is designed to communicate with the backend through a same-origin `/api` rewrite.

---

## Project Structure

```text
TeamSuggest/
│
├── backend/
│   ├── app/
│   ├── alembic/
│   ├── tests/
│   ├── render.yaml
│   └── requirements-dev.txt
│
├── frontend/
│   ├── src/
│   │   ├── test/
│   │   └── ...
│   ├── public/
│   ├── scripts/
│   └── vercel.json
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── DEPLOYMENT.md
│   ├── ENVIRONMENT_VARIABLES.md
│   ├── SECURITY.md
│   ├── OPENROUTER.md
│   ├── UI_MAPPING.md
│   ├── KNOWN_LIMITATIONS.md
│   └── AUDIT_REPORT.md
│
├── scripts/
│   ├── setup-local-db.sh
│   ├── prod-sim.mjs
│   └── run-e2e-prod.sh
│
├── tests/
│
├── DEPLOYMENT_CHECKLIST.md
└── README.md
```

Frontend unit tests follow the Vitest convention and are located in `frontend/src/test`.

---

## Getting Started

### Prerequisites

Install the following before setting up the project:

- Python 3.12
- Node.js 22.22.2 or newer
- PostgreSQL 16 (for local database setup)
- Git

Alternatively, an explicitly approved disposable Neon test branch can be used.

**Database safety:** Never use the production database for local development, test execution, or destructive test operations.

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd TeamSuggest
```

### 2. Set Up the Local Database

**Linux / macOS:**

```bash
./scripts/setup-local-db.sh
```

**Windows (PowerShell):**

Open PostgreSQL using the `postgres` account and execute:

```sql
CREATE ROLE teamsuggest LOGIN PASSWORD 'localdevpw' CREATEDB;

CREATE DATABASE teamsuggest OWNER teamsuggest;

CREATE DATABASE teamsuggest_test OWNER teamsuggest;
```

These credentials are for local development only. Change them if required by your environment.

### 3. Configure the Backend

**Linux / macOS:**

```bash
cd backend

python3.12 -m venv .venv

source .venv/bin/activate

pip install -r requirements-dev.txt

cp .env.example .env
```

**Windows (PowerShell):**

```powershell
cd backend

py -3.12 -m venv .venv

.\.venv\Scripts\Activate.ps1

pip install -r requirements-dev.txt

Copy-Item .env.example .env
```

If PowerShell blocks virtual environment activation, run:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
```

Update the backend `.env` file with:

- `DATABASE_URL` — pooled PostgreSQL connection URL.
- `DATABASE_URL_DIRECT` — direct PostgreSQL connection URL.
- `JWT_SECRET` — a securely generated secret.

Refer to `docs/ENVIRONMENT_VARIABLES.md` for the complete configuration requirements.

### 4. Initialize the Database

With the backend virtual environment activated:

```bash
alembic upgrade head

python -m app.db.seed
```

This applies database migrations and runs the optional demo-data seed.

Only run these commands against your local development database or an explicitly approved non-production database.

### 5. Start the Backend

```bash
uvicorn app.main:app --reload --port 8000
```

Backend API:

- Base URL: `http://localhost:8000`
- Swagger documentation: `http://localhost:8000/docs`

### 6. Configure and Start the Frontend

Open a second terminal:

**Linux / macOS:**

```bash
cd frontend

npm install

cp .env.example .env

npm run dev
```

**Windows (PowerShell):**

```powershell
cd frontend

npm install

Copy-Item .env.example .env

npm run dev
```

Frontend development URL:

`http://localhost:5173`

Make sure the frontend environment and API configuration point to the correct backend before testing the application.

---

## Demo Accounts

The following credentials are intended for local development only.

| Role | Email | Password |
|---|---|---|
| Employee | `employee@teamsuggest.demo` | `demo1234` |
| Team Lead | `lead@teamsuggest.demo` | `lead1234` |

These accounts require the optional demo seed to have been executed successfully.

Do not use demo credentials in production.

---

## Account Provisioning

TeamSuggest uses organization-managed accounts. It does not provide public registration.
Create real users explicitly with the provision command; it requires an existing team and never
overwrites an existing user's password:

```powershell
cd backend
$env:PROVISION_PASSWORD="a-private-password-with-at-least-12-characters"
python -m app.db.provision `
  --email "your-real-email@example.com" `
  --employee-code "EMP-XXX" `
  --full-name "Your Name" `
  --team-code "TEAM-FE" `
  --role EMPLOYEE `
  --job-title "Engineer" `
  --password-env PROVISION_PASSWORD
Remove-Item Env:PROVISION_PASSWORD
```

Use `--role TEAM_LEAD` for a team lead. The command refuses unknown teams, duplicate e-mails,
duplicate employee codes, and passwords shorter than 12 characters. It does not add demo data or
create teams/projects. Production user provisioning must use an approved account and password
through this command; do not add the password to source code or commit it.

## Testing

### Frontend Tests

```bash
cd frontend

npm test

npm run build
```

The production build also executes the bundle and secret safety checks.

### Backend Tests

Backend tests require a separate disposable PostgreSQL test database.

**Linux / macOS:**

```bash
cd backend

export TEST_DATABASE_URL="postgresql://teamsuggest:localdevpw@127.0.0.1:5432/teamsuggest_test"

pytest -q
```

**Windows (PowerShell):**

```powershell
cd backend

$env:TEST_DATABASE_URL="postgresql://teamsuggest:localdevpw@127.0.0.1:5432/teamsuggest_test"

pytest -q
```

**Important testing precautions:**

- Never point the test database URL to production.
- Use a separate database ending in `_test`.
- The test harness rejects production database targets.
- Neon test branches require distinct `NEON_PRODUCTION_BRANCH_ID` and `NEON_TEST_BRANCH_ID` configuration.
- Verify the database target before executing tests.

### Production-Topology Browser E2E

```bash
./scripts/run-e2e-prod.sh
```

This harness uses local PostgreSQL and Linux. It **TRUNCATES the local development database**, so do not run it against a production database.

The Bash scripts and browser E2E harness require Linux, WSL, or Git Bash.

---

## Deployment

The intended deployment architecture is:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend API | Render |
| PostgreSQL Database | Neon |

Deployment is currently pending.

Before deployment:

1. Complete backend test execution using a disposable PostgreSQL database.
2. Verify the database configuration and migration state.
3. Configure the required production environment variables.
4. Verify authentication and authorization flows.
5. Configure the Vercel same-origin `/api` rewrite.
6. Deploy the FastAPI backend to Render.
7. Deploy the frontend to Vercel.
8. Perform end-to-end verification using the production topology.

See `DEPLOYMENT_CHECKLIST.md` for the deployment checklist.

---

## Documentation

Detailed technical documentation is available in the `docs/` directory.

| Document | Description |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | Application architecture and component relationships |
| [Database](docs/DATABASE.md) | Database design and connection configuration |
| [API](docs/API.md) | Backend API documentation |
| [Deployment](docs/DEPLOYMENT.md) | Deployment architecture and instructions |
| [Environment Variables](docs/ENVIRONMENT_VARIABLES.md) | Required environment configuration |
| [Security](docs/SECURITY.md) | Authentication and security considerations |
| [OpenRouter](docs/OPENROUTER.md) | Optional OpenRouter integration |
| [UI Mapping](docs/UI_MAPPING.md) | Mapping of the 10 supplied Stitch designs to application screens |
| [Known Limitations](docs/KNOWN_LIMITATIONS.md) | Current limitations and unresolved items |
| [Audit Report](docs/AUDIT_REPORT.md) | Technical review and verification findings |
| [Deployment Checklist](DEPLOYMENT_CHECKLIST.md) | Deployment readiness checklist |

---

## Security Notes

- Password hashing uses Argon2id.
- Authentication uses JWT.
- Role-based access controls protect application operations.
- Employees can submit suggestions only for assigned projects.
- Review decisions require remarks.
- Production secrets must be stored in deployment environment variables.
- Production database credentials must never be committed to Git.
- Automated tests must use disposable, isolated test databases.

Refer to `docs/SECURITY.md` for implementation details.

---

## Development Notes

- Windows setup instructions are provided but have not been fully verified on Windows.
- Backend test execution remains blocked until a disposable PostgreSQL test database is available.
- Live database verification and cloud deployment have not been completed as part of the stated review.
- The OpenRouter integration is optional.

---

## License

Add the appropriate license information before distributing this project publicly.
