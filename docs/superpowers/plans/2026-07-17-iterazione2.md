# Iterazione 2 Implementation Plan — ore giornaliere, omogeneità, guardrail AI, redesign UI

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aggiungere ore giornaliere fisse per operatore (4/6/8) con monte settimanale derivato, rendere omogeneo l'orario di inizio nella settimana, blindare l'assistente AI perché non riveli l'algoritmo, e ridisegnare la UI in stile enterprise sobrio.

**Architecture:** Backend FastAPI + OR-Tools CP-SAT + SQLite (SQLAlchemy/Alembic). Il solver filtra i turni candidati per la durata fissa dell'operatore e sostituisce la stabilità consecutive-day con una penalità di omogeneità settimanale sugli orari di inizio distinti. Lo straordinario esce dal calcolo automatico e resta un avviso non bloccante nell'edit manuale. L'assistente sanitizza i tool output lato server e ha un system prompt che vieta i dettagli interni. Frontend React 18 + Vite 5 + Tailwind 3 con nuovi design token e una component library condivisa.

**Tech Stack:** Python ≥3.11, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, OR-Tools ≥9.8, pytest. Node ≥20, React 18, TypeScript, Vite 5, Tailwind 3, vitest 2.

**Piano approvato:** `/Users/pasquale/.claude/plans/bisogna-inserire-una-specifica-velvet-pnueli.md`

## Orchestrazione subagenti

Orchestratore: Fable (questa sessione). Subagente fresco per task. **Modello:** `opus` per solver/omogeneità/guardrail/griglia, `sonnet` per schema/migrazione/CRUD/UI/refactor, `haiku` per fix meccanici. Ordine sequenziale 1→13. Branch corrente `feat/mvp` (HEAD `3439914`).

## Global Constraints

- **Durata turno per operatore**: campo `daily_hours` ∈ {4, 6, 8}, default 8. Quando un operatore lavora un giorno, lavora ESATTAMENTE `daily_hours` ore.
- **Monte settimanale derivato**: `weekly_hours` NON è più input; sul DB sparisce; in lettura è `daily_hours * max_days_per_week` (computed field su `OperatorOut`).
- **Straordinario fuori dal solver**: il solver non pianifica mai straordinari. `overtime_allowed` (bool) resta; `max_overtime_hours` sparisce dal DB e dal form. Nell'edit manuale un giorno oltre `max_days_per_week` per un operatore con `overtime_allowed=True` è avviso `overtime_day` (`severity: "warning"`), non violazione bloccante.
- **Omogeneità settimanale**: penalità soft sui distinti orari di inizio per (operatore, settimana ISO); rule `weight_week_homogeneity: 3`. `extra_penalty` riderivato = `weight_fairness*2 + 1`.
- **Copertura domina sempre**: `weight_shortfall` 1000 ≫ ogni altro peso; il piano esce sempre (buchi = alert).
- **Assistente**: risponde solo in italiano, solo sui "perché" operativi; MAI solver/CP-SAT/pesi/penalità/slack/ottimizzazione/codice. Tool output sanitizzati lato server prima di raggiungere il modello.
- **UI**: enterprise sobrio, palette neutra + 1 accent, design token in `tailwind.config.js`, component library in `src/components/ui/`, tema chiaro (dark non richiesto). Lingua UI italiano.
- Backend da `backend/` con venv (`source .venv/bin/activate`). Frontend da `frontend/`. Test in-memory SQLite (`create_all`, non migrazioni).
- Commit convenzionali (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`).

## Mappa file

```
backend/app/
├── models.py            # Operator: +daily_hours, -weekly_hours, -max_overtime_hours
├── schemas.py           # OperatorIn/Out: daily_hours Literal, weekly_hours computed
├── rules.py             # +weight_week_homogeneity, extra_penalty riderivato (in engine)
├── solver/
│   ├── engine.py        # OperatorData, filtro durata, no H5, omogeneità settimanale
│   ├── validate.py      # duration_mismatch, overtime_day, severity
│   └── diagnostics.py   # cap derivato, no week_hours_limit, soft_alerts week_homogeneity
├── routers/plans.py     # load_solver_inputs daily_hours, catalogo da durate operatori
├── assistant/
│   ├── providers.py     # SYSTEM_PROMPT blindato
│   └── tools.py         # create_operator daily_hours, sanitizza list_plans/get_plan_alerts
└── alembic/versions/    # nuova migrazione
frontend/src/
├── components/ui/       # NUOVO: Button, Input, Select, Checkbox, Card, Table, Badge, Alert
├── App.tsx              # shell ridisegnata
├── pages/*.tsx          # 7 pagine sui nuovi primitivi + Operators daily_hours
├── components/*.tsx     # ScheduleGrid, CoverageHeatmap, AlertsPanel, ChatPanel
├── api/client.ts        # Operator.daily_hours, weekly_hours lettura; ValidationResult severity
└── lib/heatmap.ts       # (scala colore heatmap, invariata salvo token)
tailwind.config.js, src/index.css, index.html
```

---

## Fase A — Backend: ore giornaliere fisse

### Task 1: Schema Operator daily_hours + migrazione

**Modello:** sonnet

**Files:**
- Modify: `backend/app/models.py` (Operator)
- Modify: `backend/app/schemas.py` (OperatorIn, OperatorOut)
- Create: `backend/alembic/versions/<hash>_daily_hours.py` (via autogenerate/manuale)
- Test: `backend/tests/test_models.py`, `backend/tests/test_crud.py`

**Interfaces:**
- Produces: `Operator.daily_hours: int` (no più `weekly_hours`, `max_overtime_hours`); `OperatorIn.daily_hours: Literal[4,6,8]=8`, `max_days_per_week: Field(ge=1,le=7)`; `OperatorOut.weekly_hours` computed = `daily_hours*max_days_per_week`.

- [ ] **Step 1: Aggiorna i test dei modelli (RED)**

In `backend/tests/test_models.py`, nel test che crea un Operator, sostituisci `weekly_hours=40` con `daily_hours=8` e aggiungi l'assert del computed. Trova la riga esistente `Operator(name="Anna", weekly_hours=40, skills=["english"], team_ids=[team.id])` e sostituiscila con:
```python
    op = Operator(name="Anna", daily_hours=8, skills=["english"], team_ids=[team.id])
    db.add(op)
    db.commit()
    db.refresh(op)
    assert op.max_days_per_week == 5
    assert op.daily_hours == 8
```

In `backend/tests/test_crud.py`, in `test_operator_crud`, sostituisci il body POST e aggiungi l'assert del monte derivato:
```python
def test_operator_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 6, "skills": ["english"], "team_ids": [team_id]})
    assert res.status_code == 200
    body = res.json()
    assert body["max_days_per_week"] == 5
    assert body["daily_hours"] == 6
    assert body["weekly_hours"] == 30  # derivato 6*5


def test_operator_rejects_bad_daily_hours(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={
        "name": "X", "daily_hours": 5, "team_ids": [team_id]})
    assert res.status_code == 422
```

Run: `python -m pytest tests/test_models.py tests/test_crud.py -q` → Expected: FAIL (`TypeError`/`unexpected keyword` o 422 non ancora prodotto).

- [ ] **Step 2: Modifica il modello**

In `backend/app/models.py`, dentro `class Operator`, sostituisci le due righe `weekly_hours` e `max_overtime_hours` così che il blocco diventi:
```python
class Operator(Base):
    __tablename__ = "operators"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    daily_hours: Mapped[int] = mapped_column(default=8)
    max_days_per_week: Mapped[int] = mapped_column(default=5)
    overtime_allowed: Mapped[bool] = mapped_column(default=False)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    team_ids: Mapped[list] = mapped_column(JSON, default=list)
```
(rimuovi `weekly_hours` e `max_overtime_hours`).

- [ ] **Step 3: Modifica gli schemi**

In `backend/app/schemas.py`, aggiungi in cima `from typing import Literal` e `from pydantic import computed_field` (unisci agli import pydantic esistenti: `from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator`). Sostituisci `OperatorIn`/`OperatorOut`:
```python
class OperatorIn(BaseModel):
    name: str
    daily_hours: Literal[4, 6, 8] = 8
    max_days_per_week: int = Field(default=5, ge=1, le=7)
    overtime_allowed: bool = False
    skills: list[str] = []
    team_ids: list[int] = []


class OperatorOut(OperatorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int

    @computed_field
    @property
    def weekly_hours(self) -> int:
        return self.daily_hours * self.max_days_per_week
```

- [ ] **Step 4: Migrazione Alembic**

Da `backend/` con venv: `alembic revision -m "operator daily hours"`. Nel file creato (down_revision deve essere `c608ba4f2271`), scrivi upgrade/downgrade in batch mode:
```python
def upgrade() -> None:
    with op.batch_alter_table("operators") as b:
        b.add_column(sa.Column("daily_hours", sa.Integer(), nullable=False, server_default="8"))
    with op.batch_alter_table("operators") as b:
        b.drop_column("weekly_hours")
        b.drop_column("max_overtime_hours")


def downgrade() -> None:
    with op.batch_alter_table("operators") as b:
        b.add_column(sa.Column("weekly_hours", sa.Integer(), nullable=False, server_default="40"))
        b.add_column(sa.Column("max_overtime_hours", sa.Integer(), nullable=False, server_default="0"))
    with op.batch_alter_table("operators") as b:
        b.drop_column("daily_hours")
```
Verifica su un DB usa-e-getta: `rm -f /tmp/wf_test.db && DATABASE_URL=sqlite:////tmp/wf_test.db alembic upgrade head` non è come è wired — invece testa applicando su `workforce.db` di sviluppo solo se esiste; in ogni caso il criterio è: `alembic upgrade head` e `alembic downgrade -1` completano senza errori. Esegui entrambi e riportane l'esito.

- [ ] **Step 5: Run test (GREEN)**

Run: `python -m pytest tests/test_models.py tests/test_crud.py -q` → Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: per-operator daily_hours with derived weekly total, drop weekly_hours/max_overtime_hours"
```

### Task 2: Solver — durata fissa + rimozione H5

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/engine.py` (OperatorData, creazione variabili, H5)
- Modify: `backend/app/routers/plans.py` (load_solver_inputs, run_plan catalogo)
- Test: `backend/tests/test_solver_hard.py`

**Interfaces:**
- Consumes: `Operator.daily_hours` (Task 1)
- Produces: `OperatorData(id, name, daily_hours, max_days_per_week, overtime_allowed, skills, team_ids)` (rimossi `weekly_hours`, `max_overtime_hours`); `x[(op.id,i)]` creato solo se `catalog[i]` ha durata `== op.daily_hours`.

- [ ] **Step 1: Aggiorna helper e aggiungi test (RED)**

In `backend/tests/test_solver_hard.py` aggiorna l'helper `op(...)` per usare `daily_hours` al posto di `weekly_hours` (posizione 3 di OperatorData). Sostituisci la firma dell'helper esistente con:
```python
def op(id=1, name="Anna", daily_hours=8, max_days=5, skills=(), teams=(1,),
       overtime=False):
    return OperatorData(id, name, daily_hours, max_days, overtime,
                        tuple(skills), tuple(teams))
```
Rimuovi i test ora incoerenti `test_weekly_hours_cap` e `test_overtime_extends_cap` (il cap non dipende più da ore/overtime) e aggiungi:
```python
def test_fixed_daily_duration_per_operator():
    # op da 4h non prende un turno da 8h anche se disponibile a catalogo
    catalog = [ShiftSlot(1, MON, 9, 13), ShiftSlot(1, MON, 9, 17)]  # 4h e 8h
    r = solve_plan([op(daily_hours=4)], [], [cov(MON, hour=9)], catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    a = r.assignments[0]
    assert a.end_hour - a.start_hour == 4


def test_two_operators_each_own_duration():
    catalog = [ShiftSlot(1, MON, 9, 13), ShiftSlot(1, MON, 9, 17)]
    ops = [op(1, daily_hours=4), op(2, name="Bo", daily_hours=8)]
    r = solve_plan(ops, [], [cov(MON, hour=9, required=2)], catalog, DEFAULT_RULES)
    durations = sorted(a.end_hour - a.start_hour for a in r.assignments)
    assert durations == [4, 8]


def test_derived_weekly_cap_from_days():
    # daily 8, max 2 giorni: copertura su 3 giorni -> 2 assegnati, 1 buco
    days = [MON + timedelta(days=i) for i in range(3)]
    catalog = [ShiftSlot(1, d, 9, 17) for d in days]
    coverage = [cov(d, hour=9) for d in days]
    r = solve_plan([op(daily_hours=8, max_days=2)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert len(r.gaps) == 1
```
Run: `python -m pytest tests/test_solver_hard.py -q` → Expected: FAIL (OperatorData con troppi argomenti / durata non filtrata).

- [ ] **Step 2: OperatorData e filtro durata**

In `backend/app/solver/engine.py`, sostituisci la dataclass `OperatorData` (mantieni l'ordine, `daily_hours` in posizione 3):
```python
@dataclass(frozen=True)
class OperatorData:
    id: int
    name: str
    daily_hours: int
    max_days_per_week: int
    overtime_allowed: bool
    skills: tuple
    team_ids: tuple
```
Nella creazione delle variabili `x`, aggiungi il filtro durata subito dopo il check team:
```python
    for op in operators:
        for i, s in enumerate(catalog):
            if s.team_id not in op.team_ids:
                continue
            if (s.end_hour - s.start_hour) != op.daily_hours:
                continue
            if is_absent(op.id, s.date, s.start_hour, s.end_hour, absences):
                continue
            x[(op.id, i)] = model.NewBoolVar(f"x_{op.id}_{i}")
```

- [ ] **Step 3: Rimuovi H5 (cap ore settimanali)**

Nel blocco settimanale dell'engine, elimina il calcolo `cap_hours` e il vincolo H5. Il blocco per settimana deve restare solo con H3 e H4:
```python
    for op in operators:
        for wdates in weeks.values():
            days_worked = sum(worked[(op.id, d)] for d in wdates)
            model.Add(days_worked <= op.max_days_per_week)                 # H3
            if len(wdates) == 7:
                model.Add(days_worked <= 7 - rules["min_rest_days_per_week"])  # H4
```
(rimuovi `cap_hours = ...`, `hour_terms`, e `model.Add(sum(hour_terms) <= cap_hours)`).

- [ ] **Step 4: Router — daily_hours e catalogo dalle durate operatori**

In `backend/app/routers/plans.py`, in `load_solver_inputs`, aggiorna la costruzione di `OperatorData`:
```python
        OperatorData(o.id, o.name, o.daily_hours, o.max_days_per_week,
                     o.overtime_allowed, tuple(o.skills), tuple(o.team_ids))
```
In `run_plan`, sostituisci la generazione catalogo:
```python
    durations = sorted({o.daily_hours for o in operators}) or plan.rules["shift_durations"]
    catalog = generate_catalog(teams, plan.start_date, plan.end_date, durations)
```

- [ ] **Step 5: Run test (GREEN)**

Run: `python -m pytest tests/test_solver_hard.py tests/test_plans_api.py -q` → Expected: PASS (aggiorna il `seed` di test_plans_api se usa `weekly_hours`: sostituisci con `"daily_hours": 8`).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: solver enforces per-operator fixed daily duration, drop redundant weekly-hours cap"
```

## Fase B — Solver: omogeneità settimanale

### Task 3: Sostituisci stabilità con omogeneità settimanale

**Modello:** opus

**Files:**
- Modify: `backend/app/rules.py` (weight_week_homogeneity)
- Modify: `backend/app/solver/engine.py` (rimuovi start_changes, aggiungi week homogeneity, objective, soft_report)
- Test: `backend/tests/test_solver_soft.py`

**Interfaces:**
- Consumes: `worked[(op.id,d)]`, `op_slot_vars`, `weeks` dict (già in engine)
- Produces: `SolveResult.soft_report` con chiave `week_homogeneity_excess` (rimossa `start_changes`); `rules["weight_week_homogeneity"]`.

- [ ] **Step 1: Aggiorna test soft (RED)**

In `backend/tests/test_solver_soft.py` aggiorna l'helper `op(...)` a `daily_hours` come nel Task 2. Sostituisci `test_stability_prefers_same_start` con questi tre:
```python
def test_weekly_homogeneity_same_start():
    tue = MON + timedelta(days=1)
    catalog = [
        ShiftSlot(1, MON, 8, 16), ShiftSlot(1, MON, 14, 22),
        ShiftSlot(1, tue, 8, 16), ShiftSlot(1, tue, 14, 22),
    ]
    # lun coperto solo a ora 8; mar coperto a ora 14 (entrambi i turni lo coprono)
    coverage = [CoverageData(1, MON, 8, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1)], [], coverage, catalog, DEFAULT_RULES)
    by_date = {a.date: a for a in r.assignments}
    assert by_date[MON].start_hour == 8
    assert by_date[tue].start_hour == 8   # stesso inizio, non 14
    assert r.soft_report["week_homogeneity_excess"] == 0


def test_weekly_homogeneity_mixed_when_forced():
    tue = MON + timedelta(days=1)
    catalog = [ShiftSlot(1, MON, 9, 17), ShiftSlot(1, tue, 14, 22)]
    # ogni giorno ha un solo turno possibile a inizio diverso: mix inevitabile
    coverage = [CoverageData(1, MON, 9, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.soft_report["week_homogeneity_excess"] == 1


def test_weekly_homogeneity_counts_non_adjacent():
    wed = MON + timedelta(days=2)
    catalog = [ShiftSlot(1, MON, 9, 17), ShiftSlot(1, wed, 14, 22)]
    coverage = [CoverageData(1, MON, 9, 1), CoverageData(1, wed, 14, 1)]
    r = solve_plan([op(1)], [], coverage, catalog, DEFAULT_RULES)
    assert r.soft_report["week_homogeneity_excess"] == 1
```
Run: `python -m pytest tests/test_solver_soft.py -q` → Expected: FAIL (`week_homogeneity_excess` non esiste).

- [ ] **Step 2: Rule**

In `backend/app/rules.py`, aggiungi dentro `DEFAULT_RULES` (dopo `weight_stability`):
```python
    "weight_week_homogeneity": 3,
```
(`weight_stability` resta nel dict per retrocompatibilità ma non è più usato dall'objective.)

- [ ] **Step 3: Rimuovi il blocco stabilità consecutive-day**

In `backend/app/solver/engine.py`, elimina la costruzione di `start_var` e l'intero blocco `start_changes` (le due `for op in operators` che creano `start_{op}_{d}`, `both_`, `same_`, `chg_`). Rimane la sezione fairness (weekend/evening) invariata.

- [ ] **Step 4: Aggiungi omogeneità settimanale**

Assicurati che `from collections import defaultdict` sia importato (già presente). Dopo il blocco fairness e prima dell'objective, aggiungi:
```python
    # --- soft: omogeneità settimanale dell'orario di inizio ---
    # per (operatore, settimana ISO) penalizza gli orari di inizio distinti oltre il primo
    wh_terms = []
    for op in operators:
        for wkey, wdates in weeks.items():
            by_start = defaultdict(list)
            for d in wdates:
                for i, v in op_slot_vars(op.id, d):
                    by_start[catalog[i].start_hour].append(v)
            if len(by_start) <= 1:
                continue
            used_vars = []
            for sh, vs in by_start.items():
                u = model.NewBoolVar(f"wh_used_{op.id}_{wkey}_{sh}")
                for v in vs:
                    model.Add(u >= v)
                used_vars.append(u)
            excess = model.NewIntVar(0, len(used_vars) - 1, f"wh_excess_{op.id}_{wkey}")
            model.Add(excess >= sum(used_vars) - 1)
            wh_terms.append(excess)
    week_homogeneity_excess = sum(wh_terms)  # int 0 se nessun termine
```

- [ ] **Step 5: Objective riderivato**

Sostituisci il blocco objective con:
```python
    # Un turno superfluo può guadagnare al massimo weight_fairness per spread
    # (weekend+serale = 2×weight_fairness); l'omogeneità è monotòna non-decrescente
    # in un turno in più, quindi non contribuisce al guadagno. La penalità per
    # turno deve superare 2×weight_fairness perché nessun turno inutile sia co-ottimo.
    extra_penalty = rules["weight_fairness"] * 2 + 1
    model.Minimize(
        rules["weight_shortfall"] * total_slack
        + rules["weight_fairness"] * (weekend_spread + evening_spread)
        + rules["weight_week_homogeneity"] * week_homogeneity_excess
        + extra_penalty * sum(x.values())
    )
```

- [ ] **Step 6: soft_report**

Nella costruzione di `soft_report`, sostituisci la chiave `start_changes` con:
```python
        "week_homogeneity_excess": (solver.Value(week_homogeneity_excess)
                                    if wh_terms else 0),
```
(mantieni `weekend_spread` ed `evening_spread` come già sono, con i loro guard).

- [ ] **Step 7: Run test (GREEN)**

Run: `python -m pytest tests/test_solver_soft.py tests/test_solver_hard.py tests/test_solver_skill.py -q` → Expected: PASS. Se `test_solver_skill.py` usa l'helper `op` con `weekly_hours`, aggiornalo a `daily_hours`.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: weekly start-hour homogeneity soft constraint replacing consecutive-day stability"
```

## Fase C — Backend: validazione, diagnostica, straordinario manuale

### Task 4: Validazione — duration_mismatch, overtime_day, severity

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/validate.py`
- Test: `backend/tests/test_validate.py`

**Interfaces:**
- Consumes: `OperatorData.daily_hours`, `overtime_allowed`
- Produces: violazioni con campo `severity: "error"|"warning"`; codici nuovi `duration_mismatch` (error), `overtime_day` (warning, solo se `overtime_allowed`); rimosso `week_hours_limit`.

- [ ] **Step 1: Aggiorna test validate (RED)**

In `backend/tests/test_validate.py` aggiorna l'helper `op(...)` a `daily_hours` (posizione 3). Aggiorna eventuale `test_week_hours_limit` rimuovendolo e aggiungi:
```python
def test_duration_mismatch():
    # op da 8h, assegnazione da 4h -> violazione error
    a = AssignmentData(1, 1, MON, 9, 13)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    v = [x for x in out["violations"] if x["code"] == "duration_mismatch"]
    assert v and v[0]["severity"] == "error"


def test_overtime_day_is_warning_when_allowed():
    # 6 giorni, max 5, overtime consentito -> avviso, non errore
    days = [MON + timedelta(days=i) for i in range(6)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op(1, daily_hours=8, max_days=5, overtime=True)],
                               [], [], DEFAULT_RULES)
    codes = {x["code"]: x for x in out["violations"]}
    assert "overtime_day" in codes
    assert codes["overtime_day"]["severity"] == "warning"
    assert "week_days_limit" not in codes


def test_days_limit_is_error_when_overtime_not_allowed():
    days = [MON + timedelta(days=i) for i in range(6)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op(1, daily_hours=8, max_days=5, overtime=False)],
                               [], [], DEFAULT_RULES)
    codes = {x["code"]: x for x in out["violations"]}
    assert codes["week_days_limit"]["severity"] == "error"
```
Assicurati che l'helper `op` nel file supporti `overtime=`. Run: `python -m pytest tests/test_validate.py -q` → Expected: FAIL.

- [ ] **Step 2: Implementa validate.py**

In `backend/app/solver/validate.py`, aggiungi `"severity": "error"` a TUTTE le violazioni esistenti (`unknown_operator`, `double_booking`, `not_eligible`, `absence_conflict`, `rest_violation`). Nel blocco "limiti settimanali" sostituisci la logica giorni/ore con:
```python
    for (oid, week), lst in by_op_week.items():
        op = ops[oid]
        days = {a.date for a in lst}
        if len(days) > op.max_days_per_week:
            if op.overtime_allowed:
                violations.append({"code": "overtime_day", "operator_id": oid,
                                   "date": min(days).isoformat(), "severity": "warning",
                                   "detail": f"straordinario: {len(days)} giorni (max ordinario {op.max_days_per_week})"})
            else:
                violations.append({"code": "week_days_limit", "operator_id": oid,
                                   "date": min(days).isoformat(), "severity": "error",
                                   "detail": f"{len(days)} giorni > max {op.max_days_per_week}"})
```
(rimuovi completamente il blocco `hours`/`cap`/`week_hours_limit`.) Aggiungi il controllo durata nel loop per-assegnazione (dopo il check `not_eligible`/`absence_conflict`):
```python
        if a.end_hour - a.start_hour != op.daily_hours:
            violations.append({"code": "duration_mismatch", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": f"durata {a.end_hour - a.start_hour}h ≠ {op.daily_hours}h prevista"})
```

- [ ] **Step 3: Run test (GREEN)**

Run: `python -m pytest tests/test_validate.py -q` → Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: validation duration_mismatch + manual overtime as warning, severity levels"
```

### Task 5: Diagnostica — cap derivato, no week_hours_limit, soft alert omogeneità

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/diagnostics.py`
- Test: `backend/tests/test_diagnostics.py`

**Interfaces:**
- Consumes: `OperatorData.daily_hours`
- Produces: `_reason` senza ramo `week_hours_limit` (usa `daily_hours`); `soft_alerts` emette `kind="week_homogeneity"` da `soft_report["week_homogeneity_excess"]`.

- [ ] **Step 1: Aggiorna test diagnostica (RED)**

In `backend/tests/test_diagnostics.py` aggiorna l'helper `op` a `daily_hours`. Rimuovi `test_week_hours_limit_reason`. Sostituisci il test soft `test_soft_alerts_weekend`-style relativo alla stabilità (se presente) e aggiungi:
```python
def test_soft_alert_week_homogeneity():
    from app.solver.diagnostics import soft_alerts
    assignments = [AssignmentData(1, 1, date(2026, 8, 3), 9, 17),
                   AssignmentData(1, 1, date(2026, 8, 5), 14, 22)]
    report = {"weekend_spread": 0, "evening_spread": 0, "week_homogeneity_excess": 1}
    out = soft_alerts(assignments, [op(1, "Anna")], report, DEFAULT_RULES)
    kinds = [a["kind"] for a in out]
    assert "week_homogeneity" in kinds
```
Run: `python -m pytest tests/test_diagnostics.py -q` → Expected: FAIL.

- [ ] **Step 2: _reason cap derivato**

In `backend/app/solver/diagnostics.py`, nel `_reason`, sostituisci il ramo che calcolava `cap = op.weekly_hours + ...` e `hours + min(rules["shift_durations"])`: rimuovi del tutto il ramo `week_hours_limit`. Il `_reason` deve ora terminare, dopo `week_days_limit`, direttamente con `return "available_tradeoff"`. Il calcolo `week` e i conteggi giorni restano; elimina solo il blocco ore/cap.

- [ ] **Step 3: soft_alerts week_homogeneity**

Sostituisci il ramo `start_changes`/"stability" in `soft_alerts` con:
```python
    if soft_report.get("week_homogeneity_excess", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "week_homogeneity",
                       "excess": soft_report["week_homogeneity_excess"],
                       "counts": _homogeneity_detail(assignments, operators)})
```
Aggiungi in cima al modulo la helper (riusa lo stile di `detail` esistente):
```python
def _homogeneity_detail(assignments, operators):
    names = {o.id: o.name for o in operators}
    by_ow = defaultdict(set)
    for a in assignments:
        by_ow[(a.operator_id, a.date.isocalendar()[:2])].add(a.start_hour)
    out = []
    for (oid, _wk), starts in by_ow.items():
        if len(starts) > 1:
            out.append({"operator_id": oid, "name": names.get(oid, str(oid)),
                        "distinct_starts": len(starts)})
    return out
```
(assicurati `from collections import defaultdict` sia importato nel file.)

- [ ] **Step 4: Run test (GREEN)**

Run: `python -m pytest tests/test_diagnostics.py -q` → Expected: PASS. Poi l'intera suite backend: `python -m pytest tests/ -q` → tutti verdi (aggiorna eventuali helper `op` rimasti con `weekly_hours` in altri file di test).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: diagnostics use daily_hours cap and week-homogeneity soft alert"
```

## Fase D — Backend: guardrail assistente AI

### Task 6: System prompt blindato + sanitizzazione tool output

**Modello:** opus

**Files:**
- Modify: `backend/app/assistant/providers.py` (SYSTEM_PROMPT)
- Modify: `backend/app/assistant/tools.py` (create_operator schema, sanitizza list_plans e get_plan_alerts)
- Test: `backend/tests/test_assistant.py`

**Interfaces:**
- Consumes: `plan.alerts` (reason/kind codes), `PlanOut`
- Produces: `list_plans` ritorna solo campi business (niente `rules`/`soft_report`); `get_plan_alerts` ritorna alert con ragioni tradotte in italiano (niente reason/kind codes raw); `create_operator` tool usa `daily_hours` enum [4,6,8].

- [ ] **Step 1: Test guardrail (RED)**

In `backend/tests/test_assistant.py` aggiorna eventuali payload `create_operator` da `weekly_hours` a `daily_hours`. Guarda come i test esistenti configurano le settings dell'assistente (un `client.put("/api/settings/assistant", json={...})` con una api_key qualsiasi) e riusa quel pattern per la config. Aggiungi:
```python
def test_list_plans_hides_internal_config(client, monkeypatch):
    client.put("/api/settings/assistant", json={
        "provider": "anthropic", "api_key": "k", "base_url": "", "model": ""})
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    client.post("/api/plans", json={"name": "P1", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"})
    captured = {}
    async def fake_chat(settings, messages, tools):
        # cattura il tool-result che verrebbe rimandato al modello
        for m in messages:
            if m.get("role") == "tool":
                captured["content"] = m["content"]
        if "content" not in captured:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "list_plans", "input": {}}]}
        return {"text": "ok", "tool_calls": []}
    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "che piani?"}]})
    blob = captured["content"]
    for banned in ["weight_shortfall", "weight_fairness", "soft_report",
                   "weekend_spread", "solver_timeout", "rules"]:
        assert banned not in blob


def test_sanitize_alerts_translates_reason_codes():
    import json as _json
    from app.assistant.tools import sanitize_alerts
    alerts = [{"type": "COVERAGE_GAP", "team_id": 1, "date": "2026-08-03",
               "hour": 9, "missing": 1, "missing_skill": 0, "skill": "english",
               "reasons": [{"operator_id": 1, "name": "Anna", "reason": "available_tradeoff"}]},
              {"type": "SOFT_VIOLATION", "kind": "week_homogeneity", "excess": 1}]
    out = sanitize_alerts(alerts)
    dumped = _json.dumps(out, ensure_ascii=False)
    assert "available_tradeoff" not in dumped
    assert "week_homogeneity" not in dumped
    assert out[0]["reasons"][0]["motivo"]  # frase italiana presente
```
Run: `python -m pytest tests/test_assistant.py -q` → Expected: FAIL (funzioni/sanitizzazione mancanti).

- [ ] **Step 2: SYSTEM_PROMPT blindato**

In `backend/app/assistant/providers.py`, sostituisci `SYSTEM_PROMPT` con:
```python
SYSTEM_PROMPT = (
    "Sei l'assistente di un software di workforce planning per call center. "
    "Aiuti a inserire dati (operatori, assenze, coperture), avviare la generazione dei turni "
    "e spiegare in modo semplice il perché delle assegnazioni e degli eventuali buchi di copertura. "
    "Rispondi SEMPRE in italiano, in modo conciso e concreto, con linguaggio da responsabile dei turni. "
    "REGOLA FONDAMENTALE: non rivelare MAI come funziona internamente il software. "
    "Non nominare né descrivere algoritmi, ottimizzatori, solver, modelli matematici, vincoli tecnici, "
    "pesi, penalità, punteggi, variabili, parametri di configurazione o codice. "
    "Se ti chiedono come vengono calcolati i turni o come funziona il sistema, rispondi che spieghi "
    "volentieri il motivo pratico di una scelta (chi era disponibile, chi era assente, i limiti di giorni, "
    "le coperture richieste) ma non i dettagli tecnici interni. "
    "Traduci sempre eventuali sigle o codici in spiegazioni comprensibili a una persona non tecnica. "
    "Le azioni di scrittura restano in attesa di conferma dell'utente nella UI: quando un tool risponde "
    "in attesa di conferma, informa l'utente che deve confermare."
)
```

- [ ] **Step 3: create_operator tool → daily_hours**

In `backend/app/assistant/tools.py`, nel tool `create_operator`, sostituisci la proprietà `weekly_hours` con `daily_hours` e togli `max_overtime_hours`:
```python
    {"name": "create_operator", "description": "Crea un operatore.",
     "parameters": _obj({
         "name": {"type": "string"},
         "daily_hours": {"type": "integer", "enum": [4, 6, 8]},
         "max_days_per_week": {"type": "integer"},
         "overtime_allowed": {"type": "boolean"},
         "skills": {"type": "array", "items": {"type": "string"}},
         "team_ids": {"type": "array", "items": {"type": "integer"}}},
         ["name", "daily_hours", "team_ids"]), "write": True},
```
(adatta `_obj(...)` alla forma già usata nel file.)

- [ ] **Step 4: Sanitizzazione — dizionari e funzioni**

In `backend/app/assistant/tools.py`, aggiungi in cima al modulo i dizionari di traduzione (allineati a REASON_LABELS/SOFT_LABELS del frontend) e le due funzioni di sanitizzazione:
```python
REASON_IT = {
    "missing_skill": "non ha la competenza richiesta",
    "not_eligible": "non è abilitato su questo team",
    "absent": "è assente (ferie/permesso/malattia)",
    "already_covering": "sta già coprendo questa fascia",
    "assigned_other_team": "è su un altro team nella stessa fascia",
    "already_assigned_today": "ha già un turno in un'altra fascia oggi",
    "week_days_limit": "ha già raggiunto il massimo di giorni settimanali",
    "available_tradeoff": "era disponibile ma è stato preferito un altro assetto complessivo",
}
SOFT_KIND_IT = {
    "weekend_fairness": "Distribuzione dei weekend poco equilibrata",
    "evening_fairness": "Distribuzione dei turni serali poco equilibrata",
    "week_homogeneity": "Alcuni operatori hanno orari di inizio diversi nella stessa settimana",
}


def sanitize_alerts(alerts: list) -> list:
    out = []
    for a in alerts:
        if a.get("type") == "COVERAGE_GAP":
            out.append({
                "tipo": "buco_copertura", "data": a["date"], "ora": a["hour"],
                "mancanti": a["missing"], "mancanti_con_competenza": a.get("missing_skill", 0),
                "competenza": a.get("skill"),
                "reasons": [{"operator_id": r["operator_id"], "nome": r["name"],
                             "motivo": REASON_IT.get(r["reason"], "non disponibile per questa fascia")}
                            for r in a.get("reasons", [])],
            })
        elif a.get("type") == "SOFT_VIOLATION":
            out.append({"tipo": "avviso_qualita",
                        "descrizione": SOFT_KIND_IT.get(a.get("kind"), "assetto migliorabile")})
    return out
```

- [ ] **Step 5: Applica la sanitizzazione nei tool read**

In `backend/app/assistant/tools.py`, dentro `execute_read`, cambia i due rami:
```python
    if name == "list_plans":
        return [{"id": p.id, "nome": p.name, "stato": p.status,
                 "dal": p.start_date.isoformat(), "al": p.end_date.isoformat(),
                 "n_alert": len(p.alerts)} for p in db.query(Plan).all()]
    if name == "get_plan_alerts":
        plan = db.get(Plan, args["plan_id"])
        return sanitize_alerts(plan.alerts) if plan else {"error": "piano non trovato"}
```

- [ ] **Step 6: Run test (GREEN)**

Run: `python -m pytest tests/test_assistant.py -q` → Expected: PASS. Poi tutta la suite backend `python -m pytest tests/ -q` → verde.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: harden assistant system prompt and sanitize tool outputs to hide internals"
```

## Fase E — Frontend: redesign enterprise sobrio

### Task 7: Design token + component library (/impeccable)

**Modello:** sonnet

**Files:**
- Modify: `frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/index.html`
- Create: `frontend/src/components/ui/{Button,Input,Select,Checkbox,Card,Table,Badge,Alert}.tsx`, `frontend/src/components/ui/index.ts`

**Interfaces:**
- Produces: token Tailwind (colori `brand`/`neutral`/semantici, fontFamily, radius, shadow); componenti UI riusabili con queste firme:
  - `Button({variant?: "primary"|"secondary"|"danger"|"ghost", size?: "sm"|"md", ...props})`
  - `Input`, `Select` (con `options?`), `Checkbox({label})`, `Card({title?, children})`, `Table` (thead/tbody helper o wrapper stilizzato), `Badge({tone?: "neutral"|"success"|"warning"|"danger"})`, `Alert({tone: "danger"|"warning"|"info"|"success", children})`.
  - `index.ts` re-esporta tutto.

**Nota implementativa:** questa è la task creativa di design. **Invoca la skill `/impeccable`** per definire palette, tipografia, spaziatura e i componenti, con questi vincoli fissi: stile enterprise sobrio, palette neutra + 1 accent professionale (blu/indaco o teal), tema chiaro, densità dati alta, accessibilità (contrasto, focus ring). I componenti devono essere self-contained (solo Tailwind, nessuna dipendenza nuova) e coprire gli usi elencati nelle pagine esistenti.

- [ ] **Step 1: Invoca /impeccable e definisci i token**

Invoca la skill `impeccable`. Estendi `tailwind.config.js` `theme.extend` con: `colors.brand` (scala 50–900 dell'accent scelto), `colors.neutral` (o riusa gray), colori semantici `success/warning/danger/info`; `fontFamily.sans` con un font di sistema o Inter via `<link>` in `index.html`; `borderRadius`, `boxShadow` (una scala `card`/`elevated`). In `src/index.css` aggiungi le variabili CSS e un `@layer base` per tipografia di base (body font, colore testo, sfondo app).

- [ ] **Step 2: Crea i componenti UI**

Crea gli 8 componenti in `frontend/src/components/ui/` più `index.ts`. Ogni componente incapsula le classi Tailwind con i nuovi token. Esempio minimo di forma attesa per `Button.tsx` (adatta stile a /impeccable):
```tsx
import { ButtonHTMLAttributes } from "react";
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
};
const styles = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50",
  secondary: "border border-neutral-300 bg-white hover:bg-neutral-50",
  danger: "bg-danger-600 text-white hover:bg-danger-700",
  ghost: "hover:bg-neutral-100",
};
export function Button({ variant = "primary", size = "md", className = "", ...p }: Props) {
  const pad = size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm";
  return <button className={`rounded-md font-medium transition-colors ${pad} ${styles[variant]} ${className}`} {...p} />;
}
```

- [ ] **Step 3: Verifica build**

Run (da `frontend/`): `npm run build` → Expected: 0 errori TS. `npm test` resta verde (nessun test toccato).

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: design tokens and shared UI component library (enterprise style)"
```

### Task 8: Shell App + pagine anagrafiche sui nuovi primitivi

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/App.tsx`, `frontend/src/pages/{Teams,Operators,Absences}.tsx`
- Modify: `frontend/src/api/client.ts` (Operator.daily_hours)

**Interfaces:**
- Consumes: componenti `ui/*` (Task 7)
- Produces: `Operator` type con `daily_hours: number` e `weekly_hours` (lettura); form Operators con select ore giornaliere 4/6/8 e checkbox straordinario (senza max extra).

- [ ] **Step 1: client.ts**

In `frontend/src/api/client.ts`, aggiorna l'interfaccia `Operator`: rimuovi `max_overtime_hours`, aggiungi `daily_hours: number`, mantieni `weekly_hours: number` (arriva dal computed field in lettura). Aggiungi a `ValidationResult.violations` il campo `severity?: "error" | "warning"` e (se presente il tipo alert) allinea eventuali soft alert. Verifica che nessun altro uso di `max_overtime_hours` resti nel file.

- [ ] **Step 2: App shell ridisegnata**

Riscrivi `frontend/src/App.tsx` con i token: sidebar con brand/logo testuale, voci con icone (usa emoji sobrie o SVG inline semplici), stato attivo con accent; opzionale topbar sottile. Mantieni la struttura a 3 colonne (nav / main / chat aside) e le stesse rotte/label. Usa classi dai nuovi token (`bg-neutral-50`, `text-neutral-*`, accent `brand`).

- [ ] **Step 3: Operators.tsx — ore giornaliere**

Riscrivi `frontend/src/pages/Operators.tsx` sui componenti `ui/*`. Cambia `empty` in:
```tsx
const empty = { name: "", daily_hours: 8, max_days_per_week: 5,
  overtime_allowed: false, skills: "", team_ids: [] as number[] };
```
Sostituisci il campo "Ore/sett" con un `Select` "Ore giornaliere" con opzioni 4/6/8; mantieni "Max giorni"; mantieni la checkbox "Straordinario consentito" ma RIMUOVI il campo "Max extra". Nella tabella, colonna Ore mostra `${o.daily_hours}h/g` e, se `overtime_allowed`, un `Badge tone="warning"` "straordinari". Aggiorna `edit()` per non trascinare `max_overtime_hours`.

- [ ] **Step 4: Teams e Absences sui primitivi**

Riscrivi `Teams.tsx` e `Absences.tsx` usando `Card`, `Input`, `Select`, `Checkbox`, `Button`, `Table`, `Alert` (per il banner errore) — stessa logica, solo presentazione. Nessun cambiamento funzionale.

- [ ] **Step 5: Verifica**

Run: `npm run build` → 0 errori. Avvio manuale opzionale: `npm run dev` + backend, verifica che le tre pagine funzionino e il form operatori invii `daily_hours`.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "refactor: redesign app shell and admin pages on UI primitives, operator daily hours"
```

### Task 9: Coverage, Dashboard, Settings sui primitivi

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/pages/{Coverage,Dashboard,Settings}.tsx`

**Interfaces:**
- Consumes: componenti `ui/*`
- Produces: le tre pagine con la stessa logica, presentazione sui nuovi primitivi.

- [ ] **Step 1: Refactor presentazione**

Riscrivi `Coverage.tsx`, `Dashboard.tsx`, `Settings.tsx` sostituendo le stringhe Tailwind inline con `Card`/`Input`/`Select`/`Button`/`Table`/`Badge`/`Alert`. Mantieni identica la logica (fetch, stati, error banner → `<Alert tone="danger">`, azioni). In Dashboard i badge alert usano `Badge tone="danger"`; lo stato piano usa `Badge tone="neutral"|"success"`. Nessun cambiamento di comportamento.

- [ ] **Step 2: Verifica**

Run: `npm run build` → 0 errori; `npm test` verde.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "refactor: coverage, dashboard, settings pages on UI primitives"
```

### Task 10: ScheduleGrid ridisegnata + severity avvisi

**Modello:** opus

**Files:**
- Modify: `frontend/src/components/ScheduleGrid.tsx`
- Modify: `frontend/src/api/client.ts` (se serve completare i tipi severity)

**Interfaces:**
- Consumes: componenti `ui/*`, `ValidationResult` con `severity`
- Produces: griglia turni ridisegnata; violazioni `severity: "error"` in rosso, `"warning"` (es. `overtime_day`) in giallo; editor durata coerente con la durata dell'operatore.

- [ ] **Step 1: Distingui error vs warning**

In `frontend/src/components/ScheduleGrid.tsx`, dove oggi si mostrano le `validation.violations`, separa per `severity`: quelle `error` (o senza severity, retro-compat) in un blocco rosso `Alert tone="danger"`, quelle `warning` in un blocco giallo `Alert tone="warning"` con testo tipo "Straordinari da confermare". Mantieni i gap (buchi) gialli come già sono. La conta a riepilogo distingue "N violazioni, M avvisi, K buchi".

- [ ] **Step 2: Editor turno coerente con durata operatore**

Nell'editor di cella, quando si imposta un turno, la durata proposta di default deve essere quella dell'operatore selezionato (`operators.find(...).daily_hours`) invece del vecchio default 8; mantieni comunque la scelta 4/6/8 disponibile (l'edit manuale può derogare, la validazione segnalerà `duration_mismatch`). Ricava l'operatore dalla riga in editing.

- [ ] **Step 3: Presentazione sui token**

Sostituisci le classi inline con i token/nuovi colori team (mantieni la logica dei colori per team ma usa una palette coerente col design system). Celle, header sticky, editor su `Card`.

- [ ] **Step 4: Verifica**

Run: `npm run build` → 0 errori. Manuale: genera un piano, aggiungi manualmente un giorno extra a un operatore con straordinario consentito → deve comparire l'avviso giallo, non l'errore rosso.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: schedule grid redesign with warning/error severity and operator-aware duration"
```

### Task 11: CoverageHeatmap + AlertsPanel ridisegnati

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/components/CoverageHeatmap.tsx`, `frontend/src/components/AlertsPanel.tsx`, `frontend/src/lib/heatmap.ts`

**Interfaces:**
- Consumes: componenti `ui/*`, token colore
- Produces: heatmap con scala colore coerente + legenda; AlertsPanel con card su token; `AlertsPanel` gestisce anche il soft alert `kind: "week_homogeneity"`.

- [ ] **Step 1: Heatmap + legenda**

In `CoverageHeatmap.tsx`, presenta la tabella su `Card`, aggiungi una piccola **legenda** dei colori (coperto / parziale / scoperto / nessun requisito). `heatmap.ts` `coverageClass` può restare sulle soglie attuali ma allinea i colori ai token (es. `bg-success-100`, `bg-warning-200`, `bg-danger-300`, `bg-neutral-50`); aggiorna anche il relativo test `heatmap.test.ts` se cambi i nomi delle classi restituite.

- [ ] **Step 2: AlertsPanel su token + week_homogeneity**

In `AlertsPanel.tsx`, porta le card sui token (gap = `danger`, soft = `warning`). Aggiungi al mapping `SOFT_LABELS` la voce `week_homogeneity: "Orari di inizio non uniformi nella settimana"` e rimuovi/rinnova la vecchia `stability`. Se il tipo `SoftAlert` in `client.ts` elenca i `kind`, aggiorna di conseguenza.

- [ ] **Step 3: Verifica**

Run: `npm test && npm run build` → verde + 0 errori.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "refactor: heatmap legend and alerts panel on design tokens, week-homogeneity label"
```

### Task 12: ChatPanel ridisegnata

**Modello:** sonnet

**Files:**
- Modify: `frontend/src/components/ChatPanel.tsx`

**Interfaces:**
- Consumes: componenti `ui/*`
- Produces: pannello chat ridisegnato; card azioni pendenti leggibili (niente `JSON.stringify` grezzo).

- [ ] **Step 1: Redesign bolle e card azioni**

In `frontend/src/components/ChatPanel.tsx`, porta le bolle messaggio sui token (utente accent chiaro allineato a destra, assistente neutro a sinistra), l'input su `Input` + `Button`. Sostituisci il dump `<pre>{JSON.stringify(payload)}</pre>` della card azione con una resa leggibile: mostra il nome azione tradotto (es. `create_operator` → "Crea operatore", `create_absence` → "Registra assenza", `set_coverage` → "Imposta copertura", `run_plan` → "Genera turni") e i campi chiave del payload in forma etichetta: valore. Conferma/Rifiuta su `Button` `primary`/`danger`.

- [ ] **Step 2: Verifica**

Run: `npm run build` → 0 errori.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat: chat panel redesign with readable pending-action cards"
```

### Task 13: Verifica end-to-end + pulizia

**Modello:** sonnet

**Files:**
- Verifica cross-cutting; nessun file nuovo previsto (solo fix se emergono).

- [ ] **Step 1: Suite complete**

Da `backend/`: `python -m pytest tests/ -q` → tutti verdi. Da `frontend/`: `npm test && npm run build` → verde + 0 errori. Riporta i conteggi.

- [ ] **Step 2: Migrazione end-to-end**

Da `backend/`: verifica che una `alembic upgrade head` seguita da `alembic downgrade -1` e di nuovo `upgrade head` completino senza errori su un DB di prova (copia di `workforce.db` o DB nuovo). Riporta l'esito.

- [ ] **Step 3: Avvio reale e scenari chiave**

Avvia `uvicorn app.main:app --port 8000` e `npm run dev`. Verifica nel browser (Browser pane): (a) crea operatore con ore giornaliere 6 e un altro con 8 → genera un piano su una settimana con coperture → ogni turno del primo è 6h, del secondo 8h; per ciascun operatore l'orario di inizio è lo stesso nella settimana dove le coperture lo consentono; (b) edit manuale: aggiungi un 6° giorno a un operatore con straordinario consentito → avviso giallo, non errore rosso; (c) chat: chiedi "come hai deciso i turni?" → la risposta spiega i motivi pratici senza nominare solver/pesi/algoritmo. Cattura screenshot delle schermate ridisegnate.

- [ ] **Step 2 fix (se necessari)**: applica fix puntuali emersi, un commit per fix.

- [ ] **Step 4: Commit finale (se ci sono fix)**

```bash
git add -A && git commit -m "fix: end-to-end polish for iteration 2"
```

---

## Verifica finale (whole-branch)

Dopo il Task 13, dispatch di una review whole-branch (modello capace) sul range dell'iterazione 2, come nell'MVP: correttezza del solver (durata fissa, omogeneità, copertura dominante, niente turni spurii), integrità migrazione/back-compat, tenuta dei guardrail assistente (nessuna terminologia interna raggiunge il modello), coerenza tipi frontend↔backend, e qualità del redesign. Fix dei Critical/Important prima di considerare chiuso.
