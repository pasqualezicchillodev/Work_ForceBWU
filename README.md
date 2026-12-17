# Work_ForceBWU

[![CI](https://github.com/pasqualezicchillodev/Work_ForceBWU/actions/workflows/ci.yml/badge.svg)](https://github.com/pasqualezicchillodev/Work_ForceBWU/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Shift planning for teams that must cover opening hours every day.

May the Work_Force Be With You.

## What it is for

A contact centre, a help desk or any service with fixed opening hours needs a certain number
of people at work in every hour of every day. Some of them must also have a specific skill,
such as speaking English. The people available have different contracts, some belong to more
than one team, and absences change the picture every week. Building the rota by hand in a
spreadsheet takes hours, and it often leaves gaps that nobody notices until the day comes.

Work_ForceBWU turns this into a planning problem it can solve:

1. You describe the service: the teams, their opening hours, and how many people (and how
   many with a given skill) you need in each hour.
2. You describe the people: their contracts, skills, teams and absences.
3. A solver builds the shift plan for the period you choose. It never breaks the rules,
   such as contract hours, rest days, rest between shifts, absences and lunch breaks. Within
   those rules it covers as much of the demand as possible and shares weekends and evenings
   fairly.
4. You see at a glance where coverage is short and why. You fix the plan by hand where you
   want, and the app checks every change against the same rules.

An AI assistant ("Frenk") sits beside the plan. It answers questions such as "why is
Tuesday 9:00 uncovered?" and proposes changes, which you confirm before they are applied. Operator names are replaced by placeholders
before anything is sent to the AI provider, and absence reasons are not sent. For maximum
privacy the base URL in Settings can point to a local OpenAI-compatible server (not tested).

The solver proposes and the planner decides.

## Features

- **Teams** with service hours per weekday (for example Mon–Fri 8–20, Sat 9–13).
- **Operators** with a daily contract of 4, 6 or 8 hours, skills (such as `english`) and one or
  more teams. CSV import.
- **Absences**: vacation, permit and sick leave, for whole days or a range of hours.
- **Coverage requirements**: people needed per team, day and hour, with an optional number
  of skilled people. CSV import.
- **Plans**: the solver (Google OR-Tools CP-SAT) assigns shifts for a period. Hard constraints
  include contract hours, rest days, rest hours between shifts, absences, and a lunch break on
  8-hour shifts. Soft goals are coverage, a fair share of weekends and evenings, and regular
  weekly hours. The plan view has a schedule grid, a coverage heatmap and alerts. You can edit
  shifts manually and extend a plan by whole weeks.
- **Assistant**: a chat panel backed by Anthropic, OpenAI or Google Gemini (your own API key,
  set in Settings). It can read plans and data. Any change it proposes waits for your
  confirmation.

## Stack

- Backend: Python 3.12, FastAPI, SQLAlchemy 2, Alembic, SQLite, OR-Tools.
- Frontend: React 18, TypeScript, Vite, Tailwind CSS.

The repository has two parts: `backend/` is the Python API and `frontend/` is the web UI.
Node and `npm` are used only in `frontend/`.

## Getting started

You need Python 3.12 or newer and a Node.js release that includes the fix for Node2Shell
(CVE-2026-111497, a critical flaw in Node's Brotli decoder disclosed on 21 October 2026):
22.23.4 or newer on Node 22, 24.22.1 or newer on Node 24, 26.12.1 or newer on Node 26. Node 20
and older are not supported and get no fix. Check yours with `node --version`.

Download the source code of the
[latest release](https://github.com/pasqualezicchillodev/Work_ForceBWU/releases/latest), or
clone the repository:

```bash
git clone https://github.com/pasqualezicchillodev/Work_ForceBWU.git
cd Work_ForceBWU
```

### Backend (port 8000)

First time, on macOS or Linux:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head              # creates backend/workforce.db; the app does not create tables itself
```

First time, on Windows PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # if blocked: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements.txt
alembic upgrade head
```

In Git Bash on Windows, activate the virtual environment with
`source .venv/Scripts/activate`.

Every time (on Windows, activate with `.\.venv\Scripts\Activate.ps1` instead):

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

The AI assistant's API key can come from the `WORKFORCE_API_KEY` environment variable, which
wins over any key saved in the Settings page. Either set it in the shell before starting
the backend, or put `WORKFORCE_API_KEY=...` in `backend/.env` (the
file is git-ignored) and start with:

```bash
uvicorn app.main:app --reload --port 8000 --env-file .env
```

If the variable is not set, the key saved from the Settings page is used instead.

After pulling changes that add migrations, stop the backend and run `alembic upgrade head`
again.

### Frontend (port 5173)

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The frontend calls the API at `http://localhost:8000/api`. The
backend accepts requests only from `http://localhost:5173`. If you open the UI from
`127.0.0.1` or from another port, every request fails with "Failed to fetch". You get the same
error when the backend is not running.

## Loading data

Create the teams first. The imports look teams up by name.

**Operators CSV** (UTF-8), imported from the Operators page:

```csv
nome,cognome,daily_hours,skill,team
Giulia,Russo,8,english,Assistenza Clienti
Alessandro,Ricci,8,english,Assistenza Clienti;Supporto Tecnico
```

- `daily_hours` must be 4, 6 or 8.
- `skill` is optional.
- `team` takes one or more team names separated by `;`. An empty `team` cell keeps the
  operator's current teams.
- An operator who already exists with the same full name is updated, not duplicated.

**Coverage CSV** (UTF-8), imported from the Coverage page:

```csv
team,data,fascia,richiesti,richiesti_bilingue
Assistenza Clienti,2027-01-04,09:00,3,1
```

- `data` is an ISO date.
- `fascia` is the hour the row covers.
- `richiesti` is the number of people needed.
- `richiesti_bilingue` is optional: how many of them need the skill.
- If the file repeats the same team, date and hour, the last row wins.

## Tests

Install the test dependencies once, with the virtual environment active:

```bash
cd backend
pip install -r requirements-dev.txt
```

Then:

```bash
(cd backend && python -m pytest -q)
(cd frontend && npm test && npx tsc -b)
```

The CI runs both suites on every pull request.

## Project layout

```
backend/
  app/
    main.py          FastAPI app, CORS and origin checks
    models.py        SQLAlchemy models
    schemas.py       Pydantic input/output schemas
    rules.py         plan rules and their defaults
    routers/         REST endpoints (teams, operators, absences, coverage, plans, settings, assistant)
    solver/          shift catalog, CP-SAT model, validation of manual edits, gap diagnostics
    assistant/       LLM providers, tools, confirmation flow
  alembic/           database migrations
  tests/
frontend/
  src/
    pages/           Teams, Operators, Absences, Coverage, Plans, PlanDetail, Settings
    components/      schedule grid, heatmap, alerts, chat panel, UI kit
    lib/             pure helpers (formatting, coverage math), with vitest tests
PRODUCT.md           product and design principles
```

## Notes

- The user interface is in Italian or English, chosen from the browser language and the
  IT/EN switch in the top bar. The API error messages and the assistant's answers follow the
  same language through the `Accept-Language` request header (`en` for English, Italian
  otherwise). The CSV column names are Italian.
- Coverage can require one skill today: `english`. Skills are compared without telling
  uppercase from lowercase and without surrounding spaces, so `English` counts as `english`.
- Data lives in `backend/workforce.db`, a SQLite file that is not committed.
- The assistant's API key is stored in plain text in that database. It is never sent back to
  the browser.
- The app is meant to run on your own computer, for one planner at a time. It has no login:
  do not expose the backend on a network. See [SECURITY.md](SECURITY.md).
- The Inter font is bundled through `@fontsource/inter` under the SIL Open Font License 1.1;
  the interface loads no fonts from third-party servers.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull
request, and see [CHANGELOG.md](CHANGELOG.md) for what changed in each release.

## License

[MIT](LICENSE) © 2026 Pasquale Zicchillo
