import { useSyncExternalStore } from "react";

export type Lang = "it" | "en";
export const LANGS: readonly Lang[] = ["it", "en"];

/** Nome dell'assistente nei testi. Cambia qui e cambia ovunque: i testi usano {name}. */
export const ASSISTANT_NAME = "Frenk";

const STORAGE_KEY = "lang";

// Italiano = sorgente. Ogni chiave qui deve esistere anche in EN: il tipo lo impone.
// Plurali: chiave base + _one / _other, scelti da tn().
const IT = {
  "common.cancel": "Annulla",
  "common.delete": "Elimina",
  "common.edit": "Modifica",
  "common.save": "Salva",
  "common.create": "Crea",
  "common.update": "Aggiorna",
  "common.from": "Dal",
  "common.to": "Al",
  "common.required": "Richiesti",
  "common.bilingual": "Bilingue",
  "common.hour": "Ora",
  "common.team": "Team",
  "common.yes": "Sì",
  "common.no": "No",
  "common.loading": "Caricamento…",
  "count.team_one": "{n} team",
  "count.team_other": "{n} team",
  "count.operator_one": "{n} operatore",
  "count.operator_other": "{n} operatori",

  "nav.plans": "Piani",
  "nav.teams": "Team",
  "nav.operators": "Operatori",
  "nav.absences": "Assenze",
  "nav.coverage": "Coperture",
  "nav.settings": "Impostazioni",
  "theme.toLight": "Passa al tema chiaro",
  "theme.toDark": "Passa al tema scuro",
  "theme.light": "Tema chiaro",
  "theme.dark": "Tema scuro",
  "lang.label": "Lingua dell'interfaccia",

  "del.confirmLabel": "Conferma eliminazione",
  "del.irreversible": "L'operazione non si può annullare.",
  "del.operatorQ": "Eliminare l'operatore",
  "del.teamQ": "Eliminare il team",
  "del.planQ": "Eliminare il piano",
  "del.operator": "Si perdono anche le sue assenze e i suoi turni in tutti i piani, anche passati. {irreversible}",
  "del.plan": "Si perdono anche i turni generati. {irreversible}",
  "del.team": "Si perdono anche la copertura e i turni del team in tutti i piani, e il team viene tolto {from}. {irreversible}",
  "del.from0": "ai piani",
  "del.from1": "all'operatore assegnato e ai piani",
  "del.fromN": "ai {n} operatori assegnati e ai piani",

  "hours.invalid": "{day}: orario «{value}» non valido, usa il formato 9-18",
  "hours.order": "{day}: l'apertura deve precedere la chiusura, entro le 24",

  "week.label": "Settimana {n}",

  "abs.vacation": "Ferie",
  "abs.permit": "Permesso",
  "abs.permits": "Permessi",
  "abs.sick": "Malattia",
  "abs.all": "Tutte",
  "abs.code.vacation": "FER",
  "abs.code.permit": "PER",
  "abs.code.sick": "MAL",

  "tool.create_operator": "Crea operatore",
  "tool.create_absence": "Registra assenza",
  "tool.set_coverage": "Imposta copertura",
  "tool.run_plan": "Genera turni",
  "tool.extend_plan": "Estendi piano",
  "action.done": "✅ Eseguito: {label}",
  "action.dropped_one": "⚠️ 1 turno già presente non è stato mantenuto (ore da contratto, team o assenze cambiati):",
  "action.dropped_other": "⚠️ {n} turni già presenti non sono stati mantenuti (ore da contratto, team o assenze cambiati):",
  "action.operatorFallback": "Operatore {id}",

  "field.name": "Nome",
  "field.daily_hours": "Ore giornaliere",
  "field.max_days_per_week": "Giorni max/settimana",
  "field.overtime_allowed": "Straordinari consentiti",
  "field.skills": "Competenze",
  "field.team_ids": "Team",
  "field.operator_id": "Operatore",
  "field.operator_ids": "Operatori",
  "field.type": "Tipo",
  "field.start_date": "Dal",
  "field.end_date": "Al",
  "field.team_id": "Team",
  "field.date": "Data",
  "field.hour": "Ora",
  "field.required": "Richiesti",
  "field.required_skill": "Richiesti con competenza",
  "field.skill": "Competenza",
  "field.plan_id": "Piano",
  "field.weeks": "Settimane",

  "reason.missing_skill": "non ha la skill richiesta",
  "reason.not_eligible": "non abilitato su questo team",
  "reason.absent": "assente (ferie/permesso/malattia)",
  "reason.already_covering": "già in turno su questa fascia",
  "reason.assigned_other_team": "in turno su altro team nella stessa fascia",
  "reason.already_assigned_today": "già in turno oggi in altra fascia",
  "reason.week_days_limit": "raggiunto il massimo di giorni settimanali",
  "reason.week_hours_limit": "raggiunto il monte ore settimanale",
  "reason.available_tradeoff": "disponibile, escluso per bilanciamento complessivo",
  "soft.weekend_fairness": "Weekend distribuiti in modo non equo",
  "soft.evening_fairness": "Turni serali distribuiti in modo non equo",
  "soft.week_homogeneity": "Orari di inizio non uniformi nella settimana",
  "soft.stability": "Orari instabili tra giorni consecutivi",

  "alerts.none": "Nessun alert: coperture e vincoli rispettati.",
  "alerts.gapBadge": "Buco copertura",
  "alerts.missing": "mancano {n} operatori",
  "alerts.missingSkill": "{n} bilingue",
  "alerts.explain": "Spiega con {name}",
  "alerts.softBadge": "Vincolo soft",
  "alerts.spread": "spread {n}",
  "alerts.excess": "eccesso {n}",
  "alerts.changes": "cambi {n}",
  "alerts.starts": "{n} orari diversi",
  "alerts.shifts": "{n} turni",
  "alerts.summary": "Riepilogo",
  "alerts.criticalDays": "Giorni critici",
  "alerts.noCritical": "Nessun giorno critico",

  "heatmap.covered": "Coperto",
  "heatmap.partial": "Parziale",
  "heatmap.uncovered": "Scoperto",
  "heatmap.none": "Nessun requisito",

  "vitals.coverage": "Copertura",
  "vitals.coverageAria": "Copertura {n}%",
  "vitals.gap_one": "buco",
  "vitals.gap_other": "buchi",
  "vitals.soft": "soft",
  "vitals.onShifts": "su {n} turni",
  "vitals.absence_one": "assenza nel periodo",
  "vitals.absence_other": "assenze nel periodo",
  "vitals.tabGrid": "Griglia turni",
  "vitals.tabHeatmap": "Copertura oraria",
  "vitals.tabAlerts": "Alert",
  "vitals.gapsTitle": "Buchi di copertura",
  "vitals.allCovered": "Ogni ora richiesta è coperta.",
  "vitals.gapsSummary": "{cells} celle scoperte, {hours} ore-uomo mancanti.",
  "vitals.softTitle": "Vincoli soft",
  "vitals.noSoft": "Nessuna violazione soft: il piano rispetta anche le preferenze.",

  "chat.name": "{name}",
  "chat.subtitle": "Dati, turni e alert",
  "chat.greeting": "Ciao, sono {name}. Chiedimi di inserire dati, generare turni o spiegare gli alert.",
  "chat.dialogLabel": "{name}, l'assistente",
  "chat.widthLabel": "Larghezza del pannello di {name}",
  "chat.hide": "Nascondi {name}",
  "chat.undock": "Stacca in una finestra",
  "chat.dock": "Aggancia a destra",
  "chat.resize": "Trascina per ridimensionare",
  "chat.placeholder": "Scrivi…",
  "chat.send": "Invia",
  "chat.confirmAction": "Conferma azione: {label}",
  "chat.confirm": "Conferma",
  "chat.reject": "Rifiuta",
  "chat.error": "Errore: {msg}",
  "chat.retry": "Riprova",
  "chat.cancelled": "❌ Annullato: {label}",
  "chat.actionError": "⚠️ Errore su {label}: {msg}",
  "chat.doubtTitle": "Prima di inviare: chi intendi?",
  "chat.doubtQuestion": "Chi intendi con «{text}»?",
  "chat.notOperator": "Non è un operatore",
  "chat.editMessage": "Modifica messaggio",

  "settings.subtitle": "Provider e credenziali di {name}, l'assistente AI",
  "settings.provider": "Provider",
  "settings.anthropicSub": "Claude · consigliato",
  "settings.openaiSub": "o endpoint compatibile",
  "settings.keySaved": "{hint} (salvata)",
  "settings.keyEnvHint": "{hint} (da variabile d'ambiente)",
  "settings.keyEnvNote":
    "La chiave arriva dalla variabile d'ambiente WORKFORCE_API_KEY e da qui non si può modificare né rimuovere. Per cambiarla, modifica la variabile e riavvia il backend.",
  "settings.keyPaste": "Incolla la API key",
  "settings.hide": "Nascondi",
  "settings.show": "Mostra",
  "settings.removeKey": "Rimuovi chiave",
  "settings.keyNote":
    "Salvata in chiaro nel database locale dell'app e mai rimandata al browser. Lascia vuoto per tenere quella già salvata; con «Rimuovi chiave» la cancelli e {name} smette di funzionare.",
  "settings.model": "Modello (opzionale)",
  "settings.modelPlaceholder": "default del provider",
  "settings.saved": "Salvato ✓",

  "teams.subtitle": "orari di servizio e operatori assegnati",
  "teams.new": "Nuovo team",
  "teams.edit": "Modifica team",
  "teams.name": "Nome team",
  "teams.closed": "Chiuso",
  "teams.none": "Nessun team. Creane uno.",
  "teams.operators_one": "{n} operatore",
  "teams.operators_other": "{n} operatori",
  "teams.openDays_one": "{n} giorno aperto",
  "teams.openDays_other": "{n} giorni aperti",

  "plans.title": "Piani turni",
  "plans.new": "Nuovo piano",
  "plans.english": "{n} con competenza inglese",
  "plans.openAbsences": "Assenze aperte",
  "plans.colPlan": "Piano",
  "plans.colPeriod": "Periodo",
  "plans.colStatus": "Stato",
  "plans.colAlerts": "Alert",
  "plans.active": "In corso",
  "plans.generated": "Generato",
  "plans.draft": "Bozza",
  "plans.running": "In corso…",
  "plans.generate": "Genera",
  "plans.deleteAria": "Elimina piano {name}",
  "plans.none": "Nessun piano. Creane uno per iniziare.",
  "plans.name": "Nome piano",
  "plans.create": "Crea piano",

  "plan.generating": "Generazione…",
  "plan.regenerate": "Rigenera",
  "plan.saving": "Salvataggio…",
  "plan.saved": "Salvato",
  "plan.unsaved": "Ci sono modifiche non salvate nella griglia turni.",
  "plan.saveContinue": "Salva e continua",
  "plan.discard": "Scarta modifiche",
  "plan.stay": "Resta sulla griglia",
  "plan.explainPrompt": "Spiega il buco di copertura del {date} alle {hour}:00 nel piano {plan} e proponi una soluzione.",

  "absences.subtitle": "Timeline {month}",
  "absences.inMonth_one": "{n} assenza nel mese",
  "absences.inMonth_other": "{n} assenze nel mese",
  "absences.add": "Registra assenza",
  "absences.operator": "Operatore",
  "absences.operatorPlaceholder": "Operatore…",
  "absences.type": "Tipo",
  "absences.submit": "Aggiungi",
  "absences.timeline": "Timeline — {month}",
  "absences.noneInMonth": "Nessuna assenza in {month}.",
  "absences.days_one": "{n} giorno",
  "absences.days_other": "{n} giorni",
  "absences.noneInFilter": "Nessuna assenza in questo filtro.",

  "operators.inSystem_one": "{n} operatore nel sistema",
  "operators.inSystem_other": "{n} operatori nel sistema",
  "operators.importCsv": "Importa CSV",
  "operators.new": "Nuovo operatore",
  "operators.edit": "Modifica operatore",
  "operators.selected": "{n} selezionati",
  "operators.chooseTeam": "Scegli un team…",
  "operators.assign": "Assegna al team",
  "operators.unassign": "Togli dal team",
  "operators.clearSelection": "Annulla selezione",
  "operators.batchAdded": "{n} operatori assegnati al team {team}",
  "operators.batchRemoved": "{n} operatori tolti dal team {team}",
  "operators.selectAll": "Seleziona tutti",
  "operators.select": "Seleziona {name}",
  "operators.colHours": "Ore/giorno",
  "operators.colMaxDays": "Max giorni",
  "operators.colOvertime": "Straord.",
  "operators.none": "Nessun operatore.",
  "operators.name": "Nome",
  "operators.dailyHours": "Ore giornaliere",
  "operators.maxDays": "Max giorni/settimana",
  "operators.overtimeAllowed": "Straordinario consentito",
  "operators.skills": "Competenze",
  "operators.newSkill": "Nuova skill…",

  "import.done": "Importate {n} righe",
  "import.errors": " — errori: {errors}",

  "coverage.title": "Coperture minime",
  "coverage.subtitle": "Matrice settimanale e applicazione in blocco",
  "coverage.importForecast": "Importa forecast",
  "coverage.teamPlaceholder": "Team…",
  "coverage.bilShort": "Bil.",
  "coverage.edit": "Modifica {day} {hour}:00",
  "coverage.applyDates": "Applica alle date",
  "coverage.cellHint": "Aggiorna tutte le date {day} nel range Dal–Al.",
  "coverage.bulk": "Applica in blocco",
  "coverage.hourFrom": "Dalle",
  "coverage.hourTo": "Alle",
  "coverage.applyPeriod": "Applica al periodo",

  "grid.morning": "Mattina",
  "grid.midday": "Centrale",
  "grid.evening": "Sera",
  "grid.legendLabel": "Legenda colori e scorciatoie da tastiera",
  "grid.label": "Turni per operatore e giorno",
  "grid.prevWeek": "Settimana precedente",
  "grid.nextWeek": "Settimana successiva",
  "grid.perWeek": "{n}h/sett.",
  "grid.stateShift": "turno {start}:00–{end}:00",
  "grid.stateAbsence": "assenza {code}",
  "grid.stateClosed": "giorno di chiusura",
  "grid.stateNone": "nessun turno",
  "grid.missingHours": "Ore mancanti",
  "grid.teamColors": "· colori per team",
  "grid.hint": "Trascina un turno, oppure usa le frecce e Invio da tastiera.",
  "grid.violations": "Violazioni",
  "grid.overtime": "Straordinari da confermare",
  "grid.gapLine": "{date} {hour}:00 {team} — mancano {n}",
  "grid.gapSkill": ", {n} bilingue",
  "grid.start": "Inizio",
  "grid.duration": "Durata",
  "grid.set": "Imposta",
  "grid.remove": "Rimuovi",
};

export type Key = keyof typeof IT;

const EN: Record<Key, string> = {
  "common.cancel": "Cancel",
  "common.delete": "Delete",
  "common.edit": "Edit",
  "common.save": "Save",
  "common.create": "Create",
  "common.update": "Update",
  "common.from": "From",
  "common.to": "To",
  "common.required": "Required",
  "common.bilingual": "Bilingual",
  "common.hour": "Hour",
  "common.team": "Team",
  "common.yes": "Yes",
  "common.no": "No",
  "common.loading": "Loading…",
  "count.team_one": "{n} team",
  "count.team_other": "{n} teams",
  "count.operator_one": "{n} operator",
  "count.operator_other": "{n} operators",

  "nav.plans": "Plans",
  "nav.teams": "Teams",
  "nav.operators": "Operators",
  "nav.absences": "Absences",
  "nav.coverage": "Coverage",
  "nav.settings": "Settings",
  "theme.toLight": "Switch to light theme",
  "theme.toDark": "Switch to dark theme",
  "theme.light": "Light theme",
  "theme.dark": "Dark theme",
  "lang.label": "Interface language",

  "del.confirmLabel": "Confirm deletion",
  "del.irreversible": "This cannot be undone.",
  "del.operatorQ": "Delete operator",
  "del.teamQ": "Delete team",
  "del.planQ": "Delete plan",
  "del.operator": "Their absences and their shifts in all plans, including past ones, are also lost. {irreversible}",
  "del.plan": "The generated shifts are also lost. {irreversible}",
  "del.team": "The team's coverage and shifts in all plans are also lost, and the team is removed from {from}. {irreversible}",
  "del.from0": "the plans",
  "del.from1": "the assigned operator and the plans",
  "del.fromN": "the {n} assigned operators and the plans",

  "hours.invalid": "{day}: time «{value}» is not valid, use the format 9-18",
  "hours.order": "{day}: opening must come before closing, by 24",

  "week.label": "Week {n}",

  "abs.vacation": "Vacation",
  "abs.permit": "Time off",
  "abs.permits": "Time off",
  "abs.sick": "Sick leave",
  "abs.all": "All",
  "abs.code.vacation": "VAC",
  "abs.code.permit": "TO",
  "abs.code.sick": "SIC",

  "tool.create_operator": "Create operator",
  "tool.create_absence": "Record absence",
  "tool.set_coverage": "Set coverage",
  "tool.run_plan": "Generate shifts",
  "tool.extend_plan": "Extend plan",
  "action.done": "✅ Done: {label}",
  "action.dropped_one": "⚠️ 1 existing shift was not kept (contract hours, team or absences changed):",
  "action.dropped_other": "⚠️ {n} existing shifts were not kept (contract hours, team or absences changed):",
  "action.operatorFallback": "Operator {id}",

  "field.name": "Name",
  "field.daily_hours": "Daily hours",
  "field.max_days_per_week": "Max days/week",
  "field.overtime_allowed": "Overtime allowed",
  "field.skills": "Skills",
  "field.team_ids": "Teams",
  "field.operator_id": "Operator",
  "field.operator_ids": "Operators",
  "field.type": "Type",
  "field.start_date": "From",
  "field.end_date": "To",
  "field.team_id": "Team",
  "field.date": "Date",
  "field.hour": "Hour",
  "field.required": "Required",
  "field.required_skill": "Required with skill",
  "field.skill": "Skill",
  "field.plan_id": "Plan",
  "field.weeks": "Weeks",

  "reason.missing_skill": "does not have the required skill",
  "reason.not_eligible": "not qualified for this team",
  "reason.absent": "absent (vacation/permit/sick leave)",
  "reason.already_covering": "already on shift in this time slot",
  "reason.assigned_other_team": "on shift for another team in the same time slot",
  "reason.already_assigned_today": "already on shift today in another time slot",
  "reason.week_days_limit": "weekly day limit reached",
  "reason.week_hours_limit": "weekly hours limit reached",
  "reason.available_tradeoff": "available, left out to balance the plan overall",
  "soft.weekend_fairness": "Weekends not fairly distributed",
  "soft.evening_fairness": "Evening shifts not fairly distributed",
  "soft.week_homogeneity": "Start times not uniform across the week",
  "soft.stability": "Unstable start times on consecutive days",

  "alerts.none": "No alerts: coverage and constraints are met.",
  "alerts.gapBadge": "Coverage gap",
  "alerts.missing": "{n} operators missing",
  "alerts.missingSkill": "{n} bilingual",
  "alerts.explain": "Explain with {name}",
  "alerts.softBadge": "Soft constraint",
  "alerts.spread": "spread {n}",
  "alerts.excess": "excess {n}",
  "alerts.changes": "changes {n}",
  "alerts.starts": "{n} different start times",
  "alerts.shifts": "{n} shifts",
  "alerts.summary": "Summary",
  "alerts.criticalDays": "Critical days",
  "alerts.noCritical": "No critical days",

  "heatmap.covered": "Covered",
  "heatmap.partial": "Partial",
  "heatmap.uncovered": "Uncovered",
  "heatmap.none": "No requirement",

  "vitals.coverage": "Coverage",
  "vitals.coverageAria": "Coverage {n}%",
  "vitals.gap_one": "gap",
  "vitals.gap_other": "gaps",
  "vitals.soft": "soft",
  "vitals.onShifts": "over {n} shifts",
  "vitals.absence_one": "absence in the period",
  "vitals.absence_other": "absences in the period",
  "vitals.tabGrid": "Shift grid",
  "vitals.tabHeatmap": "Hourly coverage",
  "vitals.tabAlerts": "Alerts",
  "vitals.gapsTitle": "Coverage gaps",
  "vitals.allCovered": "Every required hour is covered.",
  "vitals.gapsSummary": "{cells} uncovered cells, {hours} person-hours missing.",
  "vitals.softTitle": "Soft constraints",
  "vitals.noSoft": "No soft violations: the plan also meets the preferences.",

  "chat.name": "{name}",
  "chat.subtitle": "Data, shifts and alerts",
  "chat.greeting": "Hi, I'm {name}. Ask me to enter data, generate shifts or explain alerts.",
  "chat.dialogLabel": "{name}, the assistant",
  "chat.widthLabel": "Width of the {name} panel",
  "chat.hide": "Hide {name}",
  "chat.undock": "Detach into a window",
  "chat.dock": "Dock to the right",
  "chat.resize": "Drag to resize",
  "chat.placeholder": "Type…",
  "chat.send": "Send",
  "chat.confirmAction": "Confirm action: {label}",
  "chat.confirm": "Confirm",
  "chat.reject": "Reject",
  "chat.error": "Error: {msg}",
  "chat.retry": "Retry",
  "chat.cancelled": "❌ Cancelled: {label}",
  "chat.actionError": "⚠️ Error on {label}: {msg}",
  "chat.doubtTitle": "Before sending: who do you mean?",
  "chat.doubtQuestion": "Who do you mean by “{text}”?",
  "chat.notOperator": "Not an operator",
  "chat.editMessage": "Edit message",

  "settings.subtitle": "Provider and credentials for {name}, the AI assistant",
  "settings.provider": "Provider",
  "settings.anthropicSub": "Claude · recommended",
  "settings.openaiSub": "or compatible endpoint",
  "settings.keySaved": "{hint} (saved)",
  "settings.keyEnvHint": "{hint} (from environment variable)",
  "settings.keyEnvNote":
    "The key comes from the WORKFORCE_API_KEY environment variable and cannot be changed or removed here. To change it, edit the variable and restart the backend.",
  "settings.keyPaste": "Paste the API key",
  "settings.hide": "Hide",
  "settings.show": "Show",
  "settings.removeKey": "Remove key",
  "settings.keyNote":
    "Stored as plain text in the app's local database and never sent back to the browser. Leave empty to keep the saved one; with «Remove key» you delete it and {name} stops working.",
  "settings.model": "Model (optional)",
  "settings.modelPlaceholder": "provider default",
  "settings.saved": "Saved ✓",

  "teams.subtitle": "service hours and assigned operators",
  "teams.new": "New team",
  "teams.edit": "Edit team",
  "teams.name": "Team name",
  "teams.closed": "Closed",
  "teams.none": "No teams. Create one.",
  "teams.operators_one": "{n} operator",
  "teams.operators_other": "{n} operators",
  "teams.openDays_one": "{n} open day",
  "teams.openDays_other": "{n} open days",

  "plans.title": "Shift plans",
  "plans.new": "New plan",
  "plans.english": "{n} with English skill",
  "plans.openAbsences": "Open absences",
  "plans.colPlan": "Plan",
  "plans.colPeriod": "Period",
  "plans.colStatus": "Status",
  "plans.colAlerts": "Alerts",
  "plans.active": "Active",
  "plans.generated": "Generated",
  "plans.draft": "Draft",
  "plans.running": "Running…",
  "plans.generate": "Generate",
  "plans.deleteAria": "Delete plan {name}",
  "plans.none": "No plans. Create one to get started.",
  "plans.name": "Plan name",
  "plans.create": "Create plan",

  "plan.generating": "Generating…",
  "plan.regenerate": "Regenerate",
  "plan.saving": "Saving…",
  "plan.saved": "Saved",
  "plan.unsaved": "There are unsaved changes in the shift grid.",
  "plan.saveContinue": "Save and continue",
  "plan.discard": "Discard changes",
  "plan.stay": "Stay on the grid",
  "plan.explainPrompt": "Explain the coverage gap on {date} at {hour}:00 in plan {plan} and suggest a solution.",

  "absences.subtitle": "{month} timeline",
  "absences.inMonth_one": "{n} absence this month",
  "absences.inMonth_other": "{n} absences this month",
  "absences.add": "Record absence",
  "absences.operator": "Operator",
  "absences.operatorPlaceholder": "Operator…",
  "absences.type": "Type",
  "absences.submit": "Add",
  "absences.timeline": "Timeline — {month}",
  "absences.noneInMonth": "No absences in {month}.",
  "absences.days_one": "{n} day",
  "absences.days_other": "{n} days",
  "absences.noneInFilter": "No absences match this filter.",

  "operators.inSystem_one": "{n} operator in the system",
  "operators.inSystem_other": "{n} operators in the system",
  "operators.importCsv": "Import CSV",
  "operators.new": "New operator",
  "operators.edit": "Edit operator",
  "operators.selected": "{n} selected",
  "operators.chooseTeam": "Choose a team…",
  "operators.assign": "Assign to team",
  "operators.unassign": "Remove from team",
  "operators.clearSelection": "Clear selection",
  "operators.batchAdded": "{n} operators assigned to team {team}",
  "operators.batchRemoved": "{n} operators removed from team {team}",
  "operators.selectAll": "Select all",
  "operators.select": "Select {name}",
  "operators.colHours": "Hours/day",
  "operators.colMaxDays": "Max days",
  "operators.colOvertime": "Overtime",
  "operators.none": "No operators.",
  "operators.name": "Name",
  "operators.dailyHours": "Daily hours",
  "operators.maxDays": "Max days/week",
  "operators.overtimeAllowed": "Overtime allowed",
  "operators.skills": "Skills",
  "operators.newSkill": "New skill…",

  "import.done": "Imported {n} rows",
  "import.errors": " — errors: {errors}",

  "coverage.title": "Minimum coverage",
  "coverage.subtitle": "Weekly matrix and bulk apply",
  "coverage.importForecast": "Import forecast",
  "coverage.teamPlaceholder": "Team…",
  "coverage.bilShort": "Bil.",
  "coverage.edit": "Edit {day} {hour}:00",
  "coverage.applyDates": "Apply to dates",
  "coverage.cellHint": "Updates every {day} in the From–To range.",
  "coverage.bulk": "Apply in bulk",
  "coverage.hourFrom": "From",
  "coverage.hourTo": "To",
  "coverage.applyPeriod": "Apply to period",

  "grid.morning": "Morning",
  "grid.midday": "Mid shift",
  "grid.evening": "Evening",
  "grid.legendLabel": "Color legend and keyboard shortcuts",
  "grid.label": "Shifts by operator and day",
  "grid.prevWeek": "Previous week",
  "grid.nextWeek": "Next week",
  "grid.perWeek": "{n}h/wk",
  "grid.stateShift": "shift {start}:00–{end}:00",
  "grid.stateAbsence": "absence {code}",
  "grid.stateClosed": "closed day",
  "grid.stateNone": "no shift",
  "grid.missingHours": "Missing hours",
  "grid.teamColors": "· colors by team",
  "grid.hint": "Drag a shift, or use the arrow keys and Enter on the keyboard.",
  "grid.violations": "Violations",
  "grid.overtime": "Overtime to confirm",
  "grid.gapLine": "{date} {hour}:00 {team} — {n} missing",
  "grid.gapSkill": ", {n} bilingual",
  "grid.start": "Start",
  "grid.duration": "Duration",
  "grid.set": "Set",
  "grid.remove": "Remove",
};

const DICTS: Record<Lang, Record<Key, string>> = { it: IT, en: EN };

type Params = Record<string, string | number>;
type PluralBase = Key extends infer K ? (K extends `${infer B}_one` ? B : never) : never;

let current: Lang = "it";
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;

/** Lingua iniziale: la scelta salvata, altrimenti il browser (en* -> inglese, il resto italiano). */
export function detectLang(stored: string | null | undefined, browser: string | undefined): Lang {
  if (stored === "it" || stored === "en") return stored;
  return browser?.toLowerCase().startsWith("en") ? "en" : "it";
}

function apply(lang: Lang) {
  current = lang;
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}

/** Da chiamare una volta all'avvio, prima del primo render. */
export function initLang() {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* storage non disponibile: si usa il browser */
  }
  apply(detectLang(stored, typeof navigator === "undefined" ? undefined : navigator.language));
}

export function setLang(lang: Lang) {
  apply(lang);
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* preferenza solo di comodità: se non si salva, pazienza */
  }
  listeners.forEach((l) => l());
}

const fill = (text: string, params: Params) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));

/** Testo nella lingua corrente. {name} è sempre il nome dell'assistente. */
export function t(key: Key, params: Params = {}): string {
  return fill(DICTS[current][key], { name: ASSISTANT_NAME, ...params });
}

/** Plurale: usa la chiave `<base>_one` se n è 1, altrimenti `<base>_other`; {n} è il numero. */
export function tn(base: PluralBase, n: number, params: Params = {}): string {
  return t(`${base}_${n === 1 ? "one" : "other"}` as Key, { n, ...params });
}

/** Come t() per una chiave costruita a runtime (es. un codice del server): undefined se non c'è. */
export function tryT(key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(DICTS[current], key) ? t(key as Key) : undefined;
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/** Lingua corrente e funzione per cambiarla; il componente si ridisegna al cambio. */
export function useLang(): [Lang, (lang: Lang) => void] {
  return [useSyncExternalStore(subscribe, getLang), setLang];
}

/** `t` legato al componente: chi lo usa si ridisegna quando cambia la lingua. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getLang);
  return t;
}
