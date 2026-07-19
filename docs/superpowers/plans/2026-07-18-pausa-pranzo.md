# Pausa pranzo turni 8h — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** I turni da 8 ore hanno sempre 1 ora di pausa pranzo (dopo 3/4/5 ore di lavoro); span 9h, l'ora di pausa non copre, il solver sceglie la posizione. Turni 4/6h restano contigui.

**Architecture:** Un turno da 8h è uno `ShiftSlot` di span 9 con campo `break_hour` (ora di pausa). Ore lavorate = `(end-start) - (1 se break)`. Il catalogo genera 3 varianti per turno 8h (pausa dopo 3/4/5h); il solver sceglie via copertura-con-slack (lo scaglionamento emerge, nessun vincolo extra). `break_hour` si propaga a `AssignmentData`, `Assignment` (DB), schemi, validazione, diagnostica, frontend.

**Tech Stack:** Python 3.11, FastAPI, SQLAlchemy 2, Alembic, OR-Tools CP-SAT, pytest. React 18, Vite 5, Tailwind 3, vitest.

**Piano approvato:** `/Users/pasquale/.claude/plans/bisogna-inserire-una-specifica-velvet-pnueli.md`

## Orchestrazione

Fable orchestratore; subagente fresco per task. **Modello:** `opus` per Task 2/4/5, `sonnet` per Task 1/3/6. Ordine sequenziale 1→6. Branch `feat/mvp`.

## Global Constraints

- Turno 8h = **span 9** (8 lavorate + 1 pausa). `daily_hours=8` = ore lavorate.
- Pausa: durate in `BREAK_DURATIONS = {8}`, offset in `BREAK_OFFSETS = (3, 4, 5)`, lunga 1h. `break_hour = start + offset`. Turni 4/6h: `break_hour = None`.
- Ore lavorate di uno slot/assegnazione = `(end_hour - start_hour) - (1 if break_hour is not None else 0)`.
- Durante l'ora di pausa l'operatore NON copre: copertura conta l'operatore se `start <= hour < end AND hour != break_hour`.
- `break_hour` è l'ultimo campo con default `None` su `ShiftSlot` e `AssignmentData` → i costruttori posizionali esistenti restano validi.
- Commit convenzionali. Test in-memory SQLite (`create_all`).

## Mappa file

```
backend/app/solver/catalog.py      # ShiftSlot.break_hour, worked_hours, BREAK_*, generate_catalog varianti
backend/app/solver/engine.py       # filtro worked_hours, copertura esclude pausa, AssignmentData.break_hour, extraction
backend/app/models.py              # Assignment.break_hour + migrazione
backend/app/schemas.py             # AssignmentIn.break_hour + validator
backend/app/solver/validate.py     # duration worked, break_invalid, copertura esclude pausa
backend/app/solver/diagnostics.py  # already_covering esclude pausa
backend/app/routers/plans.py       # threading break_hour save/load
frontend/src/api/client.ts         # Assignment.break_hour
frontend/src/components/ScheduleGrid.tsx     # cella pausa + editor + save
frontend/src/components/CoverageHeatmap.tsx  # planned esclude pausa
```

---

### Task 1: Catalogo — ShiftSlot.break_hour + varianti pausa

**Modello:** sonnet

**Files:**
- Modify: `backend/app/solver/catalog.py`
- Test: `backend/tests/test_catalog.py`

**Interfaces:**
- Produces: `ShiftSlot(team_id, date, start_hour, end_hour, break_hour=None)`; `BREAK_DURATIONS={8}`, `BREAK_OFFSETS=(3,4,5)`; `worked_hours(slot)->int`; `generate_catalog` genera 3 varianti per durata 8, contigue per 4/6.

- [ ] **Step 1: Test (RED)**

In `backend/tests/test_catalog.py` aggiungi:
```python
from app.solver.catalog import BREAK_OFFSETS, ShiftSlot, generate_catalog, worked_hours
from types import SimpleNamespace
from datetime import date


def _team(service_hours):
    return SimpleNamespace(id=1, service_hours=service_hours)


def test_eight_hour_shift_generates_break_variants():
    # lun 2026-08-03, team aperto 8-20 (finestra 12h). Un turno 8h ha span 9.
    team = _team({"mon": [8, 20]})
    cat = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [8])
    # per ogni start ammissibile (8..11, perché start+9<=20) 3 varianti pausa
    starts = sorted({s.start_hour for s in cat})
    assert starts == [8, 9, 10, 11]
    for s in cat:
        assert s.end_hour - s.start_hour == 9          # span 9
        assert s.break_hour in {s.start_hour + o for o in BREAK_OFFSETS}
        assert worked_hours(s) == 8
    # 3 varianti per ogni start
    by_start = {}
    for s in cat:
        by_start.setdefault(s.start_hour, set()).add(s.break_hour)
    assert by_start[8] == {11, 12, 13}                 # 8+3, 8+4, 8+5


def test_four_and_six_hour_shifts_have_no_break():
    team = _team({"mon": [8, 20]})
    cat = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4, 6])
    for s in cat:
        assert s.break_hour is None
        assert worked_hours(s) == s.end_hour - s.start_hour
    assert {s.end_hour - s.start_hour for s in cat} == {4, 6}
```
Run: `python -m pytest tests/test_catalog.py -q` → FAIL (import error / break_hour assente).

- [ ] **Step 2: Implementa**

Sostituisci `backend/app/solver/catalog.py` con:
```python
from dataclasses import dataclass
from datetime import date as Date, timedelta

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

# durate lavorate (in ore) che includono 1 ora di pausa pranzo, e le posizioni
# ammesse della pausa (ore di lavoro prima della pausa). La pausa dura 1 ora.
BREAK_DURATIONS = {8}
BREAK_OFFSETS = (3, 4, 5)


@dataclass(frozen=True)
class ShiftSlot:
    team_id: int
    date: Date
    start_hour: int
    end_hour: int
    break_hour: int | None = None


def worked_hours(slot: ShiftSlot) -> int:
    return (slot.end_hour - slot.start_hour) - (1 if slot.break_hour is not None else 0)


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
                if duration in BREAK_DURATIONS:
                    span = duration + 1
                    for start in range(open_h, close_h - span + 1):
                        for off in BREAK_OFFSETS:
                            catalog.append(ShiftSlot(team.id, day, start, start + span, start + off))
                else:
                    for start in range(open_h, close_h - duration + 1):
                        catalog.append(ShiftSlot(team.id, day, start, start + duration))
        day += timedelta(days=1)
    return catalog
```

- [ ] **Step 3: Run (GREEN)**

Run: `python -m pytest tests/test_catalog.py -q` → PASS.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: shift catalog generates lunch-break variants for 8h shifts"
```

### Task 2: Solver — durata lavorata, copertura esclude pausa, break_hour

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/engine.py`
- Test: `backend/tests/test_solver_hard.py`

**Interfaces:**
- Consumes: `worked_hours`, `BREAK_OFFSETS` (Task 1)
- Produces: `AssignmentData(..., break_hour=None)`; filtro var su `worked_hours(s)==op.daily_hours`; copertura salta `s.break_hour`; extraction passa `break_hour`.

- [ ] **Step 1: Test (RED)**

In `backend/tests/test_solver_hard.py` aggiungi (adatta gli helper `op`/`cov`/`slot` già presenti nel file; nota: ora gli 8h si costruiscono via `generate_catalog`, quindi importa e usalo):
```python
from types import SimpleNamespace
from app.solver.catalog import generate_catalog


def _team8():
    return SimpleNamespace(id=1, service_hours={"mon": [8, 20]})


def test_eight_hour_operator_covers_eight_of_nine_hours():
    catalog = generate_catalog([_team8()], MON, MON, [8])
    # copertura richiesta ore 8..16 (9 fasce), 1 operatore da 8h
    coverage = [cov(MON, hour=h) for h in range(8, 17)]
    r = solve_plan([op(daily_hours=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    a = r.assignments[0]
    assert a.end_hour - a.start_hour == 9
    assert a.break_hour is not None
    # copre 8 fasce su 9: esattamente 1 buco (l'ora di pausa)
    assert len(r.gaps) == 1
    assert r.gaps[0].hour == a.break_hour


def test_two_eight_hour_operators_stagger_breaks_to_cover_lunch():
    # richiesta 1 operatore per fascia 8..16; con 2 operatori da 8h le pause
    # devono scaglionarsi per non lasciare buchi
    catalog = generate_catalog([_team8()], MON, MON, [8])
    coverage = [cov(MON, hour=h, required=1) for h in range(8, 17)]
    ops = [op(1, daily_hours=8), op(2, name="Bo", daily_hours=8)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    breaks = {a.break_hour for a in r.assignments}
    assert len(breaks) == 2          # pause a ore diverse
    assert r.gaps == []              # nessun buco: le pause si coprono a vicenda
```
Run: `python -m pytest tests/test_solver_hard.py -q` → FAIL.

- [ ] **Step 2: Implementa engine.py**

In `backend/app/solver/engine.py`:
- import: `from app.solver.catalog import worked_hours`.
- `AssignmentData` — aggiungi campo finale:
```python
@dataclass(frozen=True)
class AssignmentData:
    operator_id: int
    team_id: int
    date: Date
    start_hour: int
    end_hour: int
    break_hour: int | None = None
```
- Filtro variabili (era `if (s.end_hour - s.start_hour) != op.daily_hours:`):
```python
            if worked_hours(s) != op.daily_hours:
                continue
```
- Copertura (era `if s.team_id == c.team_id and s.start_hour <= c.hour < s.end_hour:`):
```python
                if (s.team_id == c.team_id and s.start_hour <= c.hour < s.end_hour
                        and c.hour != s.break_hour):
```
- Extraction (era `AssignmentData(op_id, catalog[i].team_id, catalog[i].date, catalog[i].start_hour, catalog[i].end_hour)`):
```python
        (AssignmentData(op_id, catalog[i].team_id, catalog[i].date,
                        catalog[i].start_hour, catalog[i].end_hour, catalog[i].break_hour)
```

- [ ] **Step 3: Run (GREEN)**

Run: `python -m pytest tests/test_solver_hard.py tests/test_catalog.py -q` → PASS. (Gli altri test solver possono restare verdi: i turni 4/6h non cambiano.)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: solver excludes lunch-break hour from coverage and carries break_hour"
```

### Task 3: Storage — Assignment.break_hour (model, migrazione, schema, router)

**Modello:** sonnet

**Files:**
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/routers/plans.py`
- Create: `backend/alembic/versions/<hash>_assignment_break_hour.py`
- Test: `backend/tests/test_plans_api.py`, `backend/tests/test_models.py`

**Interfaces:**
- Consumes: `AssignmentData.break_hour` (Task 2)
- Produces: `Assignment.break_hour` colonna nullable; `AssignmentIn/Out.break_hour`; router salva/carica break_hour.

- [ ] **Step 1: Test (RED)**

In `backend/tests/test_plans_api.py`, nel test che genera un piano con un operatore, aggiorna il `seed`/scenario per usare un team aperto ≥9h e un operatore `daily_hours=8`, e aggiungi un test che dopo il run le assegnazioni 8h abbiano `break_hour` valorizzato:
```python
def test_run_plan_stores_break_hour_for_eight_hour_shift(client):
    team_id = client.post("/api/teams", json={
        "name": "T8", "service_hours": {"mon": [8, 20]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Otto", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    for h in range(8, 16):
        client.post("/api/coverage", json={"team_id": team_id, "date": "2026-08-03",
                                            "hour": h, "required": 1})
    plan = client.post("/api/plans", json={"name": "P8", "team_ids": [team_id],
        "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()
    client.post(f"/api/plans/{plan['id']}/run")
    detail = client.get(f"/api/plans/{plan['id']}").json()
    a = detail["assignments"][0]
    assert a["end_hour"] - a["start_hour"] == 9
    assert a["break_hour"] is not None
    assert a["start_hour"] < a["break_hour"] < a["end_hour"]
```
Run: `python -m pytest tests/test_plans_api.py -q` → FAIL (break_hour non salvato / assente nello schema).

- [ ] **Step 2: Model + migrazione**

In `backend/app/models.py`, `class Assignment` aggiungi dopo `end_hour`:
```python
    break_hour: Mapped[int | None] = mapped_column(nullable=True)
```
Da `backend/`: `alembic revision -m "assignment break hour"`. Nel file (down_revision `49b0506ac703`), batch mode:
```python
def upgrade() -> None:
    with op.batch_alter_table("assignments") as b:
        b.add_column(sa.Column("break_hour", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("assignments") as b:
        b.drop_column("break_hour")
```
Verifica: `alembic upgrade head && alembic downgrade -1 && alembic upgrade head` puliti.

- [ ] **Step 3: Schema**

In `backend/app/schemas.py`, `AssignmentIn` aggiungi il campo e il validator:
```python
class AssignmentIn(BaseModel):
    operator_id: int
    team_id: int
    date: date
    start_hour: int = Field(ge=0, le=23)
    end_hour: int = Field(ge=1, le=24)
    break_hour: int | None = Field(default=None, ge=0, le=23)

    @model_validator(mode="after")
    def _check_hours(self):
        if self.end_hour <= self.start_hour:
            raise ValueError("end_hour deve essere > start_hour")
        if self.break_hour is not None and not (self.start_hour < self.break_hour < self.end_hour):
            raise ValueError("break_hour deve stare tra start_hour ed end_hour")
        return self
```
(`AssignmentOut` eredita e includerà `break_hour`.)

- [ ] **Step 4: Router threading**

In `backend/app/routers/plans.py`:
- `db_assignments_as_data`:
```python
    return [AssignmentData(a.operator_id, a.team_id, a.date, a.start_hour, a.end_hour, a.break_hour)
            for a in db.query(Assignment).filter_by(plan_id=plan_id).all()]
```
- `run_plan` salvataggio:
```python
        db.add(Assignment(plan_id=plan.id, operator_id=a.operator_id, team_id=a.team_id,
                          date=a.date, start_hour=a.start_hour, end_hour=a.end_hour,
                          break_hour=a.break_hour))
```
(`replace_assignments` usa `item.model_dump()` → break_hour già propagato.)

- [ ] **Step 5: Run (GREEN)**

Run: `python -m pytest tests/test_plans_api.py tests/test_models.py -q` → PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: persist assignment break_hour (model, migration, schema, router)"
```

### Task 4: Validazione + diagnostica con pausa

**Modello:** opus

**Files:**
- Modify: `backend/app/solver/validate.py`, `backend/app/solver/diagnostics.py`
- Test: `backend/tests/test_validate.py`, `backend/tests/test_diagnostics.py`

**Interfaces:**
- Consumes: `AssignmentData.break_hour`, `BREAK_DURATIONS`, `BREAK_OFFSETS`, `worked_hours` (Task 1/2)
- Produces: `duration_mismatch` su ore lavorate; nuovo `break_invalid` (error); copertura/already_covering escludono l'ora di pausa.

- [ ] **Step 1: Test (RED)**

In `backend/tests/test_validate.py` aggiorna gli usi di `AssignmentData` (ora accetta `break_hour`) e aggiungi:
```python
def test_duration_mismatch_counts_worked_hours_with_break():
    # 8h operatore, assegnazione span 9 con pausa valida -> nessun mismatch
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=13)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    assert not [v for v in out["violations"] if v["code"] == "duration_mismatch"]


def test_break_invalid_when_eight_hour_shift_missing_break():
    # span 9 ma senza pausa -> break_invalid (lavora 9h ≠ 8)
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=None)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    codes = {v["code"] for v in out["violations"]}
    assert "break_invalid" in codes


def test_break_invalid_when_offset_out_of_range():
    # pausa dopo 2 ore (offset 2 non in {3,4,5})
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=11)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    codes = {v["code"] for v in out["violations"]}
    assert "break_invalid" in codes


def test_break_hour_excluded_from_gap_coverage():
    # 8h operatore copre 9-18 con pausa 13; copertura richiesta a 13 resta scoperta
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=13)
    coverage = [CoverageData(1, MON, 13, 1)]
    out = validate_assignments([a], [op(1, daily_hours=8)], [], coverage, DEFAULT_RULES)
    assert out["gaps"] and out["gaps"][0]["hour"] == 13
```
In `backend/tests/test_diagnostics.py` aggiungi:
```python
def test_already_covering_excludes_break_hour():
    from app.solver.diagnostics import _reason
    a = AssignmentData(1, 1, date(2026, 8, 3), 9, 18, break_hour=13)
    by = {(1, date(2026, 8, 3)): [a]}
    gap = Gap(1, date(2026, 8, 3), 13, 1, 0, "english")
    # l'operatore è in turno ma in pausa alle 13: non "already_covering"
    assert _reason(op(1, "Anna"), gap, by, []) != "already_covering"
```
Run: `python -m pytest tests/test_validate.py tests/test_diagnostics.py -q` → FAIL.

- [ ] **Step 2: validate.py**

In `backend/app/solver/validate.py`:
- import in cima: `from app.solver.catalog import BREAK_DURATIONS, BREAK_OFFSETS, worked_hours`.
- Sostituisci il blocco `duration_mismatch` (righe ~40-43) con calcolo su ore lavorate + break_invalid:
```python
        worked = (a.end_hour - a.start_hour) - (1 if a.break_hour is not None else 0)
        if worked != op.daily_hours:
            violations.append({"code": "duration_mismatch", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": f"ore lavorate {worked}h ≠ {op.daily_hours}h previste"})
        needs_break = op.daily_hours in BREAK_DURATIONS
        if needs_break and (a.break_hour is None
                            or (a.break_hour - a.start_hour) not in BREAK_OFFSETS):
            violations.append({"code": "break_invalid", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": "turno da 8h senza pausa valida (dopo 3, 4 o 5 ore)"})
        if not needs_break and a.break_hour is not None:
            violations.append({"code": "break_invalid", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": "pausa non prevista per questa durata"})
```
- Copertura buchi (era `and a.start_hour <= c.hour < a.end_hour]`):
```python
        assigned = [a for a in assignments
                    if a.team_id == c.team_id and a.date == c.date
                    and a.start_hour <= c.hour < a.end_hour and a.break_hour != c.hour]
```

- [ ] **Step 3: diagnostics.py**

In `backend/app/solver/diagnostics.py`, `_reason` `already_covering` (era `if a.start_hour <= gap.hour < a.end_hour:`):
```python
    for a in todays:
        if a.start_hour <= gap.hour < a.end_hour and a.break_hour != gap.hour:
            return "already_covering" if a.team_id == gap.team_id else "assigned_other_team"
```

- [ ] **Step 4: Run (GREEN)**

Run: `python -m pytest tests/ -q` → tutta la suite backend verde.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: validation and diagnostics account for lunch break"
```

### Task 5: Frontend — griglia e heatmap con pausa

**Modello:** opus

**Files:**
- Modify: `frontend/src/api/client.ts`, `frontend/src/components/ScheduleGrid.tsx`, `frontend/src/components/CoverageHeatmap.tsx`

**Interfaces:**
- Consumes: backend `Assignment.break_hour`
- Produces: cella turno mostra la pausa; editor gestisce la pausa per gli 8h; heatmap esclude l'ora di pausa.

- [ ] **Step 1: client.ts**

In `frontend/src/api/client.ts`, `interface Assignment` aggiungi:
```typescript
  break_hour?: number | null;
```

- [ ] **Step 2: ScheduleGrid — cella, editor, save**

In `frontend/src/components/ScheduleGrid.tsx`:
- `draft` state: aggiungi `break_offset: 4` all'oggetto iniziale (`useState({ team_id: 0, start_hour: 9, duration: 8, break_offset: 4 })`).
- `openEditor`: quando prefill da cella esistente, ricava l'offset: `break_offset: cur?.break_hour != null ? cur.break_hour - cur.start_hour : 4`; nel ramo nuovo lascia `break_offset: 4`.
- `applyDraft`: calcola end e break:
```typescript
    const hasBreak = draft.duration === 8;
    const end_hour = draft.start_hour + draft.duration + (hasBreak ? 1 : 0);
    const break_hour = hasBreak ? draft.start_hour + draft.break_offset : null;
    setAssignments(remove ? rest : [...rest, {
      operator_id: editing.opId, team_id: draft.team_id, date: editing.date,
      start_hour: draft.start_hour, end_hour, break_hour }]);
```
- `save`: includi `break_hour` nel body:
```typescript
    const body = assignments.map(({ operator_id, team_id, date, start_hour, end_hour, break_hour }) =>
      ({ operator_id, team_id, date, start_hour, end_hour, break_hour: break_hour ?? null }));
```
- Cella: mostra la pausa quando presente:
```typescript
                        {a ? `${a.start_hour}–${a.end_hour}${a.break_hour != null ? ` · pausa ${a.break_hour}` : ""} ${teamName(a.team_id)}` : ""}
```
- Editor: dopo il `Select` "Durata", aggiungi il selettore pausa solo per gli 8h:
```tsx
            {draft.duration === 8 && (
              <label className="w-28 text-xs text-neutral-600">Pausa dopo
                <Select className="mt-1" value={draft.break_offset}
                  onChange={(e) => setDraft({ ...draft, break_offset: Number(e.target.value) })}
                  options={[3, 4, 5].map((h) => ({ value: h, label: `${h}h` }))} />
              </label>
            )}
```

- [ ] **Step 3: CoverageHeatmap — planned esclude pausa**

In `frontend/src/components/CoverageHeatmap.tsx`, `planned()`:
```typescript
  const planned = (teamId: number, date: string, hour: number) =>
    detail.assignments.filter((a) =>
      a.team_id === teamId && a.date === date && a.start_hour <= hour && hour < a.end_hour
      && a.break_hour !== hour).length;
```

- [ ] **Step 4: Verifica**

Run (da `frontend/`): `npm test && npm run build` → verde + 0 errori TS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: schedule grid and heatmap display and respect lunch break"
```

### Task 6: Verifica end-to-end

**Modello:** sonnet

**Files:** nessuno nuovo (solo fix se emergono).

- [ ] **Step 1: Suite complete**

Backend: `python -m pytest tests/ -q` (verde). Frontend: `npm test && npm run build`. Riporta i conteggi.

- [ ] **Step 2: Migrazione**

`alembic upgrade head && alembic downgrade -1 && alembic upgrade head` puliti.

- [ ] **Step 3: Avvio reale (API-level, backend :8000)**

Crea team aperto 8-20, operatore `daily_hours=8`, copertura 8-16, piano su un giorno, run. Verifica dalla JSON: assegnazione span 9 con `break_hour` valido (offset ∈ {3,4,5}); la fascia dell'ora di pausa risulta scoperta se richiesta solo a quell'ora. Poi PUT assignments con un 8h `break_hour` fuori {3,4,5} → violazione `break_invalid`. Cleanup dati di test.

- [ ] **Step 4: Fix (se necessari)** — un commit per fix.

---

## Review finale

Dopo il Task 6, review whole-range (modello capace) sul range della feature: correttezza del modello pausa (span 9, copertura esclude pausa, scaglionamento emergente, nessun turno spurio), integrità storage/migrazione, coerenza validazione/diagnostica, contratto frontend↔backend (break_hour end-to-end), casi limite (finestra <9h, piani vecchi). Fix dei Critical/Important prima di chiudere.
