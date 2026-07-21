# Sezione B — Formati data/ora + Import operatori CSV — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uniformare la UI ai formati `HH:MM` (ore) e `GG-MM-AAAA` (date) e aggiungere l'import operatori da CSV con upsert per nome.

**Architecture:** B1 è display-only: i dati restano ISO (`YYYY-MM-DD`) e ore intere ovunque (API, DB, stato React); si introducono 3 helper puri in `frontend/src/lib/format.ts` applicati solo nei punti di render. B2 replica l'impalcatura dell'import forecast (`backend/app/routers/coverage.py:63-87`): endpoint `POST /api/operators/import` con `UploadFile`, `utf-8-sig`, `DictReader`, report `{imported, errors}` con numero riga; upsert per nome completo case-insensitive.

**Tech Stack:** FastAPI + SQLAlchemy (backend, pytest), React 18 + TS + Vite (frontend, vitest).

## Global Constraints

- Testi UI ed errori API in italiano.
- Commit convenzionali, trailer `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.
- Non toccare `backend/app/assistant/` (guardrail da non regredire).
- B1 non cambia dati né API: solo stringhe renderizzate. Gli `<Input type="date">` nativi restano invariati (il browser li localizza da sé).
- B2, decisioni utente vincolanti: colonne CSV esattamente `nome,cognome,daily_hours,skill`; upsert per match su "Nome Cognome" trim + case-insensitive; su update la skill CSV **sostituisce** la lista `skills`; omonimi già in DB → errore riga; campi non nel CSV (max_days_per_week, overtime_allowed, team_ids) conservati su update, default su insert (5, False, `[]`).
- Backend test: `cd backend && source .venv/bin/activate && python -m pytest -q` (attesi 81 verdi + i nuovi). Frontend: `cd frontend && npx vitest run` (attesi 5 verdi + i nuovi) e `npm run build` (0 errori).
- Non avviare server dev: l'utente ha già backend `:8000` e frontend `:5173` attivi sul DB reale.

---

### Task 1: Helper di formato (B1)

**Files:**
- Create: `frontend/src/lib/format.ts`
- Test: `frontend/src/lib/format.test.ts`

**Interfaces:**
- Consumes: niente.
- Produces: `formatDate(iso: string): string` ("2026-08-03" → "03-08-2026"), `formatDateShort(iso: string): string` ("2026-08-03" → "03-08"), `formatHour(h: number): string` (9 → "09:00"). Task 2 li importa da `../lib/format` (da `pages/` e `components/`).

- [ ] **Step 1: Scrivi i test (falliranno)**

`frontend/src/lib/format.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formatDate, formatDateShort, formatHour } from "./format";

describe("formatDate", () => {
  it("converte ISO in GG-MM-AAAA", () => {
    expect(formatDate("2026-08-03")).toBe("03-08-2026");
  });
});

describe("formatDateShort", () => {
  it("converte ISO in GG-MM", () => {
    expect(formatDateShort("2026-08-03")).toBe("03-08");
  });
});

describe("formatHour", () => {
  it("zero-pad e suffisso :00", () => {
    expect(formatHour(9)).toBe("09:00");
    expect(formatHour(18)).toBe("18:00");
    expect(formatHour(0)).toBe("00:00");
  });
});
```

- [ ] **Step 2: Verifica che falliscano**

Run: `cd frontend && npx vitest run src/lib/format.test.ts`
Expected: FAIL — modulo `./format` inesistente.

- [ ] **Step 3: Implementazione minima**

`frontend/src/lib/format.ts`:

```ts
export const formatDate = (iso: string): string => {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
};

export const formatDateShort = (iso: string): string => {
  const [, m, d] = iso.split("-");
  return `${d}-${m}`;
};

export const formatHour = (h: number): string => `${String(h).padStart(2, "0")}:00`;
```

- [ ] **Step 4: Verifica verde**

Run: `npx vitest run` — Expected: tutti PASS (5 preesistenti + 3 nuovi).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/format.ts frontend/src/lib/format.test.ts
git commit -m "feat: date/hour format helpers (GG-MM-AAAA, HH:MM)"
```

---

### Task 2: Applicare i formati in tutta la UI (B1)

**Files:**
- Modify: `frontend/src/pages/Dashboard.tsx:81`
- Modify: `frontend/src/pages/Absences.tsx:70-71`
- Modify: `frontend/src/pages/PlanDetail.tsx:55,81`
- Modify: `frontend/src/pages/Coverage.tsx:145-146`
- Modify: `frontend/src/components/AlertsPanel.tsx:39`
- Modify: `frontend/src/components/ScheduleGrid.tsx:113,121,129,141,157,166`
- Modify: `frontend/src/components/CoverageHeatmap.tsx:50,56`

**Interfaces:**
- Consumes: `formatDate`, `formatDateShort`, `formatHour` da `../lib/format` (Task 1).
- Produces: niente per i task successivi.

Nessun component test esiste per questi file (gap noto, follow-up A1 fuori scope): la verifica è vitest + build tsc. Non modificare logica, stato o dati inviati alle API — solo le stringhe renderizzate.

- [ ] **Step 1: Sostituzioni puntuali** (aggiungi l'import dell'helper in testa a ogni file toccato)

`Dashboard.tsx:81` (lista piani):
```tsx
<TCell>{formatDate(p.start_date)} → {formatDate(p.end_date)}</TCell>
```

`Absences.tsx:70-71` (tabella assenze):
```tsx
<TCell>{formatDate(a.start_date)}</TCell>
<TCell>{formatDate(a.end_date)}</TCell>
```

`PlanDetail.tsx:55` (header piano):
```tsx
<span className="text-neutral-500">{formatDate(plan.start_date)} → {formatDate(plan.end_date)}</span>
```

`PlanDetail.tsx:81` (prompt suggerito all'assistente — testo visibile all'utente):
```tsx
detail: `Spiega il buco di copertura del ${formatDate(a.date)} alle ${formatHour(a.hour)} nel piano ${plan.id} e proponi una soluzione.` }))} />
```

`Coverage.tsx:145-146` (tabella coperture):
```tsx
<TCell>{formatDate(r.date)}</TCell>
<TCell>{formatHour(r.hour)}–{formatHour(r.hour + 1)}</TCell>
```

`AlertsPanel.tsx:39`:
```tsx
Buco copertura — {formatDate(a.date)} {formatHour(a.hour)}–{formatHour(a.hour + 1)}
```

`ScheduleGrid.tsx:113` e `:121` (violazioni hard/soft, stessa forma in entrambi i punti):
```tsx
<div key={i}>{formatDate(v.date)} — {v.code}: {v.detail}</div>
```

`ScheduleGrid.tsx:129` (buchi):
```tsx
<div key={i}>{formatDate(g.date)} {formatHour(g.hour)} {teamName(g.team_id)} — mancano {g.missing}
```

`ScheduleGrid.tsx:141` (header colonna data):
```tsx
<th key={d} className="border border-neutral-200 bg-neutral-50 px-2 py-1.5 font-medium text-neutral-500">{formatDateShort(d)}</th>
```

`ScheduleGrid.tsx:157` (cella turno; le celle si allargano — c'è già `whitespace-nowrap`, va bene):
```tsx
{a ? `${formatHour(a.start_hour)}–${formatHour(a.end_hour)}${a.break_hour != null ? ` · pausa ${formatHour(a.break_hour)}` : ""} ${teamName(a.team_id)}` : ""}
```

`ScheduleGrid.tsx:166` (titolo editor):
```tsx
<Card title={`${planOps.find((o) => o.id === editing.opId)?.name ?? ""} — ${formatDate(editing.date)}`}>
```

`CoverageHeatmap.tsx:50` (header data heatmap):
```tsx
{dates.map((d) => <th key={d} className="border border-neutral-200 px-1 bg-neutral-50">{formatDateShort(d)}</th>)}
```

`CoverageHeatmap.tsx:56` (colonna ora):
```tsx
<td className="border border-neutral-200 px-1 font-medium">{formatHour(h)}</td>
```

Nota: i `v.detail` arrivano dal backend già in italiano e possono contenere ore come interi nudi — fuori scope, non toccare il backend.

- [ ] **Step 2: Verifica**

Run: `cd frontend && npx vitest run && npm run build`
Expected: 8 test PASS, build 0 errori.

- [ ] **Step 3: Spot-check visivo (browser pane, server utente già attivo su :5173)**

Aprire Dashboard, Assenze, Coperture, un piano (griglia + heatmap + editor): date in GG-MM-AAAA (GG-MM negli header colonna), ore in HH:MM ovunque.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages frontend/src/components
git commit -m "feat: HH:MM and GG-MM-AAAA display formats across UI"
```

---

### Task 3: Endpoint import operatori CSV (B2 backend)

**Files:**
- Modify: `backend/app/routers/operators.py`
- Test: `backend/tests/test_operators_import.py` (nuovo)

**Interfaces:**
- Consumes: modello `Operator` (`app/models.py:16` — campi `name, daily_hours, max_days_per_week, overtime_allowed, skills, team_ids`).
- Produces: `POST /api/operators/import` (multipart, campo `file`) → `{"imported": int, "errors": [str]}`. Task 4 lo chiama via `FormData`.

- [ ] **Step 1: Scrivi i test (falliranno)**

`backend/tests/test_operators_import.py`:

```python
import io


def post_csv(client, csv_data):
    return client.post(
        "/api/operators/import",
        files={"file": ("operators.csv", io.BytesIO(csv_data.encode()), "text/csv")},
    )


def make_operator(client, **overrides):
    body = {"name": "Mario Rossi", "daily_hours": 8, "max_days_per_week": 5,
            "overtime_allowed": False, "skills": [], "team_ids": []}
    body.update(overrides)
    return client.post("/api/operators", json=body).json()


def test_import_creates_operators(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,8,english\n"
        "Anna,Bianchi,6,\n"
    )
    res = post_csv(client, csv_data)
    assert res.status_code == 200
    assert res.json() == {"imported": 2, "errors": []}
    ops = {o["name"]: o for o in client.get("/api/operators").json()}
    assert ops["Mario Rossi"]["daily_hours"] == 8
    assert ops["Mario Rossi"]["skills"] == ["english"]
    assert ops["Mario Rossi"]["max_days_per_week"] == 5
    assert ops["Mario Rossi"]["overtime_allowed"] is False
    assert ops["Mario Rossi"]["team_ids"] == []
    assert ops["Anna Bianchi"]["skills"] == []


def test_import_upserts_by_name_case_insensitive(client):
    make_operator(client, daily_hours=4, max_days_per_week=4,
                  overtime_allowed=True, skills=["spanish"])
    res = post_csv(client, "nome,cognome,daily_hours,skill\nmario,ROSSI,8,english\n")
    assert res.json() == {"imported": 1, "errors": []}
    ops = client.get("/api/operators").json()
    assert len(ops) == 1
    op = ops[0]
    assert op["daily_hours"] == 8
    assert op["skills"] == ["english"]        # sostituita, non merged
    assert op["max_days_per_week"] == 4       # conservato
    assert op["overtime_allowed"] is True     # conservato
    assert op["name"] == "Mario Rossi"        # casing esistente conservato


def test_import_homonyms_error(client):
    make_operator(client)
    make_operator(client)
    res = post_csv(client, "nome,cognome,daily_hours,skill\nMario,Rossi,8,\n")
    body = res.json()
    assert body["imported"] == 0
    assert len(body["errors"]) == 1
    assert "riga 2" in body["errors"][0]
    assert len(client.get("/api/operators").json()) == 2  # nessuno toccato


def test_import_invalid_rows_partial(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,5,\n"
        ",Bianchi,8,\n"
        "Anna,Verdi,8,english\n"
    )
    res = post_csv(client, csv_data)
    body = res.json()
    assert body["imported"] == 1
    assert len(body["errors"]) == 2
    assert "riga 2" in body["errors"][0]
    assert "riga 3" in body["errors"][1]
    ops = client.get("/api/operators").json()
    assert [o["name"] for o in ops] == ["Anna Verdi"]


def test_import_duplicate_rows_same_file(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,8,english\n"
        "Mario,Rossi,6,\n"
    )
    res = post_csv(client, csv_data)
    assert res.json() == {"imported": 2, "errors": []}
    ops = client.get("/api/operators").json()
    assert len(ops) == 1
    assert ops[0]["daily_hours"] == 6  # l'ultima riga vince
```

- [ ] **Step 2: Verifica che falliscano**

Run: `cd backend && source .venv/bin/activate && python -m pytest tests/test_operators_import.py -q`
Expected: FAIL — 404 sull'endpoint (`res.json()` senza chiave `imported`).

- [ ] **Step 3: Implementazione**

In `backend/app/routers/operators.py`, aggiungi in testa:

```python
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, UploadFile
```

e in fondo al file:

```python
@router.post("/import")
async def import_csv(file: UploadFile, db: Session = Depends(get_db)):
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    by_name: dict[str, list[Operator]] = {}
    for op in db.query(Operator).all():
        by_name.setdefault(op.name.strip().lower(), []).append(op)
    imported, errors = 0, []
    for n, row in enumerate(reader, start=2):
        try:
            nome, cognome = row["nome"].strip(), row["cognome"].strip()
            if not nome or not cognome:
                raise ValueError("nome o cognome mancante")
            name = f"{nome} {cognome}"
            daily_hours = int(row["daily_hours"])
            if daily_hours not in (4, 6, 8):
                raise ValueError(f"daily_hours '{row['daily_hours']}' non valido (ammessi 4, 6, 8)")
            skill = (row.get("skill") or "").strip()
            skills = [skill] if skill else []
            existing = by_name.get(name.lower(), [])
            if len(existing) > 1:
                raise ValueError(f"più operatori esistenti con nome '{name}'")
            if existing:
                existing[0].daily_hours = daily_hours
                existing[0].skills = skills
            else:
                op = Operator(name=name, daily_hours=daily_hours, skills=skills)
                db.add(op)
                by_name[name.lower()] = [op]
            imported += 1
        except (KeyError, ValueError, AttributeError, TypeError) as e:
            errors.append(f"riga {n}: {e}")
    db.commit()
    return {"imported": imported, "errors": errors}
```

Note di progetto (stesse scelte dell'import forecast): righe valide committate anche se altre falliscono; numerazione errori dalla riga 2 (header = riga 1); `utf-8-sig` per i CSV di Excel. Su update il casing del nome esistente si conserva (non si riscrive `name`). Default su insert dal modello: `max_days_per_week=5`, `overtime_allowed=False`, `team_ids=[]`.

- [ ] **Step 4: Verifica verde, suite intera**

Run: `python -m pytest -q`
Expected: 86 passed (81 preesistenti + 5 nuovi), 0 failed.

- [ ] **Step 5: Commit**

```bash
git add backend/app/routers/operators.py backend/tests/test_operators_import.py
git commit -m "feat: operator CSV import endpoint with upsert by name"
```

---

### Task 4: Bottone "Importa CSV operatori" (B2 frontend)

**Files:**
- Modify: `frontend/src/pages/Operators.tsx`

**Interfaces:**
- Consumes: `POST http://localhost:8000/api/operators/import` (Task 3), multipart campo `file` → `{imported, errors}`.
- Produces: niente.

Pattern identico a `pages/Coverage.tsx:49-89` (fetch diretto con FormData — l'helper `api` non gestisce multipart; l'URL hardcoded è un minor già noto e differito, non introdurre astrazioni nuove).

- [ ] **Step 1: Implementazione**

In `Operators.tsx` aggiungi lo stato accanto agli altri `useState`:

```tsx
const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);
```

la funzione accanto a `save`:

```tsx
const importCsv = async (file: File) => {
  setError(null); setImportResult(null);
  try {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("http://localhost:8000/api/operators/import", { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    setImportResult(await res.json());
    load();
  } catch (e) {
    setError((e as Error).message);
  }
};
```

e nel JSX, subito dopo `<h2 className="text-lg font-semibold">Operatori</h2>`:

```tsx
<div className="flex gap-4 items-center">
  <label className="inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2">
    Importa CSV operatori
    <input type="file" accept=".csv" className="hidden"
      onChange={(e) => { if (e.target.files) { importCsv(e.target.files[0]); e.target.value = ""; } }} />
  </label>
  {importResult && (
    <span className="text-xs text-neutral-600">
      Importate {importResult.imported} righe
      {importResult.errors.length > 0 && ` — errori: ${importResult.errors.join("; ")}`}
    </span>
  )}
</div>
```

(`e.target.value = ""` permette di reimportare lo stesso file due volte di fila — il minor "file input non resettato" di Coverage, qui evitato da subito.)

- [ ] **Step 2: Verifica**

Run: `cd frontend && npx vitest run && npm run build`
Expected: 8 test PASS, build 0 errori.

- [ ] **Step 3: Spot-check visivo**

Su :5173, pagina Operatori: creare un CSV di prova con 2 righe (`nome,cognome,daily_hours,skill`), importarlo, verificare banner "Importate 2 righe" e i 2 operatori in tabella senza team. **Poi eliminare i 2 operatori di prova dalla UI** (DB dev reale) e ricontrollare la tabella.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/Operators.tsx
git commit -m "feat: operator CSV import button in Operators page"
```
