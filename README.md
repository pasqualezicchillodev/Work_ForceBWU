# work_force

A local workforce planning tool. You define teams and operators, record absences and
load hourly coverage requirements; a solver generates shift plans that respect the hard
constraints and minimise coverage gaps. You then review and fix the plan by hand, with an
AI assistant ("Frank") available for questions and for changes you confirm.

It is a personal project, meant for a single planner running it on their own machine.
The UI is in Italian.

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

## Getting started

The commands below are for Windows PowerShell. In Git Bash, activate the virtual
environment with `source .venv/Scripts/activate` instead.

### Backend (port 8000)

First time:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # if blocked: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements.txt
alembic upgrade head              # creates backend/workforce.db; the app does not create tables itself
```

Every time:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

After pulling changes that add migrations, stop the backend and run `alembic upgrade head`
again.

### Frontend (port 5173)

```powershell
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

```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest -q
cd frontend; npm test; npx tsc -b
```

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

- Data lives in `backend/workforce.db`, a SQLite file that is not committed.
- The assistant's API key is stored in plain text in that database. It is never sent back to
  the browser.
- Branches: work goes into `develop` through pull requests. `main` receives `develop` after
  review.
