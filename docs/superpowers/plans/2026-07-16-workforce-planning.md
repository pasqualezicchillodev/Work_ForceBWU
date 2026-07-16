# Workforce Planning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app locale di workforce planning per call center: genera turni multi-team con solver CP-SAT, regole hard/soft, coperture per fascia oraria, import forecast CSV e assistente AI BYOK.

**Architecture:** Monorepo `backend/` (FastAPI + SQLAlchemy/SQLite + OR-Tools CP-SAT) e `frontend/` (React + Vite + Tailwind). Il solver genera un catalogo di turni candidati e assegna operatori con vincoli hard rigidi, coperture con slack (i buchi diventano alert, mai infeasibility) e penalità soft pesate. L'assistente AI gira server-side con tool-use sulle API interne; le scritture richiedono conferma utente.

**Tech Stack:** Python ≥3.11, FastAPI, SQLAlchemy 2.x, Alembic, Pydantic v2, OR-Tools ≥9.8, httpx, pytest. Node ≥20, React 18, TypeScript, Vite 5, Tailwind 3, react-router-dom 6, vitest.

**Spec:** `docs/superpowers/specs/2026-07-16-workforce-planning-design.md`

## Orchestrazione subagenti

Orchestratore: Fable (questa sessione). Ogni task → subagente fresco. Modello per task indicato come **Modello:** — `opus` (Opus 4.8) per solver/diagnostica/AI-loop/griglia turni, `sonnet` (Sonnet 5) per scaffold/CRUD/UI standard. Ordine: 1→19, sequenziale (ogni task dipende dai precedenti nella stessa fase). Task 11 può partire dopo il 10; 17 dopo il 16.

## Global Constraints

- Fasce di copertura = **60 minuti**, rappresentate come `hour` int 0–23. Turni iniziano a ora piena.
- Orari di servizio per team selezionabili per giorno settimana: `service_hours` JSON `{"mon": [7, 21], ...}`; chiave assente/null = chiuso.
- Skill primaria: `"english"` (bilinguismo). Skill = lista di tag string, estensibile.
- Regole default (verbatim, usate ovunque come `DEFAULT_RULES`):
  ```python
  DEFAULT_RULES = {
      "max_days_per_week": 5,
      "min_rest_days_per_week": 2,
      "min_rest_hours_between_shifts": 11,
      "shift_durations": [4, 6, 8],
      "weight_shortfall": 1000,
      "weight_fairness": 5,
      "weight_stability": 2,
      "evening_start_hour": 20,
      "solver_timeout_seconds": 30,
  }
  ```
- Assenze = vincolo hard sempre. Piano generato sempre: buchi copertura = alert `COVERAGE_GAP`, mai errore.
- API con prefisso `/api`. CORS aperto a `http://localhost:5173`. Nessuna auth.
- DB dev: `backend/workforce.db`. Test: SQLite in-memory con `StaticPool`.
- Lingua UI: italiano. Codice/identificatori: inglese.
- CSV forecast, header: `team,data,fascia,richiesti,richiesti_bilingue` — `team` = nome team, `data` ISO `YYYY-MM-DD`, `fascia` = `"14"` o `"14:00"`.
- Comandi backend si lanciano da `backend/` con venv attivo (`python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`).
- Commit frequenti, messaggi convenzionali (`feat:`, `test:`, `chore:`).

## File Structure

```
backend/
├── requirements.txt
├── alembic.ini, alembic/            # migrazioni
├── app/
│   ├── __init__.py
│   ├── main.py                      # FastAPI app + router mount
│   ├── db.py                        # engine, SessionLocal, Base, get_db
│   ├── models.py                    # SQLAlchemy models
│   ├── schemas.py                   # Pydantic schemas
│   ├── rules.py                     # DEFAULT_RULES
│   ├── routers/
│   │   ├── __init__.py
│   │   ├── teams.py, operators.py, absences.py
│   │   ├── coverage.py              # CRUD + import CSV
│   │   ├── plans.py                 # create/run/get + edit assignments
│   │   ├── settings.py              # settings assistente BYOK
│   │   └── assistant.py             # chat + pending actions
│   ├── solver/
│   │   ├── __init__.py
│   │   ├── catalog.py               # generate_catalog
│   │   ├── engine.py                # solve_plan (CP-SAT)
│   │   ├── diagnostics.py           # diagnose_gaps
│   │   └── validate.py              # validate_assignments (edit manuale)
│   └── assistant/
│       ├── __init__.py
│       ├── providers.py             # client Anthropic / OpenAI-compatibile
│       └── tools.py                 # tool defs + execute
└── tests/
    ├── conftest.py
    ├── test_health.py, test_models.py, test_crud.py, test_coverage_import.py
    ├── test_catalog.py, test_solver_hard.py, test_solver_skill.py
    ├── test_solver_soft.py, test_diagnostics.py, test_validate.py
    ├── test_plans_api.py, test_settings.py, test_assistant.py
frontend/
├── package.json, vite.config.ts, tailwind.config.js, index.html
└── src/
    ├── main.tsx, App.tsx            # router + layout + nav + ChatPanel
    ├── api/client.ts                # fetch helper + tipi
    ├── pages/
    │   ├── Dashboard.tsx, PlanDetail.tsx
    │   ├── Teams.tsx, Operators.tsx, Absences.tsx
    │   ├── Coverage.tsx, Settings.tsx
    ├── components/
    │   ├── ScheduleGrid.tsx, CoverageHeatmap.tsx
    │   ├── AlertsPanel.tsx, ChatPanel.tsx
    └── lib/heatmap.ts               # util colore copertura (+ test vitest)
```

---

## Fase 1 — Backend core

### Task 1: Scaffold backend + health endpoint

**Modello:** sonnet

**Files:**
- Create: `backend/requirements.txt`, `backend/app/__init__.py`, `backend/app/db.py`, `backend/app/main.py`, `backend/app/routers/__init__.py`, `backend/tests/conftest.py`, `backend/tests/test_health.py`, `.gitignore`

**Interfaces:**
- Produces: `app.db.Base`, `app.db.get_db()` (dependency), `app.main.app` (FastAPI), fixture pytest `client` (TestClient con DB in-memory override).

- [ ] **Step 1: Crea struttura e requirements**

`backend/requirements.txt`:
```
fastapi
uvicorn[standard]
sqlalchemy>=2.0
alembic
pydantic>=2.0
ortools>=9.8
httpx
pytest
python-multipart
```

`.gitignore` (root):
```
.venv/
__pycache__/
*.db
node_modules/
dist/
```

- [ ] **Step 2: Scrivi db.py e main.py**

`backend/app/db.py`:
```python
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATABASE_URL = "sqlite:///./workforce.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

`backend/app/main.py`:
```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Workforce Planning")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}
```

`backend/app/__init__.py` e `backend/app/routers/__init__.py`: vuoti.

- [ ] **Step 3: Scrivi conftest e test failing**

`backend/tests/conftest.py`:
```python
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine)

    def override():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
```

`backend/tests/test_health.py`:
```python
def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}
```

- [ ] **Step 4: Setup venv e run test**

Run (da `backend/`): `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && python -m pytest tests/test_health.py -v`
Expected: PASS (1 passed)

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: scaffold backend FastAPI + health endpoint"
```

### Task 2: Models, schemas, rules, Alembic

**Modello:** sonnet

**Files:**
- Create: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/rules.py`, `backend/alembic/` (init), `backend/tests/test_models.py`

**Interfaces:**
- Consumes: `app.db.Base`
- Produces: modelli `Team, Operator, Absence, CoverageRequirement, Plan, Assignment, Setting`; schemi Pydantic `TeamIn/TeamOut, OperatorIn/OperatorOut, AbsenceIn/AbsenceOut, CoverageIn/CoverageOut, PlanIn/PlanOut, AssignmentIn/AssignmentOut`; `app.rules.DEFAULT_RULES`.

- [ ] **Step 1: Test failing**

`backend/tests/test_models.py`:
```python
from datetime import date

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import Absence, CoverageRequirement, Operator, Plan, Team


def make_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine)()


def test_team_operator_roundtrip():
    db = make_session()
    team = Team(name="Support", service_hours={"mon": [7, 21], "sat": [9, 14]})
    db.add(team)
    db.commit()
    op = Operator(name="Anna", weekly_hours=40, skills=["english"], team_ids=[team.id])
    db.add(op)
    db.commit()
    db.refresh(op)
    assert op.max_days_per_week == 5
    assert op.skills == ["english"]
    assert db.query(Team).one().service_hours["mon"] == [7, 21]


def test_absence_coverage_plan():
    db = make_session()
    db.add(Absence(operator_id=1, type="vacation", start_date=date(2026, 8, 3), end_date=date(2026, 8, 7)))
    db.add(CoverageRequirement(team_id=1, date=date(2026, 8, 3), hour=9, required=3, required_skill=1))
    db.add(Plan(name="Agosto", team_ids=[1], start_date=date(2026, 8, 1), end_date=date(2026, 8, 31), rules={}))
    db.commit()
    cov = db.query(CoverageRequirement).one()
    assert cov.skill == "english"
    assert db.query(Plan).one().status == "draft"
```

Run: `python -m pytest tests/test_models.py -v` → Expected: FAIL (`ModuleNotFoundError: app.models`)

- [ ] **Step 2: Implementa models.py**

`backend/app/models.py`:
```python
from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, unique=True)
    service_hours: Mapped[dict] = mapped_column(JSON, default=dict)


class Operator(Base):
    __tablename__ = "operators"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    weekly_hours: Mapped[int]
    max_days_per_week: Mapped[int] = mapped_column(default=5)
    overtime_allowed: Mapped[bool] = mapped_column(default=False)
    max_overtime_hours: Mapped[int] = mapped_column(default=0)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    team_ids: Mapped[list] = mapped_column(JSON, default=list)


class Absence(Base):
    __tablename__ = "absences"
    id: Mapped[int] = mapped_column(primary_key=True)
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id"))
    type: Mapped[str]  # vacation | permit | sick
    start_date: Mapped[date]
    end_date: Mapped[date]
    start_hour: Mapped[int | None] = mapped_column(nullable=True)
    end_hour: Mapped[int | None] = mapped_column(nullable=True)


class CoverageRequirement(Base):
    __tablename__ = "coverage_requirements"
    __table_args__ = (UniqueConstraint("team_id", "date", "hour"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    date: Mapped[date]
    hour: Mapped[int]
    required: Mapped[int]
    required_skill: Mapped[int] = mapped_column(default=0)
    skill: Mapped[str] = mapped_column(default="english")


class Plan(Base):
    __tablename__ = "plans"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    team_ids: Mapped[list] = mapped_column(JSON, default=list)
    start_date: Mapped[date]
    end_date: Mapped[date]
    status: Mapped[str] = mapped_column(default="draft")  # draft | solved
    rules: Mapped[dict] = mapped_column(JSON, default=dict)
    alerts: Mapped[list] = mapped_column(JSON, default=list)
    soft_report: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Assignment(Base):
    __tablename__ = "assignments"
    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"))
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id"))
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    date: Mapped[date]
    start_hour: Mapped[int]
    end_hour: Mapped[int]


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
```

`backend/app/rules.py`:
```python
DEFAULT_RULES = {
    "max_days_per_week": 5,
    "min_rest_days_per_week": 2,
    "min_rest_hours_between_shifts": 11,
    "shift_durations": [4, 6, 8],
    "weight_shortfall": 1000,
    "weight_fairness": 5,
    "weight_stability": 2,
    "evening_start_hour": 20,
    "solver_timeout_seconds": 30,
}
```

- [ ] **Step 3: Implementa schemas.py**

`backend/app/schemas.py`:
```python
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class TeamIn(BaseModel):
    name: str
    service_hours: dict[str, list[int] | None] = {}


class TeamOut(TeamIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class OperatorIn(BaseModel):
    name: str
    weekly_hours: int
    max_days_per_week: int = 5
    overtime_allowed: bool = False
    max_overtime_hours: int = 0
    skills: list[str] = []
    team_ids: list[int] = []


class OperatorOut(OperatorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class AbsenceIn(BaseModel):
    operator_id: int
    type: str
    start_date: date
    end_date: date
    start_hour: int | None = None
    end_hour: int | None = None


class AbsenceOut(AbsenceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CoverageIn(BaseModel):
    team_id: int
    date: date
    hour: int
    required: int
    required_skill: int = 0
    skill: str = "english"


class CoverageOut(CoverageIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PlanIn(BaseModel):
    name: str
    team_ids: list[int]
    start_date: date
    end_date: date
    rules: dict = {}


class PlanOut(PlanIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    status: str
    alerts: list
    soft_report: dict
    created_at: datetime


class AssignmentIn(BaseModel):
    operator_id: int
    team_id: int
    date: date
    start_hour: int
    end_hour: int


class AssignmentOut(AssignmentIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    plan_id: int
```

- [ ] **Step 4: Run test**

Run: `python -m pytest tests/test_models.py -v` → Expected: PASS (2 passed)

- [ ] **Step 5: Alembic init + migrazione iniziale**

Da `backend/`:
```bash
alembic init alembic
```
In `backend/alembic/env.py`, dopo gli import esistenti aggiungi:
```python
from app.db import Base, DATABASE_URL
from app import models  # noqa: F401

config.set_main_option("sqlalchemy.url", DATABASE_URL)
target_metadata = Base.metadata
```
(sostituisci la riga `target_metadata = None`). Poi:
```bash
alembic revision --autogenerate -m "initial schema"
alembic upgrade head
```
Expected: crea `workforce.db` con tutte le tabelle (verifica: `sqlite3 workforce.db ".tables"` mostra `teams operators absences coverage_requirements plans assignments settings alembic_version`).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: data model, schemas, rules, alembic initial migration"
```

### Task 3: CRUD teams / operators / absences

**Modello:** sonnet

**Files:**
- Create: `backend/app/routers/teams.py`, `backend/app/routers/operators.py`, `backend/app/routers/absences.py`, `backend/tests/test_crud.py`
- Modify: `backend/app/main.py` (mount router)

**Interfaces:**
- Consumes: models/schemas Task 2, `get_db`
- Produces: REST `/api/teams`, `/api/operators`, `/api/absences` — GET list, POST, PUT `/{id}`, DELETE `/{id}` (204). POST/PUT ritornano l'oggetto Out.

- [ ] **Step 1: Test failing**

`backend/tests/test_crud.py`:
```python
def test_team_crud(client):
    res = client.post("/api/teams", json={"name": "Support", "service_hours": {"mon": [7, 21]}})
    assert res.status_code == 200
    team_id = res.json()["id"]
    res = client.put(f"/api/teams/{team_id}", json={"name": "Support", "service_hours": {"mon": [9, 23]}})
    assert res.json()["service_hours"]["mon"] == [9, 23]
    assert len(client.get("/api/teams").json()) == 1
    assert client.delete(f"/api/teams/{team_id}").status_code == 204
    assert client.get("/api/teams").json() == []


def test_operator_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={
        "name": "Anna", "weekly_hours": 40, "skills": ["english"], "team_ids": [team_id]})
    assert res.status_code == 200
    assert res.json()["max_days_per_week"] == 5


def test_absence_requires_existing_operator(client):
    res = client.post("/api/absences", json={
        "operator_id": 999, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-07"})
    assert res.status_code == 404


def test_absence_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "weekly_hours": 40, "team_ids": [team_id]}).json()["id"]
    res = client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-07"})
    assert res.status_code == 200
    assert len(client.get("/api/absences").json()) == 1
```

Run: `python -m pytest tests/test_crud.py -v` → Expected: FAIL (404 sugli endpoint)

- [ ] **Step 2: Implementa i tre router**

`backend/app/routers/teams.py`:
```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Team
from app.schemas import TeamIn, TeamOut

router = APIRouter(prefix="/api/teams", tags=["teams"])


def get_or_404(db: Session, team_id: int) -> Team:
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team non trovato")
    return team


@router.get("", response_model=list[TeamOut])
def list_teams(db: Session = Depends(get_db)):
    return db.query(Team).all()


@router.post("", response_model=TeamOut)
def create_team(data: TeamIn, db: Session = Depends(get_db)):
    team = Team(**data.model_dump())
    db.add(team)
    db.commit()
    db.refresh(team)
    return team


@router.put("/{team_id}", response_model=TeamOut)
def update_team(team_id: int, data: TeamIn, db: Session = Depends(get_db)):
    team = get_or_404(db, team_id)
    for k, v in data.model_dump().items():
        setattr(team, k, v)
    db.commit()
    db.refresh(team)
    return team


@router.delete("/{team_id}", status_code=204)
def delete_team(team_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, team_id))
    db.commit()
```

`backend/app/routers/operators.py`: identica struttura con `Operator`, `OperatorIn/Out`, prefix `/api/operators`, messaggi "Operatore non trovato".

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Operator
from app.schemas import OperatorIn, OperatorOut

router = APIRouter(prefix="/api/operators", tags=["operators"])


def get_or_404(db: Session, operator_id: int) -> Operator:
    op = db.get(Operator, operator_id)
    if not op:
        raise HTTPException(404, "Operatore non trovato")
    return op


@router.get("", response_model=list[OperatorOut])
def list_operators(db: Session = Depends(get_db)):
    return db.query(Operator).all()


@router.post("", response_model=OperatorOut)
def create_operator(data: OperatorIn, db: Session = Depends(get_db)):
    op = Operator(**data.model_dump())
    db.add(op)
    db.commit()
    db.refresh(op)
    return op


@router.put("/{operator_id}", response_model=OperatorOut)
def update_operator(operator_id: int, data: OperatorIn, db: Session = Depends(get_db)):
    op = get_or_404(db, operator_id)
    for k, v in data.model_dump().items():
        setattr(op, k, v)
    db.commit()
    db.refresh(op)
    return op


@router.delete("/{operator_id}", status_code=204)
def delete_operator(operator_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, operator_id))
    db.commit()
```

`backend/app/routers/absences.py`: come sopra con `Absence`, `AbsenceIn/Out`, prefix `/api/absences`; in `create_absence` e `update_absence` verifica prima che l'operatore esista:

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Absence, Operator
from app.schemas import AbsenceIn, AbsenceOut

router = APIRouter(prefix="/api/absences", tags=["absences"])


def get_or_404(db: Session, absence_id: int) -> Absence:
    a = db.get(Absence, absence_id)
    if not a:
        raise HTTPException(404, "Assenza non trovata")
    return a


def check_operator(db: Session, operator_id: int):
    if not db.get(Operator, operator_id):
        raise HTTPException(404, "Operatore non trovato")


@router.get("", response_model=list[AbsenceOut])
def list_absences(db: Session = Depends(get_db)):
    return db.query(Absence).all()


@router.post("", response_model=AbsenceOut)
def create_absence(data: AbsenceIn, db: Session = Depends(get_db)):
    check_operator(db, data.operator_id)
    a = Absence(**data.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


@router.put("/{absence_id}", response_model=AbsenceOut)
def update_absence(absence_id: int, data: AbsenceIn, db: Session = Depends(get_db)):
    a = get_or_404(db, absence_id)
    check_operator(db, data.operator_id)
    for k, v in data.model_dump().items():
        setattr(a, k, v)
    db.commit()
    db.refresh(a)
    return a


@router.delete("/{absence_id}", status_code=204)
def delete_absence(absence_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, absence_id))
    db.commit()
```

In `backend/app/main.py` aggiungi dopo la creazione dell'app:
```python
from app.routers import absences, operators, teams

app.include_router(teams.router)
app.include_router(operators.router)
app.include_router(absences.router)
```

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/test_crud.py -v` → Expected: PASS (4 passed)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: CRUD teams, operators, absences"
```

### Task 4: Coverage CRUD + import CSV forecast

**Modello:** sonnet

**Files:**
- Create: `backend/app/routers/coverage.py`, `backend/tests/test_coverage_import.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Consumes: `CoverageRequirement`, `Team`, schemi Task 2
- Produces: `/api/coverage` GET (filtri `team_id`, `date_from`, `date_to`), POST (upsert su team+date+hour), DELETE `/{id}`; `/api/coverage/import` POST multipart file CSV → `{"imported": N, "errors": [str]}`. Upsert: se esiste riga stessa chiave, aggiorna.

- [ ] **Step 1: Test failing**

`backend/tests/test_coverage_import.py`:
```python
import io


def make_team(client, name="Support"):
    return client.post("/api/teams", json={"name": name}).json()["id"]


def test_coverage_upsert(client):
    team_id = make_team(client)
    body = {"team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 3, "required_skill": 1}
    assert client.post("/api/coverage", json=body).status_code == 200
    body["required"] = 5
    client.post("/api/coverage", json=body)
    rows = client.get("/api/coverage", params={"team_id": team_id}).json()
    assert len(rows) == 1
    assert rows[0]["required"] == 5


def test_csv_import(client):
    team_id = make_team(client)
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "Support,2026-08-03,09:00,3,1\n"
        "Support,2026-08-03,10,4,2\n"
        "Ghost,2026-08-03,11,1,0\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode()), "text/csv")})
    assert res.status_code == 200
    assert res.json()["imported"] == 2
    assert "Ghost" in res.json()["errors"][0]
    rows = client.get("/api/coverage", params={"team_id": team_id}).json()
    assert {r["hour"]: r["required"] for r in rows} == {9: 3, 10: 4}
```

Run: `python -m pytest tests/test_coverage_import.py -v` → Expected: FAIL (404)

- [ ] **Step 2: Implementa router**

`backend/app/routers/coverage.py`:
```python
import csv
import io
from datetime import date as Date

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CoverageRequirement, Team
from app.schemas import CoverageIn, CoverageOut

router = APIRouter(prefix="/api/coverage", tags=["coverage"])


def upsert(db: Session, data: CoverageIn) -> CoverageRequirement:
    row = (
        db.query(CoverageRequirement)
        .filter_by(team_id=data.team_id, date=data.date, hour=data.hour)
        .one_or_none()
    )
    if row:
        row.required = data.required
        row.required_skill = data.required_skill
        row.skill = data.skill
    else:
        row = CoverageRequirement(**data.model_dump())
        db.add(row)
    return row


@router.get("", response_model=list[CoverageOut])
def list_coverage(team_id: int | None = None, date_from: Date | None = None,
                  date_to: Date | None = None, db: Session = Depends(get_db)):
    q = db.query(CoverageRequirement)
    if team_id is not None:
        q = q.filter(CoverageRequirement.team_id == team_id)
    if date_from:
        q = q.filter(CoverageRequirement.date >= date_from)
    if date_to:
        q = q.filter(CoverageRequirement.date <= date_to)
    return q.order_by(CoverageRequirement.date, CoverageRequirement.hour).all()


@router.post("", response_model=CoverageOut)
def set_coverage(data: CoverageIn, db: Session = Depends(get_db)):
    if not db.get(Team, data.team_id):
        raise HTTPException(404, "Team non trovato")
    row = upsert(db, data)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{coverage_id}", status_code=204)
def delete_coverage(coverage_id: int, db: Session = Depends(get_db)):
    row = db.get(CoverageRequirement, coverage_id)
    if not row:
        raise HTTPException(404, "Riga non trovata")
    db.delete(row)
    db.commit()


@router.post("/import")
async def import_csv(file: UploadFile, db: Session = Depends(get_db)):
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    teams = {t.name: t.id for t in db.query(Team).all()}
    imported, errors = 0, []
    for n, row in enumerate(reader, start=2):
        try:
            team_id = teams.get(row["team"].strip())
            if team_id is None:
                raise ValueError(f"team '{row['team']}' inesistente")
            hour = int(row["fascia"].split(":")[0])
            data = CoverageIn(
                team_id=team_id,
                date=Date.fromisoformat(row["data"].strip()),
                hour=hour,
                required=int(row["richiesti"]),
                required_skill=int(row.get("richiesti_bilingue") or 0),
            )
            upsert(db, data)
            imported += 1
        except (KeyError, ValueError) as e:
            errors.append(f"riga {n}: {e}")
    db.commit()
    return {"imported": imported, "errors": errors}
```

In `backend/app/main.py` aggiungi `coverage` all'import e `app.include_router(coverage.router)`.

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/test_coverage_import.py -v` → Expected: PASS (2 passed)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: coverage requirements CRUD + CSV forecast import"
```

### Task 5: Catalogo turni candidati

**Modello:** sonnet

**Files:**
- Create: `backend/app/solver/__init__.py`, `backend/app/solver/catalog.py`, `backend/tests/test_catalog.py`

**Interfaces:**
- Produces:
  ```python
  @dataclass(frozen=True)
  class ShiftSlot:
      team_id: int
      date: Date          # datetime.date
      start_hour: int
      end_hour: int

  def generate_catalog(teams: list, start_date: Date, end_date: Date,
                       durations: list[int]) -> list[ShiftSlot]
  ```
  `teams` = oggetti con `.id` e `.service_hours` (dict `{"mon": [7,21], ...}`). Start a ogni ora piena da apertura, `end_hour = start + durata ≤ chiusura`. Giorno senza chiave o con valore null → nessun turno.

- [ ] **Step 1: Test failing**

`backend/tests/test_catalog.py`:
```python
from datetime import date
from types import SimpleNamespace

from app.solver.catalog import ShiftSlot, generate_catalog

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def test_generates_shifts_within_service_hours():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21]})
    # 2026-08-03 è lunedì
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4, 8])
    four_h = [s for s in catalog if s.end_hour - s.start_hour == 4]
    eight_h = [s for s in catalog if s.end_hour - s.start_hour == 8]
    assert [s.start_hour for s in four_h] == list(range(7, 18))   # 7..17, fine ≤ 21
    assert [s.start_hour for s in eight_h] == list(range(7, 14))  # 7..13
    assert all(s.team_id == 1 and s.date == date(2026, 8, 3) for s in catalog)


def test_closed_day_produces_no_shifts():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21], "tue": None})
    catalog = generate_catalog([team], date(2026, 8, 4), date(2026, 8, 5), [4])
    assert catalog == []  # mar chiuso esplicito, mer chiave assente


def test_duration_longer_than_window_skipped():
    team = SimpleNamespace(id=1, service_hours={"mon": [9, 12]})
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4])
    assert catalog == []
```

Run: `python -m pytest tests/test_catalog.py -v` → Expected: FAIL (import error)

- [ ] **Step 2: Implementa**

`backend/app/solver/catalog.py`:
```python
from dataclasses import dataclass
from datetime import date as Date, timedelta

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


@dataclass(frozen=True)
class ShiftSlot:
    team_id: int
    date: Date
    start_hour: int
    end_hour: int


def generate_catalog(teams, start_date: Date, end_date: Date, durations: list[int]) -> list[ShiftSlot]:
    catalog = []
    day = start_date
    while day <= end_date:
        key = WEEKDAYS[day.weekday()]
        for team in teams:
            window = (team.service_hours or {}).get(key)
            if not window:
                continue
            open_h, close_h = window
            for duration in durations:
                for start in range(open_h, close_h - duration + 1):
                    catalog.append(ShiftSlot(team.id, day, start, start + duration))
        day += timedelta(days=1)
    return catalog
```

`backend/app/solver/__init__.py`: vuoto.

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/test_catalog.py -v` → Expected: PASS (3 passed)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: shift catalog generator"
```

### Task 6: Solver core — vincoli hard + copertura con slack

**Modello:** opus

**Files:**
- Create: `backend/app/solver/engine.py`, `backend/tests/test_solver_hard.py`

**Interfaces:**
- Consumes: `ShiftSlot`, `generate_catalog` (Task 5), `DEFAULT_RULES` (Task 2)
- Produces:
  ```python
  OperatorData(id, name, weekly_hours, max_days_per_week, overtime_allowed,
               max_overtime_hours, skills: tuple, team_ids: tuple)   # frozen dataclass
  AbsenceData(operator_id, start_date, end_date, start_hour=None, end_hour=None)
  CoverageData(team_id, date, hour, required, required_skill=0, skill="english")
  AssignmentData(operator_id, team_id, date, start_hour, end_hour)
  Gap(team_id, date, hour, missing, missing_skill, skill)
  SolveResult(status: str, assignments: list[AssignmentData], gaps: list[Gap], soft_report: dict)

  def is_absent(op_id, day, start_hour, end_hour, absences) -> bool
  def solve_plan(operators, absences, coverage, catalog, rules) -> SolveResult
  ```

- [ ] **Step 1: Test failing**

`backend/tests/test_solver_hard.py`:
```python
from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import AbsenceData, CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)  # lunedì


def op(id=1, name="Anna", weekly_hours=40, max_days=5, skills=(), teams=(1,),
       overtime=False, extra=0):
    return OperatorData(id, name, weekly_hours, max_days, overtime, extra,
                        tuple(skills), tuple(teams))


def slot(d, start=9, end=17, team=1):
    return ShiftSlot(team, d, start, end)


def cov(d, hour=9, required=1, team=1, req_skill=0):
    return CoverageData(team, d, hour, required, req_skill)


def test_assigns_operator_to_cover():
    r = solve_plan([op()], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert r.assignments[0].operator_id == 1 and r.assignments[0].start_hour == 9
    assert r.gaps == []


def test_absence_blocks_assignment():
    absences = [AbsenceData(1, MON, MON)]
    r = solve_plan([op()], absences, [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1 and r.gaps[0].missing == 1


def test_max_days_per_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # max 5 giorni
    assert len(r.gaps) == 2


def test_min_rest_days_binds_on_full_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=80, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # 7 - min_rest_days(2)
    assert len(r.gaps) == 2


def test_weekly_hours_cap():
    days = [MON, MON + timedelta(days=1)]
    catalog = [slot(d) for d in days]           # 8h ciascuno
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert len(r.gaps) == 1


def test_overtime_extends_cap():
    days = [MON, MON + timedelta(days=1)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=8, overtime=True, extra=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.gaps == []


def test_min_rest_between_shifts():
    tue = MON + timedelta(days=1)
    catalog = [slot(MON, 15, 23), slot(tue, 7, 11)]  # riposo 8h < 11
    coverage = [cov(MON, hour=15), cov(tue, hour=7)]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert len(r.gaps) == 1


def test_team_eligibility():
    r = solve_plan([op(teams=(2,))], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1
```

Run: `python -m pytest tests/test_solver_hard.py -v` → Expected: FAIL (import error)

- [ ] **Step 2: Implementa engine.py**

`backend/app/solver/engine.py`:
```python
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date as Date, timedelta

from ortools.sat.python import cp_model


@dataclass(frozen=True)
class OperatorData:
    id: int
    name: str
    weekly_hours: int
    max_days_per_week: int
    overtime_allowed: bool
    max_overtime_hours: int
    skills: tuple
    team_ids: tuple


@dataclass(frozen=True)
class AbsenceData:
    operator_id: int
    start_date: Date
    end_date: Date
    start_hour: int | None = None
    end_hour: int | None = None


@dataclass(frozen=True)
class CoverageData:
    team_id: int
    date: Date
    hour: int
    required: int
    required_skill: int = 0
    skill: str = "english"


@dataclass(frozen=True)
class AssignmentData:
    operator_id: int
    team_id: int
    date: Date
    start_hour: int
    end_hour: int


@dataclass(frozen=True)
class Gap:
    team_id: int
    date: Date
    hour: int
    missing: int
    missing_skill: int
    skill: str


@dataclass
class SolveResult:
    status: str
    assignments: list = field(default_factory=list)
    gaps: list = field(default_factory=list)
    soft_report: dict = field(default_factory=dict)


def is_absent(op_id, day, start_hour, end_hour, absences) -> bool:
    for a in absences:
        if a.operator_id != op_id or not (a.start_date <= day <= a.end_date):
            continue
        if a.start_hour is None:
            return True
        if start_hour < a.end_hour and a.start_hour < end_hour:
            return True
    return False


def solve_plan(operators, absences, coverage, catalog, rules) -> SolveResult:
    model = cp_model.CpModel()
    dates = sorted({s.date for s in catalog})
    slots_by_date = defaultdict(list)
    for i, s in enumerate(catalog):
        slots_by_date[s.date].append(i)

    # variabili: x[op, slot] solo se team abilitato e non assente
    x = {}
    for op in operators:
        for i, s in enumerate(catalog):
            if s.team_id not in op.team_ids:
                continue
            if is_absent(op.id, s.date, s.start_hour, s.end_hour, absences):
                continue
            x[(op.id, i)] = model.NewBoolVar(f"x_{op.id}_{i}")

    def op_slot_vars(op_id, day):
        return [(i, x[(op_id, i)]) for i in slots_by_date.get(day, []) if (op_id, i) in x]

    # H1: max 1 turno/giorno; worked[op, giorno]
    worked = {}
    for op in operators:
        for d in dates:
            day_vars = [v for _, v in op_slot_vars(op.id, d)]
            w = model.NewBoolVar(f"w_{op.id}_{d}")
            if day_vars:
                model.AddAtMostOne(day_vars)
                model.AddMaxEquality(w, day_vars)
            else:
                model.Add(w == 0)
            worked[(op.id, d)] = w

    # settimane ISO nel periodo
    weeks = defaultdict(list)
    for d in dates:
        weeks[d.isocalendar()[:2]].append(d)

    for op in operators:
        cap_hours = op.weekly_hours + (op.max_overtime_hours if op.overtime_allowed else 0)
        for wdates in weeks.values():
            days_worked = sum(worked[(op.id, d)] for d in wdates)
            model.Add(days_worked <= op.max_days_per_week)                 # H3
            if len(wdates) == 7:                                            # H4: solo settimane piene
                model.Add(days_worked <= 7 - rules["min_rest_days_per_week"])
            hour_terms = []
            for d in wdates:
                for i, v in op_slot_vars(op.id, d):
                    s = catalog[i]
                    hour_terms.append((s.end_hour - s.start_hour) * v)
            if hour_terms:
                model.Add(sum(hour_terms) <= cap_hours)                     # H5

    # H6: riposo minimo tra turni di giorni consecutivi
    min_rest = rules["min_rest_hours_between_shifts"]
    for op in operators:
        for d in dates:
            nxt = d + timedelta(days=1)
            for i, v1 in op_slot_vars(op.id, d):
                for j, v2 in op_slot_vars(op.id, nxt):
                    if 24 - catalog[i].end_hour + catalog[j].start_hour < min_rest:
                        model.AddAtMostOne([v1, v2])

    # copertura con slack: il piano esce sempre, i buchi diventano Gap
    shortfall = {}
    for c in coverage:
        covering = []
        for op in operators:
            for i, v in op_slot_vars(op.id, c.date):
                s = catalog[i]
                if s.team_id == c.team_id and s.start_hour <= c.hour < s.end_hour:
                    covering.append(v)
        sf = model.NewIntVar(0, c.required, f"sf_{c.team_id}_{c.date}_{c.hour}")
        model.Add(sum(covering) + sf >= c.required)
        shortfall[(c.team_id, c.date, c.hour)] = sf

    model.Minimize(rules["weight_shortfall"] * sum(shortfall.values()))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = rules["solver_timeout_seconds"]
    solver.parameters.num_workers = 8
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return SolveResult(status="INFEASIBLE")

    assignments = sorted(
        (AssignmentData(op_id, catalog[i].team_id, catalog[i].date,
                        catalog[i].start_hour, catalog[i].end_hour)
         for (op_id, i), v in x.items() if solver.Value(v) == 1),
        key=lambda a: (a.date, a.team_id, a.start_hour, a.operator_id),
    )
    cov_by_key = {(c.team_id, c.date, c.hour): c for c in coverage}
    gaps = []
    for key, sf in shortfall.items():
        if solver.Value(sf) > 0:
            c = cov_by_key[key]
            gaps.append(Gap(c.team_id, c.date, c.hour, solver.Value(sf), 0, c.skill))
    return SolveResult(status=solver.StatusName(status), assignments=assignments, gaps=gaps)
```

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/test_solver_hard.py -v` → Expected: PASS (8 passed)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: CP-SAT solver core with hard constraints and coverage slack"
```

### Task 7: Copertura skill (bilinguismo)

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/engine.py` (sezione copertura + estrazione gap)
- Create: `backend/tests/test_solver_skill.py`

**Interfaces:**
- Consumes/Produces: firma `solve_plan` invariata; `Gap.missing_skill` ora valorizzato da variabile slack dedicata.

- [ ] **Step 1: Test failing**

`backend/tests/test_solver_skill.py`:
```python
from datetime import date

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)


def op(id, skills=()):
    return OperatorData(id, f"Op{id}", 40, 5, False, 0, tuple(skills), (1,))


def test_skill_requirement_satisfied():
    ops = [op(1, ["english"]), op(2)]
    catalog = [ShiftSlot(1, MON, 9, 17)]
    coverage = [CoverageData(1, MON, 9, required=2, required_skill=1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.gaps == []


def test_skill_gap_when_no_bilingual():
    ops = [op(1)]  # nessuna skill
    catalog = [ShiftSlot(1, MON, 9, 17)]
    coverage = [CoverageData(1, MON, 9, required=1, required_skill=1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1          # copertura numerica ok
    assert len(r.gaps) == 1
    assert r.gaps[0].missing == 0
    assert r.gaps[0].missing_skill == 1
    assert r.gaps[0].skill == "english"
```

Run: `python -m pytest tests/test_solver_skill.py -v` → Expected: FAIL (missing_skill sempre 0 → nessun gap nel secondo test)

- [ ] **Step 2: Implementa**

In `engine.py`, sostituisci il blocco "copertura con slack" con:
```python
    # copertura con slack (totale + skill): il piano esce sempre, i buchi diventano Gap
    shortfall = {}
    skill_shortfall = {}
    for c in coverage:
        covering, covering_skilled = [], []
        for op in operators:
            has_skill = c.skill in op.skills
            for i, v in op_slot_vars(op.id, c.date):
                s = catalog[i]
                if s.team_id == c.team_id and s.start_hour <= c.hour < s.end_hour:
                    covering.append(v)
                    if has_skill:
                        covering_skilled.append(v)
        key = (c.team_id, c.date, c.hour)
        sf = model.NewIntVar(0, c.required, f"sf_{c.team_id}_{c.date}_{c.hour}")
        model.Add(sum(covering) + sf >= c.required)
        shortfall[key] = sf
        if c.required_skill > 0:
            sfs = model.NewIntVar(0, c.required_skill, f"sfs_{c.team_id}_{c.date}_{c.hour}")
            model.Add(sum(covering_skilled) + sfs >= c.required_skill)
            skill_shortfall[key] = sfs
```

Aggiorna l'obiettivo:
```python
    total_slack = sum(shortfall.values()) + sum(skill_shortfall.values())
    model.Minimize(rules["weight_shortfall"] * total_slack)
```

Sostituisci l'estrazione dei gap:
```python
    gaps = []
    for key, c in cov_by_key.items():
        missing = solver.Value(shortfall[key])
        missing_skill = solver.Value(skill_shortfall[key]) if key in skill_shortfall else 0
        if missing > 0 or missing_skill > 0:
            gaps.append(Gap(c.team_id, c.date, c.hour, missing, missing_skill, c.skill))
```

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/test_solver_skill.py tests/test_solver_hard.py -v` → Expected: PASS (10 passed)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: skill coverage constraint with dedicated slack"
```

### Task 8: Vincoli soft — equità e stabilità

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/engine.py`
- Create: `backend/tests/test_solver_soft.py`

**Interfaces:**
- Produces: `SolveResult.soft_report = {"weekend_spread": int, "evening_spread": int, "start_changes": int}`.

- [ ] **Step 1: Test failing**

`backend/tests/test_solver_soft.py`:
```python
from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)
SAT = date(2026, 8, 8)
SUN = date(2026, 8, 9)


def op(id):
    return OperatorData(id, f"Op{id}", 40, 5, False, 0, (), (1,))


def test_weekend_fairness_spreads_load():
    ops = [op(1), op(2)]
    catalog = [ShiftSlot(1, SAT, 9, 17), ShiftSlot(1, SUN, 9, 17)]
    coverage = [CoverageData(1, SAT, 9, 1), CoverageData(1, SUN, 9, 1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    workers = sorted(a.operator_id for a in r.assignments)
    assert workers == [1, 2]           # un giorno di weekend a testa
    assert r.soft_report["weekend_spread"] == 0


def test_stability_prefers_same_start():
    tue = MON + timedelta(days=1)
    catalog = [
        ShiftSlot(1, MON, 8, 16), ShiftSlot(1, MON, 14, 22),
        ShiftSlot(1, tue, 8, 16), ShiftSlot(1, tue, 14, 22),
    ]
    # lun forzato a 8-16 (copertura ora 8); mar coperto da entrambi (ora 14)
    coverage = [CoverageData(1, MON, 8, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1)], [], coverage, catalog, DEFAULT_RULES)
    by_date = {a.date: a for a in r.assignments}
    assert by_date[MON].start_hour == 8
    assert by_date[tue].start_hour == 8   # stesso start, non 14
    assert r.soft_report["start_changes"] == 0
```

Run: `python -m pytest tests/test_solver_soft.py -v` → Expected: FAIL (`soft_report` vuoto / start 14 possibile)

- [ ] **Step 2: Implementa**

In `engine.py`, dopo il blocco copertura e prima di `model.Minimize`, aggiungi:
```python
    # --- soft: equità weekend e serali (spread max-min tra operatori) ---
    horizon_days = len(dates)
    weekend_dates = [d for d in dates if d.weekday() >= 5]
    evening_h = rules["evening_start_hour"]

    def spread_of(counts):
        mx = model.NewIntVar(0, horizon_days, "mx")
        mn = model.NewIntVar(0, horizon_days, "mn")
        model.AddMaxEquality(mx, counts)
        model.AddMinEquality(mn, counts)
        return mx - mn

    weekend_spread = 0
    evening_spread = 0
    if len(operators) >= 2:
        if weekend_dates:
            wk_counts = []
            for op in operators:
                cnt = model.NewIntVar(0, horizon_days, f"wk_{op.id}")
                model.Add(cnt == sum(worked[(op.id, d)] for d in weekend_dates))
                wk_counts.append(cnt)
            weekend_spread = spread_of(wk_counts)
        ev_counts = []
        has_evening = any(s.end_hour >= evening_h for s in catalog)
        if has_evening:
            for op in operators:
                terms = [v for (oid, i), v in x.items()
                         if oid == op.id and catalog[i].end_hour >= evening_h]
                cnt = model.NewIntVar(0, horizon_days, f"ev_{op.id}")
                model.Add(cnt == sum(terms))  # sum([]) == 0
                ev_counts.append(cnt)
            evening_spread = spread_of(ev_counts)

    # --- soft: stabilità orario di inizio tra giorni consecutivi lavorati ---
    start_changes = []
    start_var = {}
    for op in operators:
        for d in dates:
            sv = model.NewIntVar(-1, 23, f"start_{op.id}_{d}")
            expr = sum(catalog[i].start_hour * v for i, v in op_slot_vars(op.id, d))
            model.Add(sv == expr - (1 - worked[(op.id, d)]))
            start_var[(op.id, d)] = sv
    for op in operators:
        for d in dates:
            nxt = d + timedelta(days=1)
            if (op.id, nxt) not in start_var:
                continue
            both = model.NewBoolVar(f"both_{op.id}_{d}")
            model.AddBoolAnd([worked[(op.id, d)], worked[(op.id, nxt)]]).OnlyEnforceIf(both)
            model.AddBoolOr([worked[(op.id, d)].Not(), worked[(op.id, nxt)].Not()]).OnlyEnforceIf(both.Not())
            same = model.NewBoolVar(f"same_{op.id}_{d}")
            model.Add(start_var[(op.id, d)] == start_var[(op.id, nxt)]).OnlyEnforceIf(same)
            model.Add(start_var[(op.id, d)] != start_var[(op.id, nxt)]).OnlyEnforceIf(same.Not())
            chg = model.NewBoolVar(f"chg_{op.id}_{d}")
            model.Add(chg >= both - same)
            start_changes.append(chg)
```

Sostituisci `model.Minimize(...)` con:
```python
    model.Minimize(
        rules["weight_shortfall"] * total_slack
        + rules["weight_fairness"] * (weekend_spread + evening_spread)
        + rules["weight_stability"] * sum(start_changes)
    )
```

Dopo l'estrazione dei gap, prima del `return`, aggiungi:
```python
    soft_report = {
        "weekend_spread": solver.Value(weekend_spread) if weekend_dates and len(operators) >= 2 else 0,
        "evening_spread": solver.Value(evening_spread) if not isinstance(evening_spread, int) else 0,
        "start_changes": sum(solver.Value(c) for c in start_changes),
    }
    return SolveResult(status=solver.StatusName(status), assignments=assignments,
                       gaps=gaps, soft_report=soft_report)
```

Nota per l'implementatore: `weekend_spread`/`evening_spread` sono `0` (int) oppure espressioni CP-SAT; `solver.Value(0)` non è valido, da cui i guard `isinstance`/`weekend_dates`.

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/ -v` → Expected: PASS (tutti, inclusi i precedenti)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: soft constraints for fairness and shift-start stability"
```

### Task 9: Diagnostica gap + validazione edit manuale

**Modello:** opus

**Files:**
- Create: `backend/app/solver/diagnostics.py`, `backend/app/solver/validate.py`, `backend/tests/test_diagnostics.py`, `backend/tests/test_validate.py`

**Interfaces:**
- Consumes: dataclass e `is_absent` da `engine.py`
- Produces:
  ```python
  # diagnostics.py — perché un gap esiste, per ogni operatore
  def diagnose_gaps(gaps, assignments, operators, absences, rules) -> list[dict]
  # ogni dict: {"type": "COVERAGE_GAP", "team_id", "date" (iso str), "hour",
  #             "missing", "missing_skill", "skill",
  #             "reasons": [{"operator_id", "name", "reason"}]}
  # reason ∈ {"missing_skill", "not_eligible", "absent", "already_covering",
  #           "assigned_other_team", "already_assigned_today",
  #           "week_days_limit", "week_hours_limit", "available_tradeoff"}

  def soft_alerts(assignments, operators, soft_report, rules) -> list[dict]
  # alert SOFT_VIOLATION quando i soft sono stati sacrificati ("chi e quanto"):
  # {"type": "SOFT_VIOLATION", "kind": "weekend_fairness"|"evening_fairness",
  #  "spread": int, "counts": [{"operator_id", "name", "count"}]}
  # oppure {"type": "SOFT_VIOLATION", "kind": "stability", "changes": int}

  # validate.py — validazione hard di assignments (post edit manuale)
  def validate_assignments(assignments, operators, absences, coverage, rules) -> dict
  # {"violations": [{"code", "operator_id", "date", "detail"}], "gaps": [dict come Gap]}
  # code ∈ {"double_booking", "not_eligible", "absence_conflict",
  #         "week_days_limit", "week_hours_limit", "rest_violation"}
  ```

- [ ] **Step 1: Test failing**

`backend/tests/test_diagnostics.py`:
```python
from datetime import date

from app.rules import DEFAULT_RULES
from app.solver.diagnostics import diagnose_gaps
from app.solver.engine import AbsenceData, AssignmentData, Gap, OperatorData

MON = date(2026, 8, 3)


def op(id, name, teams=(1,), skills=()):
    return OperatorData(id, name, 40, 5, False, 0, tuple(skills), tuple(teams))


def test_absent_reason():
    gap = Gap(1, MON, 9, 1, 0, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna")], [AbsenceData(1, MON, MON)], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "absent"
    assert out[0]["type"] == "COVERAGE_GAP"


def test_not_eligible_reason():
    gap = Gap(1, MON, 9, 1, 0, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna", teams=(2,))], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "not_eligible"


def test_week_days_limit_reason():
    gap = Gap(1, date(2026, 8, 8), 9, 1, 0, "english")
    assignments = [AssignmentData(1, 1, date(2026, 8, 3 + i), 9, 17) for i in range(5)]
    out = diagnose_gaps([gap], assignments, [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "week_days_limit"


def test_missing_skill_reason():
    gap = Gap(1, MON, 9, 0, 1, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "missing_skill"


def test_soft_alerts_weekend():
    from app.solver.diagnostics import soft_alerts
    assignments = [AssignmentData(1, 1, date(2026, 8, 8), 9, 17),
                   AssignmentData(1, 1, date(2026, 8, 9), 9, 17)]
    ops = [op(1, "Anna"), op(2, "Luca")]
    report = {"weekend_spread": 2, "evening_spread": 0, "start_changes": 0}
    out = soft_alerts(assignments, ops, report, DEFAULT_RULES)
    assert out[0]["type"] == "SOFT_VIOLATION" and out[0]["kind"] == "weekend_fairness"
    assert out[0]["counts"][0] == {"operator_id": 1, "name": "Anna", "count": 2}
```

`backend/tests/test_validate.py`:
```python
from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, OperatorData
from app.solver.validate import validate_assignments

MON = date(2026, 8, 3)


def op(id=1, teams=(1,), skills=()):
    return OperatorData(id, f"Op{id}", 40, 5, False, 0, tuple(skills), tuple(teams))


def test_double_booking():
    assignments = [AssignmentData(1, 1, MON, 9, 13), AssignmentData(1, 1, MON, 14, 18)]
    out = validate_assignments(assignments, [op()], [], [], DEFAULT_RULES)
    assert any(v["code"] == "double_booking" for v in out["violations"])


def test_absence_conflict():
    assignments = [AssignmentData(1, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [AbsenceData(1, MON, MON)], [], DEFAULT_RULES)
    assert any(v["code"] == "absence_conflict" for v in out["violations"])


def test_rest_violation():
    tue = MON + timedelta(days=1)
    assignments = [AssignmentData(1, 1, MON, 15, 23), AssignmentData(1, 1, tue, 7, 11)]
    out = validate_assignments(assignments, [op()], [], [], DEFAULT_RULES)
    assert any(v["code"] == "rest_violation" for v in out["violations"])


def test_gap_detection_with_skill():
    coverage = [CoverageData(1, MON, 9, required=1, required_skill=1)]
    assignments = [AssignmentData(1, 1, MON, 9, 17)]  # op senza english
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert out["gaps"][0]["missing"] == 0
    assert out["gaps"][0]["missing_skill"] == 1


def test_clean_plan_no_findings():
    coverage = [CoverageData(1, MON, 9, required=1)]
    assignments = [AssignmentData(1, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert out == {"violations": [], "gaps": []}
```

Run: `python -m pytest tests/test_diagnostics.py tests/test_validate.py -v` → Expected: FAIL (import error)

- [ ] **Step 2: Implementa diagnostics.py**

`backend/app/solver/diagnostics.py`:
```python
from collections import defaultdict

from app.solver.engine import is_absent


def diagnose_gaps(gaps, assignments, operators, absences, rules) -> list[dict]:
    by_op_date = defaultdict(list)
    for a in assignments:
        by_op_date[(a.operator_id, a.date)].append(a)
    out = []
    for g in gaps:
        reasons = [
            {"operator_id": op.id, "name": op.name,
             "reason": _reason(op, g, by_op_date, absences, rules)}
            for op in operators
        ]
        out.append({
            "type": "COVERAGE_GAP",
            "team_id": g.team_id,
            "date": g.date.isoformat(),
            "hour": g.hour,
            "missing": g.missing,
            "missing_skill": g.missing_skill,
            "skill": g.skill,
            "reasons": reasons,
        })
    return out


def _reason(op, gap, by_op_date, absences, rules) -> str:
    if gap.missing == 0 and gap.missing_skill > 0 and gap.skill not in op.skills:
        return "missing_skill"
    if gap.team_id not in op.team_ids:
        return "not_eligible"
    if is_absent(op.id, gap.date, gap.hour, gap.hour + 1, absences):
        return "absent"
    todays = by_op_date.get((op.id, gap.date), [])
    for a in todays:
        if a.start_hour <= gap.hour < a.end_hour:
            return "already_covering" if a.team_id == gap.team_id else "assigned_other_team"
    if todays:
        return "already_assigned_today"
    week = gap.date.isocalendar()[:2]
    week_assignments = [
        a for (oid, d), lst in by_op_date.items()
        if oid == op.id and d.isocalendar()[:2] == week
        for a in lst
    ]
    if len({a.date for a in week_assignments}) >= op.max_days_per_week:
        return "week_days_limit"
    hours = sum(a.end_hour - a.start_hour for a in week_assignments)
    cap = op.weekly_hours + (op.max_overtime_hours if op.overtime_allowed else 0)
    if hours + min(rules["shift_durations"]) > cap:
        return "week_hours_limit"
    return "available_tradeoff"


def soft_alerts(assignments, operators, soft_report, rules) -> list[dict]:
    if not soft_report:
        return []
    weekend_counts: dict[int, int] = defaultdict(int)
    evening_counts: dict[int, int] = defaultdict(int)
    for a in assignments:
        if a.date.weekday() >= 5:
            weekend_counts[a.operator_id] += 1
        if a.end_hour >= rules["evening_start_hour"]:
            evening_counts[a.operator_id] += 1
    names = {o.id: o.name for o in operators}

    def detail(counts):
        return [{"operator_id": oid, "name": names.get(oid, str(oid)), "count": c}
                for oid, c in sorted(counts.items(), key=lambda kv: -kv[1])]

    alerts = []
    if soft_report.get("weekend_spread", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "weekend_fairness",
                       "spread": soft_report["weekend_spread"], "counts": detail(weekend_counts)})
    if soft_report.get("evening_spread", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "evening_fairness",
                       "spread": soft_report["evening_spread"], "counts": detail(evening_counts)})
    if soft_report.get("start_changes", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "stability",
                       "changes": soft_report["start_changes"]})
    return alerts
```

- [ ] **Step 3: Implementa validate.py**

`backend/app/solver/validate.py`:
```python
from collections import defaultdict
from datetime import timedelta

from app.solver.engine import is_absent


def validate_assignments(assignments, operators, absences, coverage, rules) -> dict:
    violations = []
    ops = {o.id: o for o in operators}
    by_op_date = defaultdict(list)
    for a in assignments:
        by_op_date[(a.operator_id, a.date)].append(a)

    for (oid, d), lst in by_op_date.items():
        if len(lst) > 1:
            violations.append({"code": "double_booking", "operator_id": oid,
                               "date": d.isoformat(), "detail": f"{len(lst)} turni nello stesso giorno"})

    for a in assignments:
        op = ops[a.operator_id]
        if a.team_id not in op.team_ids:
            violations.append({"code": "not_eligible", "operator_id": op.id,
                               "date": a.date.isoformat(), "detail": f"team {a.team_id} non abilitato"})
        if is_absent(op.id, a.date, a.start_hour, a.end_hour, absences):
            violations.append({"code": "absence_conflict", "operator_id": op.id,
                               "date": a.date.isoformat(), "detail": "turno in periodo di assenza"})

    # limiti settimanali
    by_op_week = defaultdict(list)
    for a in assignments:
        by_op_week[(a.operator_id, a.date.isocalendar()[:2])].append(a)
    for (oid, week), lst in by_op_week.items():
        op = ops[oid]
        days = {a.date for a in lst}
        if len(days) > op.max_days_per_week:
            violations.append({"code": "week_days_limit", "operator_id": oid,
                               "date": min(days).isoformat(),
                               "detail": f"{len(days)} giorni > max {op.max_days_per_week}"})
        hours = sum(a.end_hour - a.start_hour for a in lst)
        cap = op.weekly_hours + (op.max_overtime_hours if op.overtime_allowed else 0)
        if hours > cap:
            violations.append({"code": "week_hours_limit", "operator_id": oid,
                               "date": min(days).isoformat(),
                               "detail": f"{hours}h > cap {cap}h"})

    # riposo tra turni consecutivi
    min_rest = rules["min_rest_hours_between_shifts"]
    by_op = defaultdict(list)
    for a in assignments:
        by_op[a.operator_id].append(a)
    for oid, lst in by_op.items():
        lst.sort(key=lambda a: (a.date, a.start_hour))
        for prev, cur in zip(lst, lst[1:]):
            if cur.date == prev.date + timedelta(days=1):
                if 24 - prev.end_hour + cur.start_hour < min_rest:
                    violations.append({"code": "rest_violation", "operator_id": oid,
                                       "date": cur.date.isoformat(),
                                       "detail": f"riposo {24 - prev.end_hour + cur.start_hour}h < {min_rest}h"})

    # buchi copertura
    gaps = []
    for c in coverage:
        assigned = [a for a in assignments
                    if a.team_id == c.team_id and a.date == c.date
                    and a.start_hour <= c.hour < a.end_hour]
        skilled = [a for a in assigned if c.skill in ops[a.operator_id].skills]
        missing = max(0, c.required - len(assigned))
        missing_skill = max(0, c.required_skill - len(skilled))
        if missing or missing_skill:
            gaps.append({"team_id": c.team_id, "date": c.date.isoformat(), "hour": c.hour,
                         "missing": missing, "missing_skill": missing_skill, "skill": c.skill})

    return {"violations": violations, "gaps": gaps}
```

- [ ] **Step 4: Run test**

Run: `python -m pytest tests/test_diagnostics.py tests/test_validate.py -v` → Expected: PASS (10 passed)

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: gap diagnostics and manual-edit validation"
```

### Task 10: API piani — create / run / get / edit / validate

**Modello:** sonnet

**Files:**
- Create: `backend/app/routers/plans.py`, `backend/tests/test_plans_api.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Consumes: `generate_catalog`, `solve_plan`, `diagnose_gaps`, `validate_assignments`, modelli/schemi
- Produces:
  - `POST /api/plans` (PlanIn → PlanOut, rules = `{**DEFAULT_RULES, **data.rules}`)
  - `GET /api/plans` (list PlanOut), `GET /api/plans/{id}` → `{"plan": PlanOut, "assignments": [AssignmentOut]}`
  - `DELETE /api/plans/{id}` (204, cancella anche assignments)
  - `POST /api/plans/{id}/run` → `{"status", "assignments": int, "alerts": [...], "soft_report": {...}}`
  - `PUT /api/plans/{id}/assignments` (body `list[AssignmentIn]`, sostituzione integrale) → ritorna risultato validazione
  - `POST /api/plans/{id}/validate` → `{"violations": [...], "gaps": [...]}`

- [ ] **Step 1: Test failing**

`backend/tests/test_plans_api.py`:
```python
def seed(client):
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 17]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "weekly_hours": 40, "skills": ["english"],
        "team_ids": [team_id]}).json()["id"]
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1})
    return team_id, op_id


def make_plan(client, team_id):
    return client.post("/api/plans", json={
        "name": "W32", "team_ids": [team_id],
        "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()


def test_create_plan_merges_default_rules(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    assert plan["status"] == "draft"
    assert plan["rules"]["max_days_per_week"] == 5


def test_run_plan_generates_assignments(client):
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    res = client.post(f"/api/plans/{plan['id']}/run").json()
    assert res["assignments"] == 1
    assert res["alerts"] == []
    detail = client.get(f"/api/plans/{plan['id']}").json()
    assert detail["plan"]["status"] == "solved"
    assert detail["assignments"][0]["operator_id"] == op_id


def test_run_plan_reports_gap_alert(client):
    team_id, op_id = seed(client)
    client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-03"})
    plan = make_plan(client, team_id)
    res = client.post(f"/api/plans/{plan['id']}/run").json()
    assert res["assignments"] == 0
    assert res["alerts"][0]["type"] == "COVERAGE_GAP"
    assert res["alerts"][0]["reasons"][0]["reason"] == "absent"


def test_manual_edit_validation(client):
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    bad = [
        {"operator_id": op_id, "team_id": team_id, "date": "2026-08-03", "start_hour": 9, "end_hour": 13},
        {"operator_id": op_id, "team_id": team_id, "date": "2026-08-03", "start_hour": 14, "end_hour": 18},
    ]
    res = client.put(f"/api/plans/{plan['id']}/assignments", json=bad).json()
    assert any(v["code"] == "double_booking" for v in res["violations"])


def test_delete_plan(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    assert client.delete(f"/api/plans/{plan['id']}").status_code == 204
    assert client.get("/api/plans").json() == []
```

Run: `python -m pytest tests/test_plans_api.py -v` → Expected: FAIL (404)

- [ ] **Step 2: Implementa router**

`backend/app/routers/plans.py`:
```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Absence, Assignment, CoverageRequirement, Operator, Plan, Team
from app.rules import DEFAULT_RULES
from app.schemas import AssignmentIn, AssignmentOut, PlanIn, PlanOut
from app.solver.catalog import generate_catalog
from app.solver.diagnostics import diagnose_gaps, soft_alerts
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, OperatorData, solve_plan
from app.solver.validate import validate_assignments

router = APIRouter(prefix="/api/plans", tags=["plans"])


def get_plan_or_404(db: Session, plan_id: int) -> Plan:
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(404, "Piano non trovato")
    return plan


def load_solver_inputs(db: Session, plan: Plan):
    teams = db.query(Team).filter(Team.id.in_(plan.team_ids)).all()
    operators = [
        OperatorData(o.id, o.name, o.weekly_hours, o.max_days_per_week,
                     o.overtime_allowed, o.max_overtime_hours,
                     tuple(o.skills), tuple(o.team_ids))
        for o in db.query(Operator).all()
        if set(o.team_ids) & set(plan.team_ids)
    ]
    absences = [AbsenceData(a.operator_id, a.start_date, a.end_date, a.start_hour, a.end_hour)
                for a in db.query(Absence).all()]
    coverage = [CoverageData(c.team_id, c.date, c.hour, c.required, c.required_skill, c.skill)
                for c in db.query(CoverageRequirement).filter(
                    CoverageRequirement.team_id.in_(plan.team_ids),
                    CoverageRequirement.date >= plan.start_date,
                    CoverageRequirement.date <= plan.end_date).all()]
    return teams, operators, absences, coverage


def db_assignments_as_data(db: Session, plan_id: int) -> list[AssignmentData]:
    return [AssignmentData(a.operator_id, a.team_id, a.date, a.start_hour, a.end_hour)
            for a in db.query(Assignment).filter_by(plan_id=plan_id).all()]


def run_validation(db: Session, plan: Plan) -> dict:
    _, operators, absences, coverage = load_solver_inputs(db, plan)
    return validate_assignments(db_assignments_as_data(db, plan.id),
                                operators, absences, coverage, plan.rules)


@router.post("", response_model=PlanOut)
def create_plan(data: PlanIn, db: Session = Depends(get_db)):
    plan = Plan(name=data.name, team_ids=data.team_ids, start_date=data.start_date,
                end_date=data.end_date, rules={**DEFAULT_RULES, **data.rules})
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


@router.get("", response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db)):
    return db.query(Plan).order_by(Plan.created_at.desc()).all()


@router.get("/{plan_id}")
def get_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    rows = db.query(Assignment).filter_by(plan_id=plan_id).order_by(
        Assignment.date, Assignment.start_hour).all()
    return {"plan": PlanOut.model_validate(plan),
            "assignments": [AssignmentOut.model_validate(a) for a in rows]}


@router.delete("/{plan_id}", status_code=204)
def delete_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    db.query(Assignment).filter_by(plan_id=plan_id).delete()
    db.delete(plan)
    db.commit()


@router.post("/{plan_id}/run")
def run_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    teams, operators, absences, coverage = load_solver_inputs(db, plan)
    catalog = generate_catalog(teams, plan.start_date, plan.end_date,
                               plan.rules["shift_durations"])
    result = solve_plan(operators, absences, coverage, catalog, plan.rules)
    db.query(Assignment).filter_by(plan_id=plan.id).delete()
    for a in result.assignments:
        db.add(Assignment(plan_id=plan.id, operator_id=a.operator_id, team_id=a.team_id,
                          date=a.date, start_hour=a.start_hour, end_hour=a.end_hour))
    plan.alerts = (diagnose_gaps(result.gaps, result.assignments, operators, absences, plan.rules)
                   + soft_alerts(result.assignments, operators, result.soft_report, plan.rules))
    plan.soft_report = result.soft_report
    plan.status = "solved"
    db.commit()
    return {"status": result.status, "assignments": len(result.assignments),
            "alerts": plan.alerts, "soft_report": plan.soft_report}


@router.put("/{plan_id}/assignments")
def replace_assignments(plan_id: int, data: list[AssignmentIn], db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    db.query(Assignment).filter_by(plan_id=plan.id).delete()
    for item in data:
        db.add(Assignment(plan_id=plan.id, **item.model_dump()))
    db.commit()
    return run_validation(db, plan)


@router.post("/{plan_id}/validate")
def validate_plan(plan_id: int, db: Session = Depends(get_db)):
    return run_validation(db, get_plan_or_404(db, plan_id))
```

In `backend/app/main.py` aggiungi `plans` all'import e `app.include_router(plans.router)`.

- [ ] **Step 3: Run test**

Run: `python -m pytest tests/ -v` → Expected: PASS (tutta la suite backend)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: plans API with solver run, manual edit and validation"
```

---

## Fase 2 — Frontend

### Task 11: Scaffold frontend + API client + layout

**Modello:** sonnet

**Files:**
- Create: `frontend/` (Vite react-ts), `frontend/src/api/client.ts`, `frontend/src/App.tsx`, `frontend/src/main.tsx`, pagine placeholder vuote per le route

**Interfaces:**
- Produces: `api<T>(path, opts)` fetch helper; tipi TS `Team, Operator, Absence, Coverage, Plan, PlanDetail, Assignment, GapAlert, ValidationResult`; layout con nav + `<Outlet/>` + slot ChatPanel.

- [ ] **Step 1: Scaffold**

Da root:
```bash
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install && npm install react-router-dom && \
npm install -D tailwindcss@3 postcss autoprefixer vitest && npx tailwindcss init -p
```
`tailwind.config.js`: `content: ["./index.html", "./src/**/*.{ts,tsx}"]`.
`src/index.css`: sostituisci tutto con le tre direttive `@tailwind base; @tailwind components; @tailwind utilities;`.
In `package.json` scripts aggiungi `"test": "vitest run"`.

- [ ] **Step 2: API client e tipi**

`frontend/src/api/client.ts`:
```typescript
const API = "http://localhost:8000/api";

export async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.status === 204 ? (undefined as T) : res.json();
}

export interface Team {
  id: number;
  name: string;
  service_hours: Record<string, [number, number] | null>;
}

export interface Operator {
  id: number;
  name: string;
  weekly_hours: number;
  max_days_per_week: number;
  overtime_allowed: boolean;
  max_overtime_hours: number;
  skills: string[];
  team_ids: number[];
}

export interface Absence {
  id: number;
  operator_id: number;
  type: string;
  start_date: string;
  end_date: string;
  start_hour: number | null;
  end_hour: number | null;
}

export interface Coverage {
  id: number;
  team_id: number;
  date: string;
  hour: number;
  required: number;
  required_skill: number;
  skill: string;
}

export interface GapAlert {
  type: "COVERAGE_GAP";
  team_id: number;
  date: string;
  hour: number;
  missing: number;
  missing_skill: number;
  skill: string;
  reasons: { operator_id: number; name: string; reason: string }[];
}

export interface SoftAlert {
  type: "SOFT_VIOLATION";
  kind: string;
  spread?: number;
  changes?: number;
  counts?: { operator_id: number; name: string; count: number }[];
}

export type PlanAlert = GapAlert | SoftAlert;

export interface Plan {
  id: number;
  name: string;
  team_ids: number[];
  start_date: string;
  end_date: string;
  status: string;
  rules: Record<string, unknown>;
  alerts: PlanAlert[];
  soft_report: Record<string, number>;
}

export interface Assignment {
  id?: number;
  operator_id: number;
  team_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
}

export interface PlanDetail {
  plan: Plan;
  assignments: Assignment[];
}

export interface ValidationResult {
  violations: { code: string; operator_id: number; date: string; detail: string }[];
  gaps: { team_id: number; date: string; hour: number; missing: number; missing_skill: number; skill: string }[];
}
```

- [ ] **Step 3: Layout e router**

`frontend/src/App.tsx`:
```tsx
import { NavLink, Outlet } from "react-router-dom";

const links = [
  ["/", "Dashboard"],
  ["/teams", "Team"],
  ["/operators", "Operatori"],
  ["/absences", "Assenze"],
  ["/coverage", "Coperture"],
  ["/settings", "Impostazioni"],
] as const;

export default function App() {
  return (
    <div className="flex h-screen text-sm">
      <nav className="w-48 shrink-0 border-r bg-gray-50 p-4 space-y-1">
        <h1 className="font-bold mb-4">Workforce</h1>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === "/"}
            className={({ isActive }) =>
              `block rounded px-2 py-1 ${isActive ? "bg-blue-600 text-white" : "hover:bg-gray-200"}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>
      <aside id="chat-slot" className="w-80 shrink-0 border-l" />
    </div>
  );
}
```

`frontend/src/main.tsx`:
```tsx
import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import Dashboard from "./pages/Dashboard";
import PlanDetailPage from "./pages/PlanDetail";
import Teams from "./pages/Teams";
import Operators from "./pages/Operators";
import Absences from "./pages/Absences";
import CoveragePage from "./pages/Coverage";
import Settings from "./pages/Settings";
import "./index.css";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "plans/:id", element: <PlanDetailPage /> },
      { path: "teams", element: <Teams /> },
      { path: "operators", element: <Operators /> },
      { path: "absences", element: <Absences /> },
      { path: "coverage", element: <CoveragePage /> },
      { path: "settings", element: <Settings /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
```

Crea le pagine placeholder (una per file, stesso pattern):
```tsx
// frontend/src/pages/Dashboard.tsx — e analoghe PlanDetail, Teams, Operators, Absences, Coverage, Settings
export default function Dashboard() {
  return <h2 className="text-lg font-semibold">Dashboard</h2>;
}
```
(`PlanDetail.tsx` esporta `PlanDetailPage`, `Coverage.tsx` esporta `CoveragePage`.)

- [ ] **Step 4: Verifica build**

Run (da `frontend/`): `npm run build`
Expected: build ok senza errori TS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: frontend scaffold with router, layout and API client"
```

### Task 12: Pagine anagrafiche — Team, Operatori, Assenze

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/pages/Teams.tsx`, `frontend/src/pages/Operators.tsx`, `frontend/src/pages/Absences.tsx`

**Interfaces:**
- Consumes: `api`, tipi da `client.ts`, endpoint CRUD Task 3
- Produces: pagine CRUD complete (lista + form crea/modifica + elimina). Orari servizio team: input testo per giorno formato `"7-21"`, vuoto = chiuso.

- [ ] **Step 1: Implementa Teams.tsx**

```tsx
import { useEffect, useState } from "react";
import { api, Team } from "../api/client";

const DAYS: [string, string][] = [
  ["mon", "Lun"], ["tue", "Mar"], ["wed", "Mer"], ["thu", "Gio"],
  ["fri", "Ven"], ["sat", "Sab"], ["sun", "Dom"],
];

const emptyHours = () => Object.fromEntries(DAYS.map(([k]) => [k, ""]));

function parseHours(text: Record<string, string>) {
  const out: Record<string, [number, number] | null> = {};
  for (const [k, v] of Object.entries(text)) {
    const m = v.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    out[k] = m ? [Number(m[1]), Number(m[2])] : null;
  }
  return out;
}

export default function Teams() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState<Record<string, string>>(emptyHours());
  const [editingId, setEditingId] = useState<number | null>(null);

  const load = () => api<Team[]>("/teams").then(setTeams);
  useEffect(() => { load(); }, []);

  const save = async () => {
    const body = JSON.stringify({ name, service_hours: parseHours(hours) });
    if (editingId) await api(`/teams/${editingId}`, { method: "PUT", body });
    else await api("/teams", { method: "POST", body });
    setName(""); setHours(emptyHours()); setEditingId(null); load();
  };

  const edit = (t: Team) => {
    setEditingId(t.id); setName(t.name);
    setHours(Object.fromEntries(DAYS.map(([k]) =>
      [k, t.service_hours[k] ? `${t.service_hours[k]![0]}-${t.service_hours[k]![1]}` : ""])));
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Team</h2>
      <div className="rounded border p-4 space-y-2 max-w-xl">
        <input className="border rounded px-2 py-1 w-full" placeholder="Nome team"
          value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-7 gap-1">
          {DAYS.map(([k, label]) => (
            <label key={k} className="text-xs text-center">
              {label}
              <input className="border rounded px-1 py-0.5 w-full" placeholder="7-21"
                value={hours[k]} onChange={(e) => setHours({ ...hours, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save} disabled={!name}>
          {editingId ? "Aggiorna" : "Crea"}
        </button>
      </div>
      <table className="w-full max-w-xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Orari</th><th /></tr></thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className="border-b">
              <td className="py-1">{t.name}</td>
              <td className="text-xs">
                {DAYS.filter(([k]) => t.service_hours[k]).map(([k, l]) =>
                  `${l} ${t.service_hours[k]![0]}-${t.service_hours[k]![1]}`).join(", ") || "—"}
              </td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => edit(t)}>Modifica</button>
                <button className="text-red-600"
                  onClick={() => api(`/teams/${t.id}`, { method: "DELETE" }).then(load)}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Implementa Operators.tsx**

```tsx
import { useEffect, useState } from "react";
import { api, Operator, Team } from "../api/client";

const empty = { name: "", weekly_hours: 40, max_days_per_week: 5,
  overtime_allowed: false, max_overtime_hours: 0, skills: "", team_ids: [] as number[] };

export default function Operators() {
  const [operators, setOperators] = useState<Operator[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);

  const load = () => api<Operator[]>("/operators").then(setOperators);
  useEffect(() => { load(); api<Team[]>("/teams").then(setTeams); }, []);

  const save = async () => {
    const body = JSON.stringify({
      ...form,
      skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
    });
    if (editingId) await api(`/operators/${editingId}`, { method: "PUT", body });
    else await api("/operators", { method: "POST", body });
    setForm(empty); setEditingId(null); load();
  };

  const edit = (o: Operator) => {
    setEditingId(o.id);
    setForm({ ...o, skills: o.skills.join(", ") });
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({ ...f, team_ids: f.team_ids.includes(id)
      ? f.team_ids.filter((t) => t !== id) : [...f.team_ids, id] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Operatori</h2>
      <div className="rounded border p-4 space-y-2 max-w-xl">
        <input className="border rounded px-2 py-1 w-full" placeholder="Nome"
          value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="flex gap-2 items-center flex-wrap">
          <label>Ore/sett <input type="number" className="border rounded px-2 py-1 w-16"
            value={form.weekly_hours}
            onChange={(e) => setForm({ ...form, weekly_hours: Number(e.target.value) })} /></label>
          <label>Max giorni <input type="number" className="border rounded px-2 py-1 w-14"
            value={form.max_days_per_week}
            onChange={(e) => setForm({ ...form, max_days_per_week: Number(e.target.value) })} /></label>
          <label><input type="checkbox" checked={form.overtime_allowed}
            onChange={(e) => setForm({ ...form, overtime_allowed: e.target.checked })} /> Straordinario</label>
          {form.overtime_allowed && (
            <label>Max extra <input type="number" className="border rounded px-2 py-1 w-14"
              value={form.max_overtime_hours}
              onChange={(e) => setForm({ ...form, max_overtime_hours: Number(e.target.value) })} /></label>
          )}
        </div>
        <input className="border rounded px-2 py-1 w-full" placeholder="Skill (es. english)"
          value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
        <div className="flex gap-3 flex-wrap">
          {teams.map((t) => (
            <label key={t.id}><input type="checkbox" checked={form.team_ids.includes(t.id)}
              onChange={() => toggleTeam(t.id)} /> {t.name}</label>
          ))}
        </div>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save} disabled={!form.name}>
          {editingId ? "Aggiorna" : "Crea"}
        </button>
      </div>
      <table className="w-full max-w-2xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Ore</th><th>Skill</th><th>Team</th><th /></tr></thead>
        <tbody>
          {operators.map((o) => (
            <tr key={o.id} className="border-b">
              <td className="py-1">{o.name}</td>
              <td>{o.weekly_hours}h{o.overtime_allowed ? ` +${o.max_overtime_hours}` : ""}</td>
              <td>{o.skills.join(", ") || "—"}</td>
              <td>{o.team_ids.map((id) => teams.find((t) => t.id === id)?.name).join(", ")}</td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => edit(o)}>Modifica</button>
                <button className="text-red-600"
                  onClick={() => api(`/operators/${o.id}`, { method: "DELETE" }).then(load)}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 3: Implementa Absences.tsx**

```tsx
import { useEffect, useState } from "react";
import { api, Absence, Operator } from "../api/client";

const TYPES: [string, string][] = [["vacation", "Ferie"], ["permit", "Permesso"], ["sick", "Malattia"]];
const empty = { operator_id: 0, type: "vacation", start_date: "", end_date: "" };

export default function Absences() {
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [form, setForm] = useState(empty);

  const load = () => api<Absence[]>("/absences").then(setAbsences);
  useEffect(() => { load(); api<Operator[]>("/operators").then(setOperators); }, []);

  const save = async () => {
    await api("/absences", { method: "POST", body: JSON.stringify(form) });
    setForm(empty); load();
  };

  const opName = (id: number) => operators.find((o) => o.id === id)?.name ?? id;
  const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Assenze</h2>
      <div className="rounded border p-4 flex gap-2 items-end flex-wrap max-w-2xl">
        <select className="border rounded px-2 py-1" value={form.operator_id}
          onChange={(e) => setForm({ ...form, operator_id: Number(e.target.value) })}>
          <option value={0}>Operatore…</option>
          {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <select className="border rounded px-2 py-1" value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}>
          {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input type="date" className="border rounded px-2 py-1" value={form.start_date}
          onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        <input type="date" className="border rounded px-2 py-1" value={form.end_date}
          onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save}
          disabled={!form.operator_id || !form.start_date || !form.end_date}>Aggiungi</button>
      </div>
      <table className="w-full max-w-2xl text-left">
        <thead><tr className="border-b"><th>Operatore</th><th>Tipo</th><th>Dal</th><th>Al</th><th /></tr></thead>
        <tbody>
          {absences.map((a) => (
            <tr key={a.id} className="border-b">
              <td className="py-1">{opName(a.operator_id)}</td>
              <td>{typeLabel(a.type)}</td>
              <td>{a.start_date}</td>
              <td>{a.end_date}</td>
              <td className="text-right">
                <button className="text-red-600"
                  onClick={() => api(`/absences/${a.id}`, { method: "DELETE" }).then(load)}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 4: Verifica**

Run: `npm run build` → Expected: ok. Verifica manuale: backend attivo (`uvicorn app.main:app --reload` da `backend/`), `npm run dev`, crea un team con orari, un operatore con skill english, un'assenza.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: teams, operators, absences admin pages"
```

### Task 13: Pagina coperture + import CSV

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/pages/Coverage.tsx`

**Interfaces:**
- Consumes: `/api/coverage` GET/POST/DELETE, `/api/coverage/import` (Task 4)
- Produces: form bulk (team, range date, giorni settimana, range ore, richiesti, richiesti bilingue → un POST per combinazione data×ora), tabella righe esistenti filtrata per team, upload CSV con esito.

- [ ] **Step 1: Implementa Coverage.tsx**

```tsx
import { useEffect, useState } from "react";
import { api, Coverage, Team } from "../api/client";

const DAYS: [number, string][] = [[0, "Lun"], [1, "Mar"], [2, "Mer"], [3, "Gio"],
  [4, "Ven"], [5, "Sab"], [6, "Dom"]];

function datesBetween(from: string, to: string, weekdays: number[]): string[] {
  const out: string[] = [];
  const d = new Date(from);
  const end = new Date(to);
  while (d <= end) {
    const wd = (d.getDay() + 6) % 7; // getDay: 0=dom → 0=lun
    if (weekdays.includes(wd)) out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export default function CoveragePage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [rows, setRows] = useState<Coverage[]>([]);
  const [teamId, setTeamId] = useState(0);
  const [form, setForm] = useState({ from: "", to: "", weekdays: [0, 1, 2, 3, 4] as number[],
    hourFrom: 9, hourTo: 18, required: 1, requiredSkill: 0 });
  const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);

  useEffect(() => { api<Team[]>("/teams").then(setTeams); }, []);
  const load = (id: number) =>
    api<Coverage[]>(`/coverage?team_id=${id}`).then(setRows);
  useEffect(() => { if (teamId) load(teamId); }, [teamId]);

  const apply = async () => {
    const dates = datesBetween(form.from, form.to, form.weekdays);
    for (const date of dates)
      for (let hour = form.hourFrom; hour < form.hourTo; hour++)
        await api("/coverage", { method: "POST", body: JSON.stringify({
          team_id: teamId, date, hour,
          required: form.required, required_skill: form.requiredSkill }) });
    load(teamId);
  };

  const importCsv = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("http://localhost:8000/api/coverage/import", { method: "POST", body: fd });
    setImportResult(await res.json());
    if (teamId) load(teamId);
  };

  const toggleDay = (d: number) => setForm((f) => ({ ...f,
    weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Coperture minime</h2>
      <div className="flex gap-4 items-center">
        <select className="border rounded px-2 py-1" value={teamId}
          onChange={(e) => setTeamId(Number(e.target.value))}>
          <option value={0}>Team…</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <label className="rounded border px-3 py-1 cursor-pointer bg-gray-50">
          Importa CSV forecast
          <input type="file" accept=".csv" className="hidden"
            onChange={(e) => e.target.files && importCsv(e.target.files[0])} />
        </label>
        {importResult && (
          <span className="text-xs">
            Importate {importResult.imported} righe
            {importResult.errors.length > 0 && ` — errori: ${importResult.errors.join("; ")}`}
          </span>
        )}
      </div>
      {teamId > 0 && (
        <>
          <div className="rounded border p-4 space-y-2 max-w-3xl">
            <div className="flex gap-2 items-center flex-wrap">
              <input type="date" className="border rounded px-2 py-1" value={form.from}
                onChange={(e) => setForm({ ...form, from: e.target.value })} />
              <span>→</span>
              <input type="date" className="border rounded px-2 py-1" value={form.to}
                onChange={(e) => setForm({ ...form, to: e.target.value })} />
              {DAYS.map(([d, l]) => (
                <label key={d} className="text-xs">
                  <input type="checkbox" checked={form.weekdays.includes(d)}
                    onChange={() => toggleDay(d)} /> {l}
                </label>
              ))}
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <label>Dalle <input type="number" min={0} max={23} className="border rounded px-2 py-1 w-16"
                value={form.hourFrom} onChange={(e) => setForm({ ...form, hourFrom: Number(e.target.value) })} /></label>
              <label>Alle <input type="number" min={1} max={24} className="border rounded px-2 py-1 w-16"
                value={form.hourTo} onChange={(e) => setForm({ ...form, hourTo: Number(e.target.value) })} /></label>
              <label>Richiesti <input type="number" min={0} className="border rounded px-2 py-1 w-16"
                value={form.required} onChange={(e) => setForm({ ...form, required: Number(e.target.value) })} /></label>
              <label>Di cui bilingue <input type="number" min={0} className="border rounded px-2 py-1 w-16"
                value={form.requiredSkill} onChange={(e) => setForm({ ...form, requiredSkill: Number(e.target.value) })} /></label>
              <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={apply}
                disabled={!form.from || !form.to}>Applica</button>
            </div>
          </div>
          <table className="w-full max-w-2xl text-left">
            <thead><tr className="border-b"><th>Data</th><th>Fascia</th><th>Richiesti</th><th>Bilingue</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="py-1">{r.date}</td>
                  <td>{r.hour}:00–{r.hour + 1}:00</td>
                  <td>{r.required}</td>
                  <td>{r.required_skill}</td>
                  <td className="text-right">
                    <button className="text-red-600"
                      onClick={() => api(`/coverage/${r.id}`, { method: "DELETE" }).then(() => load(teamId))}>
                      Elimina
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verifica**

Run: `npm run build` → ok. Manuale: seleziona team, applica copertura lun–ven 9–18 richiesti 3 bilingue 1, verifica tabella; importa CSV di prova.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat: coverage editor page with bulk apply and CSV import"
```

### Task 14: Dashboard piani + pagina piano

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/pages/Dashboard.tsx`, `frontend/src/pages/PlanDetail.tsx`

**Interfaces:**
- Consumes: `/api/plans*` (Task 10)
- Produces: Dashboard con lista piani (stato, n. alert, azioni Apri/Genera/Elimina) e form creazione. `PlanDetail` con header (nome, periodo, stato, bottone "Genera turni"), tab `Griglia | Copertura | Alert` — le tab montano `ScheduleGrid`, `CoverageHeatmap`, `AlertsPanel` (Task 15–16; per ora placeholder inline `<div>…</div>`). Espone il refetch tramite callback `onChanged` passata alle tab.

- [ ] **Step 1: Implementa Dashboard.tsx**

```tsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Plan, Team } from "../api/client";

const empty = { name: "", team_ids: [] as number[], start_date: "", end_date: "" };

export default function Dashboard() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState(empty);
  const [running, setRunning] = useState<number | null>(null);

  const load = () => api<Plan[]>("/plans").then(setPlans);
  useEffect(() => { load(); api<Team[]>("/teams").then(setTeams); }, []);

  const create = async () => {
    await api("/plans", { method: "POST", body: JSON.stringify(form) });
    setForm(empty); load();
  };

  const run = async (id: number) => {
    setRunning(id);
    try { await api(`/plans/${id}/run`, { method: "POST" }); } finally { setRunning(null); }
    load();
  };

  const toggleTeam = (id: number) =>
    setForm((f) => ({ ...f, team_ids: f.team_ids.includes(id)
      ? f.team_ids.filter((t) => t !== id) : [...f.team_ids, id] }));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Piani</h2>
      <div className="rounded border p-4 flex gap-2 items-end flex-wrap max-w-3xl">
        <input className="border rounded px-2 py-1" placeholder="Nome piano"
          value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {teams.map((t) => (
          <label key={t.id}><input type="checkbox" checked={form.team_ids.includes(t.id)}
            onChange={() => toggleTeam(t.id)} /> {t.name}</label>
        ))}
        <input type="date" className="border rounded px-2 py-1" value={form.start_date}
          onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        <input type="date" className="border rounded px-2 py-1" value={form.end_date}
          onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={create}
          disabled={!form.name || !form.team_ids.length || !form.start_date || !form.end_date}>
          Crea piano
        </button>
      </div>
      <table className="w-full max-w-3xl text-left">
        <thead><tr className="border-b"><th>Nome</th><th>Periodo</th><th>Stato</th><th>Alert</th><th /></tr></thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-1"><Link className="text-blue-600" to={`/plans/${p.id}`}>{p.name}</Link></td>
              <td>{p.start_date} → {p.end_date}</td>
              <td>{p.status === "solved" ? "Generato" : "Bozza"}</td>
              <td>{p.alerts.length > 0
                ? <span className="rounded bg-red-100 text-red-700 px-2">{p.alerts.length}</span>
                : "—"}</td>
              <td className="text-right space-x-2">
                <button className="text-blue-600" onClick={() => run(p.id)} disabled={running === p.id}>
                  {running === p.id ? "In corso…" : "Genera"}
                </button>
                <button className="text-red-600"
                  onClick={() => api(`/plans/${p.id}`, { method: "DELETE" }).then(load)}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Implementa PlanDetail.tsx**

```tsx
import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, PlanDetail } from "../api/client";

type Tab = "grid" | "heatmap" | "alerts";

export default function PlanDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [tab, setTab] = useState<Tab>("grid");
  const [running, setRunning] = useState(false);

  const load = useCallback(() => api<PlanDetail>(`/plans/${id}`).then(setDetail), [id]);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    setRunning(true);
    try { await api(`/plans/${id}/run`, { method: "POST" }); } finally { setRunning(false); }
    load();
  };

  if (!detail) return <p>Caricamento…</p>;
  const { plan } = detail;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        <span className="text-gray-500">{plan.start_date} → {plan.end_date}</span>
        <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={run} disabled={running}>
          {running ? "Generazione…" : "Genera turni"}
        </button>
        {plan.alerts.length > 0 && (
          <span className="rounded bg-red-100 text-red-700 px-2 py-0.5">{plan.alerts.length} alert</span>
        )}
      </div>
      <div className="flex gap-2 border-b">
        {([["grid", "Griglia"], ["heatmap", "Copertura"], ["alerts", "Alert"]] as [Tab, string][]).map(
          ([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`px-3 py-1 ${tab === key ? "border-b-2 border-blue-600 font-medium" : "text-gray-500"}`}>
              {label}
            </button>
          ))}
      </div>
      {tab === "grid" && <div>Griglia turni (Task 15)</div>}
      {tab === "heatmap" && <div>Heatmap copertura (Task 16)</div>}
      {tab === "alerts" && <div>Alert (Task 15)</div>}
    </div>
  );
}
```

- [ ] **Step 3: Verifica**

Run: `npm run build` → ok. Manuale: crea piano su team con coperture, "Genera", verifica stato/alert in lista e nel dettaglio.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: plans dashboard and plan detail shell with tabs"
```

### Task 15: Griglia turni con edit manuale + pannello alert

**Modello:** opus

**Files:**
- Create: `frontend/src/components/ScheduleGrid.tsx`, `frontend/src/components/AlertsPanel.tsx`
- Modify: `frontend/src/pages/PlanDetail.tsx` (monta i componenti nelle tab)

**Interfaces:**
- Consumes: `PlanDetail`, `ValidationResult`, `PUT /api/plans/{id}/assignments`, tipi client
- Produces:
  - `<ScheduleGrid detail={PlanDetail} teams={Team[]} operators={Operator[]} onChanged={() => void} />` — righe operatori × colonne date; cella = turno (`9–17 · Support`) o vuota; click cella apre editor (team, ora inizio, durata / rimuovi); "Salva modifiche" → PUT integrale → mostra `ValidationResult` (violazioni rosse, gap gialli).
  - `<AlertsPanel alerts={PlanAlert[]} operators={Operator[]} onExplain={(a: GapAlert) => void} />` — card rosse per i `COVERAGE_GAP` (motivazioni per operatore in italiano), card ambra per i `SOFT_VIOLATION` (chi e quanto).
  - `REASON_LABELS: Record<string, string>` esportata da `AlertsPanel.tsx`.

- [ ] **Step 1: Implementa ScheduleGrid.tsx**

```tsx
import { useEffect, useState } from "react";
import { api, Assignment, Operator, PlanDetail, Team, ValidationResult } from "../api/client";

function datesOf(plan: PlanDetail["plan"]): string[] {
  const out: string[] = [];
  const d = new Date(plan.start_date);
  const end = new Date(plan.end_date);
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

const TEAM_COLORS = ["bg-blue-100", "bg-green-100", "bg-amber-100", "bg-purple-100", "bg-pink-100"];

interface Props {
  detail: PlanDetail;
  teams: Team[];
  operators: Operator[];
  onChanged: () => void;
}

export default function ScheduleGrid({ detail, teams, operators, onChanged }: Props) {
  const [assignments, setAssignments] = useState<Assignment[]>(detail.assignments);
  const [editing, setEditing] = useState<{ opId: number; date: string } | null>(null);
  const [draft, setDraft] = useState({ team_id: 0, start_hour: 9, duration: 8 });
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => { setAssignments(detail.assignments); setDirty(false); }, [detail]);

  const dates = datesOf(detail.plan);
  const planOps = operators.filter((o) => o.team_ids.some((t) => detail.plan.team_ids.includes(t)));
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;
  const teamColor = (id: number) =>
    TEAM_COLORS[detail.plan.team_ids.indexOf(id) % TEAM_COLORS.length];
  const cellOf = (opId: number, date: string) =>
    assignments.find((a) => a.operator_id === opId && a.date === date);

  const openEditor = (opId: number, date: string) => {
    const cur = cellOf(opId, date);
    setDraft(cur
      ? { team_id: cur.team_id, start_hour: cur.start_hour, duration: cur.end_hour - cur.start_hour }
      : { team_id: detail.plan.team_ids[0], start_hour: 9, duration: 8 });
    setEditing({ opId, date });
  };

  const applyDraft = (remove: boolean) => {
    if (!editing) return;
    const rest = assignments.filter(
      (a) => !(a.operator_id === editing.opId && a.date === editing.date));
    setAssignments(remove ? rest : [...rest, {
      operator_id: editing.opId, team_id: draft.team_id, date: editing.date,
      start_hour: draft.start_hour, end_hour: draft.start_hour + draft.duration }]);
    setEditing(null);
    setDirty(true);
  };

  const save = async () => {
    const body = assignments.map(({ operator_id, team_id, date, start_hour, end_hour }) =>
      ({ operator_id, team_id, date, start_hour, end_hour }));
    const res = await api<ValidationResult>(`/plans/${detail.plan.id}/assignments`,
      { method: "PUT", body: JSON.stringify(body) });
    setValidation(res);
    setDirty(false);
    onChanged();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button className="rounded bg-blue-600 text-white px-3 py-1 disabled:opacity-50"
          onClick={save} disabled={!dirty}>Salva modifiche</button>
        {validation && (
          <span className="text-xs">
            {validation.violations.length === 0 && validation.gaps.length === 0
              ? "Nessuna violazione"
              : `${validation.violations.length} violazioni, ${validation.gaps.length} buchi`}
          </span>
        )}
      </div>
      {validation && validation.violations.length > 0 && (
        <div className="rounded border border-red-300 bg-red-50 p-2 text-xs space-y-1">
          {validation.violations.map((v, i) => (
            <div key={i}>⛔ {v.date} — {v.code}: {v.detail}</div>
          ))}
        </div>
      )}
      {validation && validation.gaps.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs space-y-1">
          {validation.gaps.map((g, i) => (
            <div key={i}>⚠️ {g.date} {g.hour}:00 {teamName(g.team_id)} — mancano {g.missing}
              {g.missing_skill > 0 && `, ${g.missing_skill} bilingue`}</div>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="text-xs border-collapse">
          <thead>
            <tr>
              <th className="border px-2 py-1 bg-gray-50 sticky left-0">Operatore</th>
              {dates.map((d) => <th key={d} className="border px-2 py-1 bg-gray-50">{d.slice(5)}</th>)}
            </tr>
          </thead>
          <tbody>
            {planOps.map((op) => (
              <tr key={op.id}>
                <td className="border px-2 py-1 font-medium sticky left-0 bg-white">{op.name}</td>
                {dates.map((d) => {
                  const a = cellOf(op.id, d);
                  return (
                    <td key={d} className={`border px-1 py-1 cursor-pointer text-center min-w-16
                        ${a ? teamColor(a.team_id) : "hover:bg-gray-100"}`}
                      onClick={() => openEditor(op.id, d)}>
                      {a ? `${a.start_hour}–${a.end_hour} ${teamName(a.team_id)}` : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="rounded border p-3 flex gap-2 items-end flex-wrap bg-gray-50">
          <span className="text-xs font-medium">
            {planOps.find((o) => o.id === editing.opId)?.name} — {editing.date}
          </span>
          <select className="border rounded px-2 py-1" value={draft.team_id}
            onChange={(e) => setDraft({ ...draft, team_id: Number(e.target.value) })}>
            {detail.plan.team_ids.map((id) => <option key={id} value={id}>{teamName(id)}</option>)}
          </select>
          <label>Inizio <input type="number" min={0} max={23} className="border rounded px-2 py-1 w-16"
            value={draft.start_hour}
            onChange={(e) => setDraft({ ...draft, start_hour: Number(e.target.value) })} /></label>
          <label>Durata <select className="border rounded px-2 py-1" value={draft.duration}
            onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}>
            {[4, 6, 8].map((h) => <option key={h} value={h}>{h}h</option>)}
          </select></label>
          <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={() => applyDraft(false)}>Imposta</button>
          <button className="rounded bg-red-600 text-white px-3 py-1" onClick={() => applyDraft(true)}>Rimuovi</button>
          <button className="rounded border px-3 py-1" onClick={() => setEditing(null)}>Annulla</button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Implementa AlertsPanel.tsx**

```tsx
import { GapAlert, Operator, PlanAlert, SoftAlert } from "../api/client";

export const REASON_LABELS: Record<string, string> = {
  missing_skill: "non ha la skill richiesta",
  not_eligible: "non abilitato su questo team",
  absent: "assente (ferie/permesso/malattia)",
  already_covering: "già in turno su questa fascia",
  assigned_other_team: "in turno su altro team nella stessa fascia",
  already_assigned_today: "già in turno oggi in altra fascia",
  week_days_limit: "raggiunto il massimo di giorni settimanali",
  week_hours_limit: "raggiunto il monte ore settimanale",
  available_tradeoff: "disponibile, escluso per bilanciamento complessivo",
};

const SOFT_LABELS: Record<string, string> = {
  weekend_fairness: "Weekend distribuiti in modo non equo",
  evening_fairness: "Turni serali distribuiti in modo non equo",
  stability: "Orari di inizio instabili tra giorni consecutivi",
};

interface Props {
  alerts: PlanAlert[];
  operators: Operator[];
  onExplain?: (alert: GapAlert) => void;
}

export default function AlertsPanel({ alerts, operators, onExplain }: Props) {
  const gaps = alerts.filter((a): a is GapAlert => a.type === "COVERAGE_GAP");
  const softs = alerts.filter((a): a is SoftAlert => a.type === "SOFT_VIOLATION");
  if (alerts.length === 0)
    return <p className="text-gray-500">Nessun alert: coperture e vincoli rispettati. ✅</p>;
  return (
    <div className="space-y-3 max-w-2xl">
      {gaps.map((a, i) => (
        <div key={`g${i}`} className="rounded border border-red-200 bg-red-50 p-3 space-y-1">
          <div className="font-medium text-red-800">
            Buco copertura — {a.date} {a.hour}:00–{a.hour + 1}:00
            {a.missing > 0 && ` · mancano ${a.missing} operatori`}
            {a.missing_skill > 0 && ` · mancano ${a.missing_skill} bilingue (${a.skill})`}
          </div>
          <ul className="text-xs text-gray-700 list-disc pl-4">
            {a.reasons.map((r) => (
              <li key={r.operator_id}>
                <b>{r.name}</b>: {REASON_LABELS[r.reason] ?? r.reason}
              </li>
            ))}
          </ul>
          {onExplain && (
            <button className="text-xs text-blue-600" onClick={() => onExplain(a)}>
              Spiega con l'assistente →
            </button>
          )}
        </div>
      ))}
      {softs.map((a, i) => (
        <div key={`s${i}`} className="rounded border border-amber-300 bg-amber-50 p-3 space-y-1">
          <div className="font-medium text-amber-800">
            Vincolo soft sacrificato — {SOFT_LABELS[a.kind] ?? a.kind}
            {a.spread !== undefined && ` (spread ${a.spread})`}
            {a.changes !== undefined && ` (${a.changes} cambi orario)`}
          </div>
          {a.counts && (
            <ul className="text-xs text-gray-700 list-disc pl-4">
              {a.counts.map((c) => (
                <li key={c.operator_id}><b>{c.name}</b>: {c.count} turni</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Monta in PlanDetail.tsx**

Sostituisci i placeholder delle tab e carica team/operatori:
```tsx
// nuovi import
import ScheduleGrid from "../components/ScheduleGrid";
import AlertsPanel from "../components/AlertsPanel";
import { Operator, Team } from "../api/client";

// nello state del componente
const [teams, setTeams] = useState<Team[]>([]);
const [operators, setOperators] = useState<Operator[]>([]);
useEffect(() => {
  api<Team[]>("/teams").then(setTeams);
  api<Operator[]>("/operators").then(setOperators);
}, []);

// tab
{tab === "grid" && (
  <ScheduleGrid detail={detail} teams={teams} operators={operators} onChanged={load} />
)}
{tab === "alerts" && <AlertsPanel alerts={plan.alerts} operators={operators} />}
```

- [ ] **Step 4: Verifica**

Run: `npm run build` → ok. Manuale: genera piano, modifica una cella creando doppio turno stesso giorno → salva → violazione `double_booking` visibile; rimuovi turno che copriva una fascia → gap giallo.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: schedule grid with manual edit validation and alerts panel"
```

### Task 16: Heatmap copertura

**Modello:** sonnet

**Files:**
- Create: `frontend/src/lib/heatmap.ts`, `frontend/src/lib/heatmap.test.ts`, `frontend/src/components/CoverageHeatmap.tsx`
- Modify: `frontend/src/pages/PlanDetail.tsx` (tab heatmap)

**Interfaces:**
- Produces:
  ```typescript
  // lib/heatmap.ts
  export function coverageClass(planned: number, required: number): string
  // required 0 → "bg-gray-50"; planned ≥ required → "bg-green-100";
  // planned ≥ required/2 → "bg-amber-200"; altrimenti → "bg-red-300"
  ```
  `<CoverageHeatmap detail={PlanDetail} coverage={Coverage[]} />` — per ogni team del piano: griglia ore (righe) × date (colonne), cella `pianificati/richiesti` colorata con `coverageClass`.

- [ ] **Step 1: Test failing (vitest)**

`frontend/src/lib/heatmap.test.ts`:
```typescript
import { describe, expect, it } from "vitest";
import { coverageClass } from "./heatmap";

describe("coverageClass", () => {
  it("nessun requisito", () => expect(coverageClass(0, 0)).toBe("bg-gray-50"));
  it("coperto", () => expect(coverageClass(3, 3)).toBe("bg-green-100"));
  it("sovracoperto", () => expect(coverageClass(5, 3)).toBe("bg-green-100"));
  it("parziale", () => expect(coverageClass(2, 4)).toBe("bg-amber-200"));
  it("critico", () => expect(coverageClass(1, 4)).toBe("bg-red-300"));
});
```

Run (da `frontend/`): `npm test` → Expected: FAIL (modulo mancante)

- [ ] **Step 2: Implementa heatmap.ts**

```typescript
export function coverageClass(planned: number, required: number): string {
  if (required === 0) return "bg-gray-50";
  if (planned >= required) return "bg-green-100";
  if (planned >= required / 2) return "bg-amber-200";
  return "bg-red-300";
}
```

Run: `npm test` → Expected: PASS (5 passed)

- [ ] **Step 3: Implementa CoverageHeatmap.tsx e monta la tab**

```tsx
import { Coverage, PlanDetail, Team } from "../api/client";
import { coverageClass } from "../lib/heatmap";

interface Props {
  detail: PlanDetail;
  coverage: Coverage[];
  teams: Team[];
}

export default function CoverageHeatmap({ detail, coverage, teams }: Props) {
  const dates = [...new Set(coverage.map((c) => c.date))].sort();
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? id;

  const planned = (teamId: number, date: string, hour: number) =>
    detail.assignments.filter((a) =>
      a.team_id === teamId && a.date === date && a.start_hour <= hour && hour < a.end_hour).length;

  return (
    <div className="space-y-6">
      {detail.plan.team_ids.map((teamId) => {
        const rows = coverage.filter((c) => c.team_id === teamId);
        const hours = [...new Set(rows.map((c) => c.hour))].sort((a, b) => a - b);
        if (hours.length === 0) return null;
        const req = (date: string, hour: number) =>
          rows.find((c) => c.date === date && c.hour === hour)?.required ?? 0;
        return (
          <div key={teamId}>
            <h3 className="font-medium mb-1">{teamName(teamId)}</h3>
            <div className="overflow-x-auto">
              <table className="text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="border px-1 bg-gray-50">Ora</th>
                    {dates.map((d) => <th key={d} className="border px-1 bg-gray-50">{d.slice(5)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h}>
                      <td className="border px-1 font-medium">{h}:00</td>
                      {dates.map((d) => {
                        const r = req(d, h);
                        const p = planned(teamId, d, h);
                        return (
                          <td key={d} className={`border px-1 text-center ${coverageClass(p, r)}`}>
                            {r > 0 ? `${p}/${r}` : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

In `PlanDetail.tsx`: carica le coperture del periodo e monta la tab:
```tsx
import CoverageHeatmap from "../components/CoverageHeatmap";
import { Coverage } from "../api/client";

const [coverage, setCoverage] = useState<Coverage[]>([]);
useEffect(() => {
  if (!detail) return;
  Promise.all(detail.plan.team_ids.map((t) =>
    api<Coverage[]>(`/coverage?team_id=${t}&date_from=${detail.plan.start_date}&date_to=${detail.plan.end_date}`)))
    .then((lists) => setCoverage(lists.flat()));
}, [detail]);

{tab === "heatmap" && <CoverageHeatmap detail={detail} coverage={coverage} teams={teams} />}
```

- [ ] **Step 4: Verifica e commit**

Run: `npm test && npm run build` → PASS + build ok. Manuale: heatmap mostra celle verdi dove coperto, rosse sui buchi (coerenti con gli alert).

```bash
git add -A && git commit -m "feat: coverage heatmap with gap coloring"
```

---

## Fase 3 — Assistente AI (BYOK)

### Task 17: Settings BYOK — backend + pagina

**Modello:** sonnet

**Files:**
- Create: `backend/app/routers/settings.py`, `backend/tests/test_settings.py`
- Modify: `backend/app/main.py`, `frontend/src/pages/Settings.tsx`

**Interfaces:**
- Consumes: modello `Setting` (Task 2)
- Produces: `GET /api/settings/assistant` → `{provider, api_key, base_url, model}` (default `{"provider": "anthropic", "api_key": "", "base_url": "", "model": ""}`); `PUT /api/settings/assistant` (stesso shape) → upsert su `Setting(key="assistant")`. App locale single-user: la key resta in chiaro nel DB locale.

- [ ] **Step 1: Test failing**

`backend/tests/test_settings.py`:
```python
def test_settings_default(client):
    res = client.get("/api/settings/assistant")
    assert res.status_code == 200
    assert res.json()["provider"] == "anthropic"
    assert res.json()["api_key"] == ""


def test_settings_roundtrip(client):
    body = {"provider": "openai", "api_key": "sk-test", "base_url": "https://api.openai.com/v1",
            "model": "gpt-4o"}
    assert client.put("/api/settings/assistant", json=body).status_code == 200
    assert client.get("/api/settings/assistant").json() == body
```

Run: `python -m pytest tests/test_settings.py -v` → Expected: FAIL (404)

- [ ] **Step 2: Implementa router**

`backend/app/routers/settings.py`:
```python
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Setting

router = APIRouter(prefix="/api/settings", tags=["settings"])

DEFAULTS = {"provider": "anthropic", "api_key": "", "base_url": "", "model": ""}


class AssistantSettings(BaseModel):
    provider: str = "anthropic"
    api_key: str = ""
    base_url: str = ""
    model: str = ""


@router.get("/assistant")
def get_assistant_settings(db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    return s.value if s else DEFAULTS


@router.put("/assistant")
def put_assistant_settings(data: AssistantSettings, db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    if s:
        s.value = data.model_dump()
    else:
        db.add(Setting(key="assistant", value=data.model_dump()))
    db.commit()
    return data.model_dump()
```

In `main.py`: import `settings` e `app.include_router(settings.router)`.

Run: `python -m pytest tests/test_settings.py -v` → Expected: PASS (2 passed)

- [ ] **Step 3: Implementa Settings.tsx**

```tsx
import { useEffect, useState } from "react";
import { api } from "../api/client";

interface AssistantSettings {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
}

export default function Settings() {
  const [form, setForm] = useState<AssistantSettings>({
    provider: "anthropic", api_key: "", base_url: "", model: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => { api<AssistantSettings>("/settings/assistant").then(setForm); }, []);

  const save = async () => {
    await api("/settings/assistant", { method: "PUT", body: JSON.stringify(form) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-4 max-w-md">
      <h2 className="text-lg font-semibold">Impostazioni assistente AI</h2>
      <label className="block">Provider
        <select className="border rounded px-2 py-1 w-full" value={form.provider}
          onChange={(e) => setForm({ ...form, provider: e.target.value })}>
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI / compatibile</option>
        </select>
      </label>
      <label className="block">API key
        <input type="password" className="border rounded px-2 py-1 w-full" value={form.api_key}
          onChange={(e) => setForm({ ...form, api_key: e.target.value })} />
      </label>
      <label className="block">Base URL (opzionale)
        <input className="border rounded px-2 py-1 w-full" placeholder="default del provider"
          value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />
      </label>
      <label className="block">Modello (opzionale)
        <input className="border rounded px-2 py-1 w-full" placeholder="default del provider"
          value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
      </label>
      <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save}>Salva</button>
      {saved && <span className="text-green-700 ml-2">Salvato ✓</span>}
    </div>
  );
}
```

- [ ] **Step 4: Verifica e commit**

Run: `python -m pytest tests/ -v` (backend) e `npm run build` (frontend) → PASS/ok.

```bash
git add -A && git commit -m "feat: BYOK assistant settings backend and page"
```

### Task 18: Assistente AI — provider, tool, chat loop, azioni pendenti

**Modello:** opus

**Files:**
- Create: `backend/app/assistant/__init__.py`, `backend/app/assistant/providers.py`, `backend/app/assistant/tools.py`, `backend/app/routers/assistant.py`, `backend/tests/test_assistant.py`
- Modify: `backend/app/models.py` (PendingAction), `backend/app/main.py`; nuova migrazione Alembic

**Interfaces:**
- Consumes: `Setting`, router CRUD esistenti, `run_plan` (funzione del router plans, richiamabile direttamente)
- Produces:
  ```python
  # providers.py — formato messaggi normalizzato:
  #  {"role": "user"|"assistant", "content": str}
  #  {"role": "assistant", "content": str|None, "tool_calls": [{"id","name","input"}]}
  #  {"role": "tool", "tool_call_id": str, "content": str}
  async def chat(settings: dict, messages: list[dict], tools: list[dict]) -> dict
  # → {"text": str | None, "tool_calls": [{"id": str, "name": str, "input": dict}]}

  # tools.py
  TOOLS: list[dict]                 # {"name","description","parameters","write": bool}
  def is_write(name: str) -> bool
  def execute_read(name: str, args: dict, db) -> object
  def execute_write(name: str, args: dict, db) -> dict
  ```
  Endpoint: `POST /api/assistant/chat` body `{"messages": [{"role","content"}]}` → `{"reply": str, "pending_actions": [{"id","tool_name","payload"}]}` (la cronologia la tiene il client; il server è stateless). `POST /api/assistant/actions/{id}/confirm` → `{"result": ...}`; `POST /api/assistant/actions/{id}/reject` → 200. Chat senza API key configurata → 400.

- [ ] **Step 1: Modello PendingAction + migrazione**

In `backend/app/models.py` aggiungi:
```python
class PendingAction(Base):
    __tablename__ = "pending_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    tool_name: Mapped[str]
    payload: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(default="pending")  # pending | confirmed | rejected
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
```
Poi: `alembic revision --autogenerate -m "pending actions" && alembic upgrade head`.

- [ ] **Step 2: Test failing**

`backend/tests/test_assistant.py`:
```python
def configure(client):
    client.put("/api/settings/assistant", json={
        "provider": "anthropic", "api_key": "test-key", "base_url": "", "model": ""})


def make_fake_chat(responses):
    async def fake_chat(settings, messages, tools):
        return responses.pop(0)
    return fake_chat


def test_chat_requires_config(client):
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 400


def test_chat_read_tool_loop(client, monkeypatch):
    configure(client)
    client.post("/api/teams", json={"name": "Support"})
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "list_teams", "input": {}}]},
        {"text": "C'è un team: Support", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "che team ci sono?"}]})
    assert res.status_code == 200
    assert res.json()["reply"] == "C'è un team: Support"
    assert res.json()["pending_actions"] == []


def test_write_tool_needs_confirmation(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "weekly_hours": 40, "skills": ["english"], "team_ids": [team_id]}}]},
        {"text": "Ho preparato l'inserimento di Maria: conferma per procedere.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria, 40h, inglese"}]}).json()
    assert len(res["pending_actions"]) == 1
    assert client.get("/api/operators").json() == []          # non eseguito prima della conferma
    action_id = res["pending_actions"][0]["id"]
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 200
    ops = client.get("/api/operators").json()
    assert ops[0]["name"] == "Maria" and ops[0]["skills"] == ["english"]


def test_reject_action(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "weekly_hours": 40, "skills": [], "team_ids": [team_id]}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    client.post(f"/api/assistant/actions/{action_id}/reject")
    assert client.get("/api/operators").json() == []
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409
```

Run: `python -m pytest tests/test_assistant.py -v` → Expected: FAIL (404)

- [ ] **Step 3: Implementa providers.py**

`backend/app/assistant/providers.py`:
```python
import json

import httpx

SYSTEM_PROMPT = (
    "Sei l'assistente di un software di workforce planning per call center. "
    "Aiuti a inserire dati (operatori, assenze, coperture), lanciare la generazione turni "
    "e spiegare gli alert usando i tool disponibili. Rispondi in italiano, conciso. "
    "Le azioni di scrittura restano in attesa di conferma dell'utente nella UI: "
    "quando un tool risponde pending_confirmation, informa l'utente che deve confermare."
)


async def chat(settings: dict, messages: list[dict], tools: list[dict]) -> dict:
    if settings.get("provider", "anthropic") == "anthropic":
        return await _anthropic(settings, messages, tools)
    return await _openai(settings, messages, tools)


async def _post(url: str, headers: dict, body: dict) -> dict:
    async with httpx.AsyncClient(timeout=60) as http:
        res = await http.post(url, headers=headers, json=body)
    res.raise_for_status()
    return res.json()


async def _anthropic(settings, messages, tools):
    api_messages = []
    for m in messages:
        if m["role"] == "tool":
            api_messages.append({"role": "user", "content": [{
                "type": "tool_result", "tool_use_id": m["tool_call_id"], "content": m["content"]}]})
        elif m.get("tool_calls"):
            content = [{"type": "text", "text": m["content"]}] if m.get("content") else []
            content += [{"type": "tool_use", "id": tc["id"], "name": tc["name"], "input": tc["input"]}
                        for tc in m["tool_calls"]]
            api_messages.append({"role": "assistant", "content": content})
        else:
            api_messages.append({"role": m["role"], "content": m["content"]})
    body = {
        "model": settings.get("model") or "claude-sonnet-5",
        "max_tokens": 1024,
        "system": SYSTEM_PROMPT,
        "messages": api_messages,
        "tools": [{"name": t["name"], "description": t["description"],
                   "input_schema": t["parameters"]} for t in tools],
    }
    base = settings.get("base_url") or "https://api.anthropic.com"
    data = await _post(f"{base}/v1/messages",
                       {"x-api-key": settings["api_key"], "anthropic-version": "2023-06-01"},
                       body)
    text = "".join(b["text"] for b in data["content"] if b["type"] == "text") or None
    tool_calls = [{"id": b["id"], "name": b["name"], "input": b["input"]}
                  for b in data["content"] if b["type"] == "tool_use"]
    return {"text": text, "tool_calls": tool_calls}


async def _openai(settings, messages, tools):
    api_messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for m in messages:
        if m["role"] == "tool":
            api_messages.append({"role": "tool", "tool_call_id": m["tool_call_id"],
                                 "content": m["content"]})
        elif m.get("tool_calls"):
            api_messages.append({"role": "assistant", "content": m.get("content"),
                "tool_calls": [{"id": tc["id"], "type": "function", "function": {
                    "name": tc["name"], "arguments": json.dumps(tc["input"])}}
                    for tc in m["tool_calls"]]})
        else:
            api_messages.append({"role": m["role"], "content": m["content"]})
    body = {
        "model": settings.get("model") or "gpt-4o",
        "messages": api_messages,
        "tools": [{"type": "function", "function": {"name": t["name"],
                   "description": t["description"], "parameters": t["parameters"]}}
                  for t in tools],
    }
    base = settings.get("base_url") or "https://api.openai.com/v1"
    data = await _post(f"{base}/chat/completions",
                       {"Authorization": f"Bearer {settings['api_key']}"}, body)
    msg = data["choices"][0]["message"]
    tool_calls = [{"id": tc["id"], "name": tc["function"]["name"],
                   "input": json.loads(tc["function"]["arguments"])}
                  for tc in msg.get("tool_calls") or []]
    return {"text": msg.get("content"), "tool_calls": tool_calls}
```

- [ ] **Step 4: Implementa tools.py**

`backend/app/assistant/tools.py`:
```python
from datetime import date as Date

from app.models import Absence, CoverageRequirement, Operator, Plan, Team
from app.schemas import (AbsenceOut, CoverageIn, OperatorIn, OperatorOut, PlanOut, TeamOut)


def _obj(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


TOOLS = [
    {"name": "list_teams", "description": "Elenca i team con orari di servizio.",
     "parameters": _obj({}), "write": False},
    {"name": "list_operators", "description": "Elenca gli operatori con ore, skill e team.",
     "parameters": _obj({}), "write": False},
    {"name": "list_absences", "description": "Elenca ferie, permessi e malattie inserite.",
     "parameters": _obj({}), "write": False},
    {"name": "list_plans", "description": "Elenca i piani con stato e numero di alert.",
     "parameters": _obj({}), "write": False},
    {"name": "get_plan_alerts",
     "description": "Alert di un piano con diagnosi per operatore (perché ogni operatore non copre il buco).",
     "parameters": _obj({"plan_id": {"type": "integer"}}, ["plan_id"]), "write": False},
    {"name": "create_operator", "description": "Crea un operatore.",
     "parameters": _obj({
         "name": {"type": "string"}, "weekly_hours": {"type": "integer"},
         "max_days_per_week": {"type": "integer"}, "overtime_allowed": {"type": "boolean"},
         "max_overtime_hours": {"type": "integer"},
         "skills": {"type": "array", "items": {"type": "string"}},
         "team_ids": {"type": "array", "items": {"type": "integer"}}},
         ["name", "weekly_hours", "team_ids"]), "write": True},
    {"name": "create_absence", "description": "Registra ferie/permesso/malattia per un operatore.",
     "parameters": _obj({
         "operator_id": {"type": "integer"},
         "type": {"type": "string", "enum": ["vacation", "permit", "sick"]},
         "start_date": {"type": "string", "description": "YYYY-MM-DD"},
         "end_date": {"type": "string", "description": "YYYY-MM-DD"}},
         ["operator_id", "type", "start_date", "end_date"]), "write": True},
    {"name": "set_coverage", "description": "Imposta la copertura minima di una fascia oraria.",
     "parameters": _obj({
         "team_id": {"type": "integer"}, "date": {"type": "string"},
         "hour": {"type": "integer"}, "required": {"type": "integer"},
         "required_skill": {"type": "integer"}},
         ["team_id", "date", "hour", "required"]), "write": True},
    {"name": "run_plan", "description": "Genera (o rigenera) i turni di un piano.",
     "parameters": _obj({"plan_id": {"type": "integer"}}, ["plan_id"]), "write": True},
]

_WRITE = {t["name"] for t in TOOLS if t["write"]}


def is_write(name: str) -> bool:
    return name in _WRITE


def execute_read(name: str, args: dict, db):
    if name == "list_teams":
        return [TeamOut.model_validate(t).model_dump() for t in db.query(Team).all()]
    if name == "list_operators":
        return [OperatorOut.model_validate(o).model_dump() for o in db.query(Operator).all()]
    if name == "list_absences":
        return [AbsenceOut.model_validate(a).model_dump() for a in db.query(Absence).all()]
    if name == "list_plans":
        return [{**PlanOut.model_validate(p).model_dump(exclude={"alerts"}),
                 "alert_count": len(p.alerts)} for p in db.query(Plan).all()]
    if name == "get_plan_alerts":
        plan = db.get(Plan, args["plan_id"])
        return plan.alerts if plan else {"error": "piano non trovato"}
    return {"error": f"tool sconosciuto: {name}"}


def execute_write(name: str, args: dict, db) -> dict:
    if name == "create_operator":
        op = Operator(**OperatorIn(**args).model_dump())
        db.add(op)
        db.commit()
        db.refresh(op)
        return {"created": OperatorOut.model_validate(op).model_dump()}
    if name == "create_absence":
        a = Absence(operator_id=args["operator_id"], type=args["type"],
                    start_date=Date.fromisoformat(args["start_date"]),
                    end_date=Date.fromisoformat(args["end_date"]))
        db.add(a)
        db.commit()
        return {"created": "absence"}
    if name == "set_coverage":
        from app.routers.coverage import upsert
        upsert(db, CoverageIn(**args))
        db.commit()
        return {"updated": "coverage"}
    if name == "run_plan":
        from app.routers.plans import run_plan
        return run_plan(args["plan_id"], db)
    return {"error": f"tool sconosciuto: {name}"}
```

- [ ] **Step 5: Implementa router assistant**

`backend/app/routers/assistant.py`:
```python
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.assistant import providers
from app.assistant.tools import TOOLS, execute_read, execute_write, is_write
from app.db import get_db
from app.models import PendingAction, Setting

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

MAX_STEPS = 5


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatIn(BaseModel):
    messages: list[ChatMessage]


@router.post("/chat")
async def chat_endpoint(body: ChatIn, db: Session = Depends(get_db)):
    setting = db.get(Setting, "assistant")
    if not setting or not setting.value.get("api_key"):
        raise HTTPException(400, "Assistente non configurato: imposta la API key nelle Impostazioni")
    settings = setting.value
    history: list[dict] = [m.model_dump() for m in body.messages]
    pending = []
    reply = ""
    for _ in range(MAX_STEPS):
        resp = await providers.chat(settings, history, TOOLS)
        if not resp["tool_calls"]:
            reply = resp["text"] or ""
            break
        history.append({"role": "assistant", "content": resp["text"],
                        "tool_calls": resp["tool_calls"]})
        for tc in resp["tool_calls"]:
            if is_write(tc["name"]):
                action = PendingAction(tool_name=tc["name"], payload=tc["input"])
                db.add(action)
                db.commit()
                db.refresh(action)
                pending.append({"id": action.id, "tool_name": action.tool_name,
                                "payload": action.payload})
                result = {"status": "pending_confirmation", "action_id": action.id}
            else:
                result = execute_read(tc["name"], tc["input"], db)
            history.append({"role": "tool", "tool_call_id": tc["id"],
                            "content": json.dumps(result, default=str)})
    else:
        reply = "Ho raggiunto il limite di passi per questa richiesta."
    return {"reply": reply, "pending_actions": pending}


def _get_pending(db: Session, action_id: int) -> PendingAction:
    action = db.get(PendingAction, action_id)
    if not action:
        raise HTTPException(404, "Azione non trovata")
    if action.status != "pending":
        raise HTTPException(409, f"Azione già {action.status}")
    return action


@router.post("/actions/{action_id}/confirm")
def confirm_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    result = execute_write(action.tool_name, action.payload, db)
    action.status = "confirmed"
    db.commit()
    return {"result": result}


@router.post("/actions/{action_id}/reject")
def reject_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    action.status = "rejected"
    db.commit()
    return {"status": "rejected"}
```

In `main.py`: import `assistant` e `app.include_router(assistant.router)`.

- [ ] **Step 6: Run test**

Run: `python -m pytest tests/ -v` → Expected: PASS (tutta la suite)

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: AI assistant with BYOK providers, tool loop and confirmed write actions"
```

### Task 19: ChatPanel UI + integrazione alert

**Modello:** sonnet

**Files:**
- Create: `frontend/src/components/ChatPanel.tsx`
- Modify: `frontend/src/App.tsx` (monta ChatPanel), `frontend/src/pages/PlanDetail.tsx` (bottone "Spiega" sugli alert)

**Interfaces:**
- Consumes: `POST /api/assistant/chat`, `POST /api/assistant/actions/{id}/confirm|reject`, `AlertsPanel.onExplain`
- Produces: pannello chat persistente (destra); cronologia lato client; card azioni pendenti con Conferma/Rifiuta; prefill via `CustomEvent("chat-prefill", {detail: string})` su `window`.

- [ ] **Step 1: Implementa ChatPanel.tsx**

```tsx
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

interface Msg { role: "user" | "assistant"; content: string }
interface PendingAction { id: number; tool_name: string; payload: Record<string, unknown> }

export default function ChatPanel() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: Event) => setInput((e as CustomEvent<string>).detail);
    window.addEventListener("chat-prefill", handler);
    return () => window.removeEventListener("chat-prefill", handler);
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView(); }, [messages, pending]);

  const send = async () => {
    if (!input.trim() || busy) return;
    const next = [...messages, { role: "user" as const, content: input }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await api<{ reply: string; pending_actions: PendingAction[] }>(
        "/assistant/chat", { method: "POST", body: JSON.stringify({ messages: next }) });
      setMessages([...next, { role: "assistant", content: res.reply }]);
      setPending((p) => [...p, ...res.pending_actions]);
    } catch (e) {
      setMessages([...next, { role: "assistant", content: `Errore: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (action: PendingAction, ok: boolean) => {
    await api(`/assistant/actions/${action.id}/${ok ? "confirm" : "reject"}`, { method: "POST" });
    setPending((p) => p.filter((a) => a.id !== action.id));
    setMessages((m) => [...m, { role: "assistant",
      content: ok ? `✅ Eseguito: ${action.tool_name}` : `❌ Annullato: ${action.tool_name}` }]);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="border-b p-3 font-semibold">Assistente</div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-sm">
        {messages.length === 0 && (
          <p className="text-gray-400 text-xs">
            Chiedimi di inserire dati, generare turni o spiegare gli alert.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`rounded p-2 whitespace-pre-wrap ${
            m.role === "user" ? "bg-blue-50 ml-6" : "bg-gray-100 mr-6"}`}>
            {m.content}
          </div>
        ))}
        {pending.map((a) => (
          <div key={a.id} className="rounded border border-amber-300 bg-amber-50 p-2 text-xs space-y-1">
            <div className="font-medium">Conferma azione: {a.tool_name}</div>
            <pre className="overflow-x-auto">{JSON.stringify(a.payload, null, 1)}</pre>
            <div className="space-x-2">
              <button className="rounded bg-green-600 text-white px-2 py-0.5"
                onClick={() => resolve(a, true)}>Conferma</button>
              <button className="rounded bg-red-600 text-white px-2 py-0.5"
                onClick={() => resolve(a, false)}>Rifiuta</button>
            </div>
          </div>
        ))}
        {busy && <p className="text-gray-400 text-xs">Sto pensando…</p>}
        <div ref={bottomRef} />
      </div>
      <div className="border-t p-2 flex gap-1">
        <input className="border rounded px-2 py-1 flex-1" value={input}
          placeholder="Scrivi…" onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="rounded bg-blue-600 text-white px-3" onClick={send} disabled={busy}>→</button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Monta in App.tsx e collega gli alert**

In `App.tsx`:
```tsx
import ChatPanel from "./components/ChatPanel";
// sostituisci <aside id="chat-slot" .../> con:
<aside className="w-80 shrink-0 border-l"><ChatPanel /></aside>
```

In `PlanDetail.tsx`, passa `onExplain` ad `AlertsPanel`:
```tsx
{tab === "alerts" && (
  <AlertsPanel alerts={plan.alerts} operators={operators}
    onExplain={(a) => window.dispatchEvent(new CustomEvent("chat-prefill", {
      detail: `Spiega il buco di copertura del ${a.date} alle ${a.hour}:00 nel piano ${plan.id} e proponi una soluzione.` }))} />
)}
```

- [ ] **Step 3: Verifica e commit**

Run: `npm run build` → ok. Manuale (richiede API key reale nelle Impostazioni): "che team ci sono?" → risposta; "aggiungi l'operatrice Maria, 40 ore, inglese, team Support" → card di conferma → Conferma → Maria in anagrafica; bottone "Spiega con l'assistente" su un alert → prefill in chat.

```bash
git add -A && git commit -m "feat: chat panel with pending action confirmation and alert explain"
```

---

## Verifica finale end-to-end

Dopo il Task 19, scenario completo da UI (backend `uvicorn app.main:app --reload`, frontend `npm run dev`):
1. Crea team "Support" (lun–ven 7–21, sab 9–14) e "Sales" (lun–ven 9–18).
2. Crea 6 operatori (mix 40h/30h, 2 con skill english, uno abilitato su entrambi i team).
3. Copertura Support lun–ven 8–20: 3 richiesti di cui 1 bilingue; import CSV di prova per Sales.
4. Un'assenza (ferie) che crea un buco.
5. Piano su 2 settimane, entrambi i team → Genera. Verifica: griglia popolata, heatmap coerente, alert sul giorno di ferie con motivazioni sensate, `soft_report` presente.
6. Edit manuale che viola una regola → violazione mostrata.
7. Chat: inserimento via linguaggio naturale + conferma; spiegazione alert.
