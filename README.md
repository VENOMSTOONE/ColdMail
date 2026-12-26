# ColdMail

Local-first personal cold-email CRM for managing HR outreach, job applications, email conversations, and follow-ups.

All data is stored locally in SQLite. No cloud database, telemetry, or account registration is required.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, Zod
- **Database:** SQLite via Prisma ORM (`^6.6.0`)

---

## Architecture

```text
ColdMail/
├── package.json              # Root scripts to run/build frontend and backend
├── .env.example              # Reference environment variables
├── backend/
│   ├── .env                  # Local runtime configuration (gitignored)
│   ├── .env.example
│   ├── prisma/
│   │   ├── schema.prisma     # SQLite database schema (8 models)
│   │   └── migrations/       # Versioned SQL migrations
│   └── src/
│       ├── index.ts          # Express server & route registration
│       ├── config.ts         # Environment configuration
│       ├── lib/prisma.ts     # PrismaClient singleton
│       ├── middleware/       # Error handler & async wrapper
│       └── routes/           # Modular REST API endpoints
│           ├── health.ts
│           ├── dashboard.ts
│           ├── contacts.ts
│           ├── companies.ts
│           ├── outreach.ts
│           ├── followUps.ts
│           ├── templates.ts
│           ├── resumes.ts
│           ├── analytics.ts
│           └── settings.ts
└── frontend/
    ├── vite.config.ts        # Vite config with /api proxy to port 3001
    └── src/
        ├── App.tsx           # Shell routing & health status polling
        ├── index.css         # Tailwind v4 + light/dark design tokens
        ├── lib/              # API client, theme context, formatting helpers
        ├── types/            # Shared TypeScript interfaces
        ├── components/       # Layout, Sidebar, ThemeToggle, EmptyState, StatusBadge
        └── pages/            # Dashboard, Contacts, Companies, OutreachPipeline,
                              # FollowUps, EmailTemplates, Analytics, Settings
```

### Database Schema (SQLite + Prisma)

| Model | Purpose | Key Constraints / Indexes |
| --- | --- | --- |
| `Company` | Target organizations | Unique `domain`; indexed `name`, `industry` |
| `Contact` | HR / recruiter contacts | Unique `email`; FK to `Company` (`SetNull`) |
| `Outreach` | Contact-specific outreach status | FKs to `Contact`, `Company`, `Resume`; indexed `status`, `lastActivityAt` |
| `EmailMessage` | Email thread & message history | Unique `gmailMessageId`; indexed `gmailThreadId`, `direction + status` |
| `FollowUp` | Scheduled follow-up reminders | FKs to `Contact`, `Outreach`; indexed `status + dueAt` |
| `EmailTemplate` | Reusable outreach drafts | Unique `name`; indexed `category` |
| `Resume` | Local resume file references | Unique `filePath`; indexed `targetRole`, `isDefault` |
| `GmailSync` | Future Gmail API sync metadata | Unique `accountEmail`; indexed `syncStatus` |

---

## Setup Instructions

### 1. Install dependencies

From the project root:

```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 2. Configure environment variables

Copy `backend/.env.example` to `backend/.env` if it does not already exist:

```env
PORT=3001
NODE_ENV=development
DATABASE_URL="file:./dev.db"
CORS_ORIGIN="http://localhost:5173"
RESUME_STORAGE_DIR="./data/resumes"
```

### 3. Initialize the SQLite database

```bash
npm run db:migrate
npm run db:generate
```

### 4. Run the application

Start both the backend API (`http://localhost:3001`) and frontend dev server (`http://localhost:5173`):

```bash
npm run dev
```

Or run them separately:

```bash
npm run dev:backend
npm run dev:frontend
```

### 5. Build for production

```bash
npm run build
```

---

## REST API Overview

| Endpoint | Methods | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Server and SQLite connectivity check |
| `/api/dashboard/summary` | `GET` | Real KPI counts, 14-day activity series, recent outreach, upcoming follow-ups |
| `/api/contacts` | `GET`, `POST`, `PATCH /:id`, `DELETE /:id` | Manage HR/recruiter contacts (`?q=` search) |
| `/api/companies` | `GET`, `POST`, `PATCH /:id`, `DELETE /:id` | Manage target companies |
| `/api/outreach` | `GET`, `POST`, `PATCH /:id`, `DELETE /:id` | Manage outreach pipeline records & status transitions |
| `/api/follow-ups` | `GET`, `POST`, `PATCH /:id`, `DELETE /:id` | Schedule and complete follow-up reminders |
| `/api/templates` | `GET`, `POST`, `PATCH /:id`, `DELETE /:id` | Manage reusable email templates |
| `/api/resumes` | `GET`, `POST`, `DELETE /:id` | Manage local resume file path references |
| `/api/analytics/overview` | `GET` | Aggregated status, channel, and reply-rate analytics |
| `/api/settings` | `GET` | Local storage metadata, row counts, and Gmail sync status |

---

## Current Phase & Scope

- **Phase 1 (Complete):** Local SQLite database, modular REST API, application shell with light/dark themes, functional Dashboard connected to live data, realistic empty states, and core CRUD views.
- **Phase 2 (Planned):** Gmail OAuth authentication, background sync using `GmailSync`, automated message ingestion, and email sending.
