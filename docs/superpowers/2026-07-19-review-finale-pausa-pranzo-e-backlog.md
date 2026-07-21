# Review finale "pausa pranzo" + backlog prossimi interventi

Data: 2026-07-19 · Branch: `feat/mvp` · Range review: `5d00dfa..9eaf13c` · Reviewer: subagent fable-5

## Esito review finale

**0 Critical · 0 Important · 4 Minor — Ready to close: YES.**
Suite riverificate dal reviewer in autonomia: backend 81 passed, frontend 5 passed.

### Punti di forza

- Invariante di esclusione dell'ora di pausa implementato in modo identico nei 4 punti di calcolo copertura: modello CP-SAT (`engine.py:145-146`), validazione gap (`validate.py:91-93`), diagnostica (`diagnostics.py:52`), heatmap (`CoverageHeatmap.tsx:22-25`). Nessuna confusione offset/ora assoluta.
- Omogeneità settimanale raggruppa per `start_hour`: le 3 varianti di pausa dello stesso turno collassano in un bucket, quindi il solver scagliona le pause tra giorni senza penalità — comportamento emergente, come da piano.
- Riposo (H6) e fairness serale usano l'`end_hour` di span: corretto, l'operatore è fisicamente presente fino a fine span.
- Retrocompatibilità: colonna nullable, migrazione batch additiva e reversibile (safe su SQLite), `break_hour?: number | null` lato TS con i legacy che contano come copertura piena.
- Test dello staggering deterministico (`random_seed=0`), asserisce il comportamento emergente, non l'implementazione.
- Fix 9eaf13c (prefill editor: ore lavorate, non span) corretto e minimale.

### Minor rilevati (registrati, non bloccanti)

1. **Assenza che copre solo l'ora di pausa blocca/flagga il turno** (`engine.py:94`, `validate.py:37`): `is_absent` verifica l'overlap sull'intero span. Un'assenza oraria 13–14 esclude un turno 9–18 con pausa alle 13. Conservativo e difendibile; il solver sceglie un altro offset quando possibile. Fix eventuale: escludere l'ora di pausa dal test di overlap.
2. **Schema API accetta combinazioni geometricamente incoerenti** (`schemas.py:89-96`): es. span 8 con `break_hour` interno → worked 7, fuori dal Select {4,6,8} dell'editor. Raggiungibile solo via API diretta, non da UI. Chiudibile con un cross-check in schema.
3. **Piani legacy**: assignment 8h contigui pre-feature producono `break_invalid` al prossimo validate/save — è la regola che funziona. Azione: **rigenerare i turni dei piani esistenti dopo il merge** (o aspettarsi il muro di errori).
4. **Finestre team <9h**: nessun turno 8h generabile, diagnostica riporta `available_tradeoff` (impreciso; sarebbe "nessuno slot entra nella finestra"). Granularità di messaggistica preesistente.

### Adjudication finding noto

`validate.py:46` — `needs_break` da `op.daily_hours` (profilo) invece della durata effettiva: **ACCETTATO as-is**. La semantica è quella specificata dal piano e il test pianificato (span 9 senza pausa) dipende da essa; il "fix da una riga" romperebbe comportamento specificato. Miglioria futura eventuale: sopprimere `break_invalid` quando `duration_mismatch` è già presente sullo stesso assignment.

---

## Prossimi interventi

### A. Follow-up dalla review (non bloccanti)

| # | Intervento | Stima | Note |
|---|-----------|-------|------|
| A1 | 2 component test RTL: ScheduleGrid prefill/applyDraft round-trip (caso 8h+pausa e 4h) + CoverageHeatmap `planned` | ~1h | Avrebbero beccato il bug 9eaf13c meccanicamente; oggi la UI della pausa ha zero copertura automatica |
| A2 | Rigenerare i piani esistenti dopo il merge (operativo, non codice) | — | I legacy 8h contigui daranno `break_invalid` al validate |
| A3 | (opzionale) Cross-check geometrico in `schemas.py` su `break_hour`/span | ~15min | Chiude il Minor 2 |
| A4 | (opzionale) Escludere l'ora di pausa da `is_absent` | ~30min | Chiude il Minor 1, recupera varianti feasible |

### B. Nuove feature richieste dall'utente

| # | Feature | Descrizione |
|---|---------|-------------|
| B1 | **Formato ora e data** | Uniformare la UI a `HH:MM` per le ore e `GG-MM-AAAA` per le date, ovunque (griglia, heatmap, editor, dashboard, alert, diagnostica assistente) |
| B2 | **Import operatori da CSV** | Endpoint + UI di upload per importare operatori, riusando l'impalcatura dell'import forecast: `POST /coverage/import` in `backend/app/routers/coverage.py:63-87` (UploadFile, `utf-8-sig`, DictReader, upsert riga per riga, report `{imported, errors}` con numero di riga). Da definire: colonne del CSV (nome, team, daily_hours, skill bilingue?), semantica upsert (match per nome? per team+nome?), comportamento su team inesistente |

### C. Minor differiti dalle iterazioni precedenti (contesto)

Checkbox className su input, ring-offset-white vs neutral-50, danger-ghost duplicato 3x, borderRadius token omesso, sr-only file input, counts soft alert per assistente, rules param `diagnose_gaps`. Nessuno peggiorato dal range in review.

---

## Riferimenti

- Ledger: `.superpowers/sdd/progress.md` — sezione `# --- Pausa pranzo (feature) ---`
- Piano feature chiusa: `docs/superpowers/plans/2026-07-18-pausa-pranzo.md`
- Diff review: `.superpowers/sdd/review-5d00dfa..9eaf13c.diff`
