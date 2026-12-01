# AutoFlow

**Build automations by describing them, or by connecting steps on a canvas.**

AutoFlow is a visual workflow builder. Describe what you want in plain language ("when an invoice email arrives, pull out the total and add it to my sheet") and AutoFlow drafts the steps. You check the draft, add it to the canvas, adjust any step, and run it. Workflows can start on a timetable, when new email arrives, or when another app calls a webhook.

[Repository](https://github.com/SHXZ7/autofloww) · [Report a bug](https://github.com/SHXZ7/autofloww/issues)

---

## Contents

- [What it can do](#what-it-can-do)
- [Steps you can use](#steps-you-can-use)
- [How it is built](#how-it-is-built)
- [Running it locally](#running-it-locally)
- [Configuration](#configuration)
- [Tests](#tests)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Recent changes](#recent-changes)
- [Troubleshooting](#troubleshooting)

## What it can do

- **Text to workflow.** Describe an automation and get a draft. The draft shows each step and what it will do, and nothing runs until you add it to the canvas. You can remove steps or ask for changes first.
- **Visual editor.** Add steps from the left panel, connect them, and edit each one in a side panel with plain-language forms. Steps are checked as you go, and the top bar shows whether the workflow is saved, live or has problems.
- **Triggers.** Run on a timetable (cron), when matching mail arrives in Gmail, or when another app sends a request to the workflow's own webhook address.
- **Run results.** Every step reports what happened: done, skipped, or the error it hit. Results show on the canvas, in the list view and in Run history.
- **Templates.** Ready-made workflows for common jobs, such as invoice logging, daily digests and incident triage.
- **Your own accounts.** Each user connects their own Google account and adds their own API keys in Settings. Keys are stored encrypted.
- **Phone friendly.** Every page, including the editor, works on a phone.

## Steps you can use

| Group | Steps |
| --- | --- |
| Start the workflow | Schedule, Webhook, Gmail trigger |
| AI | AI model (GPT, Claude, Gemini, Llama, Mistral, via your keys or OpenRouter/Groq), Image (OpenAI or Stability) |
| Send a message | Email, Slack, Discord, WhatsApp, Social post (X and LinkedIn) |
| Data and files | Google Sheets, Google Drive, Notion, Airtable, Document reader, Report (PDF/HTML) |
| Other | API request (any web address), Delay (up to 2 minutes) |

Each step passes its output to the next, so an AI step can summarise an email and a later step can post the summary.

Not supported yet: Instagram posting, and delays longer than 2 minutes.

## How it is built

**Frontend** (`frontend/`)
- Next.js 16 (app router), React 19, Tailwind CSS v4
- React Flow for the canvas, Zustand for state
- Heroicons and Lucide icons

**Backend** (`backend/`)
- FastAPI with Pydantic
- MongoDB through Motor, with an in-memory fallback for local work and tests
- APScheduler for timetables and Gmail polling
- networkx to run steps in order
- JWT sign-in; API keys encrypted at rest

## Running it locally

You need Node.js 20+, Python 3.11 and, optionally, MongoDB. Without MongoDB the backend uses an in-memory database, which is lost on restart.

```bash
git clone https://github.com/SHXZ7/autofloww.git
cd autofloww

# Backend, from the repository root
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app:app --reload --reload-dir backend --port 8000

# Frontend, in a second terminal
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`, create an account and build a workflow. The API docs are at `http://localhost:8000/docs`.

## Configuration

Put backend settings in `backend/.env` (it is git-ignored). The main ones:

| Variable | What it does |
| --- | --- |
| `MONGODB_URL`, `DATABASE_NAME` | Database connection. Leave out, or set `FORCE_IN_MEMORY_DB=true`, to use the in-memory database |
| `SECRET_KEY` | Signs sign-in tokens and webhook addresses. **Use a long, stable value in production**: changing it invalidates sessions and webhook addresses |
| `API_KEY_ENCRYPTION_KEY` | Encrypts the API keys users save in Settings |
| `APP_ENV` | Set to `production` when deployed. Then the server's own AI keys are not used for users' workflows, unless `ALLOW_SERVER_KEY_FALLBACK=1` |
| `STATS_PASSWORD` | Turns on the private stats page at `/stats` (8 characters or more). Leave out to keep it off |
| `FRONTEND_URL`, `FRONTEND_BASE_URL` | Where the frontend runs, for links and allowed origins |
| `GOOGLE_OAUTH_REDIRECT_URI` | Callback address for connecting a Google account. The OAuth client itself goes in `backend/credentials.json` (git-ignored) |
| `GROQ_API_KEY`, `OPENAI_API_KEY` | Server keys for drafting workflows and, outside production, for AI steps |
| `STABILITY_API_KEY`, `HUGGINGFACE_API_KEY` | Optional image providers |
| `RESEND_API_KEY` or `SMTP_SERVER`, `SMTP_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD` | Password-reset and system email |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp Cloud API |
| `ALLOW_PRIVATE_API_TARGETS` | Set to `1` to let API and webhook steps call private or local addresses. Off by default for safety |

The frontend reads `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`), set in `frontend/.env.local`.

Users add their own keys (OpenAI, Anthropic, Slack, Notion, Airtable, X, LinkedIn and others) on the Settings page, and connect Google from Settings or the setup guide.

## Private stats

Set `STATS_PASSWORD` on the backend, then open `/stats` on the frontend and enter it. The page shows counts only: users, sign-ups, workflows, runs, success rate and which steps are used or fail. It never shows names, emails, workflow contents or keys. Five wrong passwords from one address lock it for 15 minutes.

## Tests

Backend tests run every step type and every template against fake services, so they need no real accounts:

```bash
cd backend
python -B -m unittest discover -s tests -t .
```

`backend/tests/e2e_server.py` runs HTTP checks against a backend started on port 8001 with the in-memory database (sign-up, saving, running, webhooks, schedules and run history). It refuses to run against port 8000.

Frontend checks:

```bash
cd frontend
npm run lint
npm run build
```

## Deployment

- **Backend:** pushing to `main` deploys to Azure App Service through `.github/workflows/main_autoflow.yml`. Set `APP_ENV=production` and a stable `SECRET_KEY` there. A `Dockerfile` is also provided (it serves on port 7860).
- **Frontend:** any Next.js host. Set `NEXT_PUBLIC_API_URL` to the backend address.

After changing `SECRET_KEY`, run each webhook workflow once to give it a new address.

## Project layout

```
app.py                   Entry point (uvicorn app:app)
requirements.txt         Installs backend/requirements.txt
backend/
  app/main.py            API routes, webhooks, schedules, run history
  app/core/runner.py     Runs a workflow step by step
  app/database/          MongoDB and in-memory database
  app/prompts/           Prompts for drafting workflows
  services/              One module per service (Gmail, Sheets, Slack, ...)
  tests/                 Unit tests and the end-to-end check
frontend/
  app/                   Pages: editor (/), workflows, templates, runs, integrations, settings, auth
  components/editor/     Step panel, step forms, dialogs
  components/shell/      Shared page layout, toolbar, dialogs
  components/AIChatBar.jsx, AgentStreamView.tsx   Text-to-workflow and draft review
  lib/                   Step types, templates, draft helpers
  stores/flowStore.js    Editor state
```

## Recent changes

**November 2026**
- New design across the app: warm cream background, white cards, coral accents, new logo and typography.
- New homepage with a scroll-driven hero video, and redesigned sign-in, sign-up and password-reset pages.
- Setup guide for new accounts: connect Google, build a first workflow, run it once.
- Editor redesign: step side panel with plain-language forms, step checks, saved and live status, run results on each step.
- Redesigned Settings, Integrations, Templates, Workflows and Runs pages.
- AI draft review: the draft shows each step honestly before it is added, with step icons, and no longer asks for a webhook address.
- Webhook steps get a secret address from the server, and calls to it run the workflow and are saved in Run history.
- Scheduled and Gmail-triggered runs are recorded in Run history.
- Fixes so every step either does its job or reports a clear error (no more silent "prepared" results), plus safer handling of user keys and private addresses.
- Backend test suite covering every step and template.

## Troubleshooting

- **A step fails with a missing key:** add the key for that service in Settings. In production the server's own keys are not used for your workflows.
- **Google steps fail:** connect your Google account in Settings, then run again.
- **A webhook address stopped working:** run the workflow once to get a fresh address. This happens after `SECRET_KEY` changes.
- **An API step is blocked:** private and local addresses are refused unless `ALLOW_PRIVATE_API_TARGETS=1`.
- **Frontend cannot reach the backend:** check `NEXT_PUBLIC_API_URL` and that the backend allows the frontend's origin.

## Acknowledgements

React Flow, FastAPI, MongoDB, Next.js and Tailwind CSS.

Built by Mohammed Shaaz.
