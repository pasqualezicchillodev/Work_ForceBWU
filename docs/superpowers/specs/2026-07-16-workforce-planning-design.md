# Workforce Planning — Design

**Data:** 2026-07-16
**Stato:** approvato dall'utente in sessione di brainstorming

## Obiettivo

Software di workforce planning per call center piccoli/medio-piccoli. Genera i turni di uno o più team su un periodo scelto, rispettando regole inviolabili (hard) e ottimizzando vincoli preferibili (soft). Gestisce assenze, ferie, permessi, skill (in primis bilinguismo/inglese), coperture minime per fascia oraria e injection del forecasting. Include un assistente AI integrato (BYOK) che traduce linguaggio naturale in comandi e spiega buchi/alert.

Fuori scope v1: template di pianificazione, auth/multi-utente, SaaS, Erlang C.

## Architettura

Web app locale, single user.

```
work_force/
├── backend/   FastAPI + OR-Tools CP-SAT + SQLite (SQLAlchemy)
└── frontend/  React + Vite + Tailwind
```

- Monorepo, due processi in dev: uvicorn su :8000, vite su :5173.
- API REST JSON. Nessuna auth in v1.
- DB SQLite, migrazioni con Alembic.

## Modello dati

- **Team** — nome; orari di servizio per giorno della settimana, selezionabili (es. lun–ven 07–21, sab 09–23). Definiscono l'arco orario da coprire.
- **Operator** — nome; ore settimanali da contratto; max giorni lavorativi/settimana; flag straordinario consentito (+ max ore extra); skill (lista di tag, `english` è la prima; estensibile); team abilitati (uno o più → operatori condivisi cross-team).
- **Absence** — operatore, tipo (ferie / permesso / malattia), intervallo di date o di ore. Sempre vincolo hard.
- **CoverageRequirement** — team, data, fascia oraria da 60 minuti → N operatori richiesti + N richiesti con skill specifica (es. 2 bilingue). Inserimento manuale o import CSV (forecast injection).
- **Plan** — team coinvolti, periodo (intervallo di date libero, fino a ~1 mese), stato, snapshot della configurazione regole al momento del run.
- **Assignment** — piano, operatore, data, turno (start/end), team. Output del solver; modificabile a mano dopo la generazione, con rivalidazione.
- **RuleConfig** — per piano: parametri hard (max giorni/settimana, min riposi/settimana, riposo minimo tra turni in ore, max ore salvo straordinario) + pesi soft (equità weekend/serali, stabilità orari).

**Import forecast (CSV):** colonne `team, data, fascia, richiesti, richiesti_bilingue` → upsert su CoverageRequirement. Anteprima prima di applicare.

## Motore solver

Approccio scelto: **catalogo turni generato + CP-SAT (OR-Tools)**.

**Catalogo turni:** per ogni team+giorno, turni candidati con inizio a ogni ora piena dentro gli orari di servizio del team, durate ammesse configurabili (default 4/6/8 ore).

**Modello:** variabile booleana `x[operatore, giorno, turno, team]`.

**Vincoli hard (mai violati):**
1. Max 1 turno/giorno per operatore.
2. Assenze/ferie/permessi → nessun turno nei giorni/ore coperti.
3. Max giorni lavorativi/settimana (default 5).
4. Min riposi/settimana (default 2).
5. Ore settimanali = ore da contratto (vincolo rigido, decisione utente 2026-12-08), ridotte dalle assenze; le settimane parziali in proporzione, arrotondata per difetto. Il fabbisogno è un minimo da coprire: la sovracopertura è ammessa. Se il contratto non è rispettabile il piano è impossibile (errore 422).
6. Riposo ≥ 11h tra fine turno e inizio del successivo (configurabile).
7. Operatore assegnabile solo ai team per cui è abilitato.

**Copertura con slack:** per ogni fascia da 60 min, `presenti + shortfall ≥ richiesti`, con `shortfall` penalizzato con peso dominante. Stesso meccanismo per la copertura skill (bilingue). Il piano viene sempre generato: i buchi diventano alert, non infeasibility.

**Funzione obiettivo (minimizza):**
`shortfall × peso_dominante` + penalità soft:
- **Equità:** deviazione dalla media di weekend lavorati e turni serali per operatore.
- **Stabilità orari:** cambi di orario di inizio tra giorni lavorati consecutivi.

**Alert:**
- `COVERAGE_GAP` — fascia scoperta: team, giorno, ora, quanti mancano, quanti bilingue mancano.
- `SOFT_VIOLATION` — equità/stabilità sacrificate: chi e quanto.
- **Diagnostica per gap:** il motore calcola la causa strutturata (es. "3 operatori disponibili ma tutti già a 5 giorni", "ferie sovrapposte", "nessun bilingue abilitato sul team") → dato JSON che l'assistente AI traduce in spiegazione naturale.

Timeout solver configurabile (default 30s); restituisce la migliore soluzione trovata entro il limite.

**Edit manuale post-run:** ogni modifica manuale agli Assignment viene rivalidata contro le regole hard e le coperture; violazioni mostrate come alert live.

## Assistente AI (BYOK)

- Pannello chat laterale persistente.
- Settings: provider (Anthropic default; OpenAI o endpoint compatibile) + API key, salvata in locale.
- **Tool-use** sulle API interne: `add_operator`, `set_absence`, `set_coverage`, `run_plan`, `get_alerts`, `explain_gap`, ecc.
- Esempio: "Metti Maria in ferie dal 3 al 7 agosto" → tool call → conferma.
- **Azioni di scrittura:** l'assistente mostra un'anteprima; l'utente conferma in UI prima dell'esecuzione. Le letture sono libere.
- **Spiegazione alert:** legge la diagnostica strutturata del solver e risponde in linguaggio naturale.

## UI

1. **Dashboard piani** — lista piani, stato, conteggio alert.
2. **Griglia turni** — periodo × operatori; celle colorate per team; edit manuale con rivalidazione live.
3. **Copertura** — heatmap fascia oraria × giorno: richiesti vs pianificati; buchi in rosso.
4. **Anagrafiche** — operatori (ore, skill, team abilitati), team (orari di servizio), assenze (vista calendario).
5. **Import forecast** — upload CSV, anteprima, applica.
6. **Chat AI** — pannello laterale.

## Testing

- **Solver:** unit test per ogni regola hard (scenario di violazione → regola rispettata o infeasible atteso); test dei soft (i pesi producono l'effetto atteso); test slack/alert (sottorganico → gap corretti con diagnostica corretta).
- **API:** CRUD + run piano end-to-end su fixture di team piccolo.
- **Frontend:** test leggeri sui componenti chiave; non esaustivi in v1.

## Decisioni chiave (riepilogo)

| Decisione | Scelta |
|---|---|
| Deployment | Web app locale (localhost, SQLite) |
| Coperture | Per fascia oraria da 60 min, per team, con quota skill |
| Forecast | Import diretto requisiti (CSV); Erlang C rimandato |
| Regole | Hard base + soft equità e stabilità; preferenze individuali rimandate |
| AI | Chat completa con tool-use, BYOK multi-provider |
| Multi-team | Operatori condivisi cross-team, solver bilancia |
| Orizzonte | Periodo libero fino a ~1 mese; orari servizio selezionabili per team |
| Stack | FastAPI + OR-Tools CP-SAT + SQLite / React + Vite + Tailwind |
| Solver | Catalogo turni generato + CP-SAT, slack su coperture per alert |
