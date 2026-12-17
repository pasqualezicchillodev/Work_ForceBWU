"""Messaggi dell'API in italiano (default) e inglese, scelti da `Accept-Language`.

La lingua della richiesta sta in una ContextVar impostata dal middleware in main.py:
così `t()` si chiama ovunque senza passare `request`. Le colonne dei CSV restano italiane.
"""
from contextvars import ContextVar

ASSISTANT_NAME = "Frenk"  # unico punto in cui è definito il nome

_lang: ContextVar[str] = ContextVar("lang", default="it")


def parse_lang(header: str | None) -> str:
    """'en' se il primo tag di Accept-Language inizia con 'en', altrimenti 'it'."""
    first = (header or "").split(",")[0].strip().lower()
    return "en" if first.startswith("en") else "it"


def set_lang(lang: str) -> None:
    _lang.set(lang)


def get_lang() -> str:
    return _lang.get()


def t(key: str, **params) -> str:
    return MESSAGES[get_lang()][key].format(**params)


MESSAGES = {
    "it": {
        "origin_forbidden": "Origine della richiesta non consentita",
        "plan_not_found": "Piano non trovato",
        "team_not_found": "Team non trovato",
        "teams_not_found": "Team non trovati: {ids}",
        "operator_not_found": "Operatore non trovato",
        "operators_not_found": "Operatori non trovati: {ids}",
        "absence_not_found": "Assenza non trovata",
        "row_not_found": "Riga non trovata",
        "action_not_found": "Azione non trovata",
        "team_exists": "Team già esistente",
        "csv_bad_encoding": "File non valido: usare un CSV con codifica UTF-8",
        "csv_row": "riga {n}: {error}",
        "csv_missing_column": "riga {n}: colonna mancante {column}",
        "csv_team_unknown": "team '{team}' inesistente",
        "csv_row_incomplete": "riga incompleta",
        "csv_name_missing": "nome o cognome mancante",
        "csv_hours_nan": "daily_hours '{value}' non è un numero",
        "csv_hours_invalid": "daily_hours '{value}' non valido (ammessi 4, 6, 8)",
        "csv_teams_unknown": "team inesistente: {teams}",
        "csv_homonyms": "più operatori esistenti con nome '{name}'",
        "assistant_not_configured": "Assistente non configurato: imposta la API key nelle Impostazioni",
        "provider_http_error": "Errore dal provider AI (HTTP {status}): {detail}",
        "provider_timeout": "Il provider AI non ha risposto in tempo: riprova o scegli un modello più veloce",
        "provider_network": "Errore di rete verso il provider AI",
        "provider_bad_args": "Il provider AI ha inviato argomenti non validi per lo strumento {tool}: riprova",
        "provider_check_settings": "verifica API key e modello nelle Impostazioni",
        "step_limit": "Ho raggiunto il limite di passi per questa richiesta.",
        "operator_deleted": "operatore eliminato",
        "action_already": "Azione già {status}",
        "action_still_pending": "Azione ancora in attesa di conferma",
        "actions_batch_pending": "Ci sono ancora altre proposte in attesa di conferma",
        "action_payload_invalid": "Payload azione non valido: {error}",
        "action_payload_missing": "Payload azione non valido: manca {fields}",
        "action_ids_int": "Payload azione non valido: {field} deve contenere id interi",
        "action_failed": "Errore durante l'esecuzione dell'azione",
        "tool_team_missing": "team inesistente",
        "tool_unknown": "tool sconosciuto: {name}",
        "tool_bad_int": "Parametro non valido: {field} deve essere un intero",
        "tool_bad_date": "Parametro non valido: {field} deve essere una data YYYY-MM-DD",
        "tool_bad_date_range": "Intervallo di date non valido: date_to deve essere >= date_from",
        "plan_infeasible": "Impossibile generare i turni rispettando le ore da contratto: "
                           "controlla giorni di apertura dei team, assenze e regole di riposo",
        "plan_check": "{what} ({reason}): {fix}",
        "plan_rules_invalid": "Regole del piano «{name}» non valide",
        "plan_rules_fix": "il piano non si può modificare, eliminalo e ricrealo",
        "team_hours_invalid": "Orario di servizio del team «{name}» non valido",
        "team_hours_fix": "correggilo nella pagina Team",
        "absence_invalid": "Assenza di «{name}» dal {start} non valida",
        "absence_fix": "eliminala e reinseriscila nella pagina Assenze",
        "v_day_invalid": "Giorno non valido: {day} (usa {days})",
        "v_window_invalid": "Orario di {day} non valido: servono apertura e chiusura, "
                            "con 0 <= apertura < chiusura <= 24",
        "v_absence_dates": "end_date deve essere >= start_date",
        "v_absence_both_hours": "Per un'assenza a ore servono sia start_hour sia end_hour",
        "v_absence_hours": "Orario dell'assenza non valido: serve 0 <= start_hour < end_hour <= 24",
        "v_absence_type": "Tipo di assenza non valido: usa {types}",
        "v_plan_dates": "La data di fine non può precedere la data di inizio",
        "v_end_hour": "end_hour deve essere > start_hour",
        "v_break_hour": "break_hour deve stare tra start_hour ed end_hour",
        "x_unknown_operator": "operatore inesistente o non incluso nel piano",
        "x_double_booking": "{n} turni nello stesso giorno",
        "x_not_eligible": "team {team} non abilitato",
        "x_absence_conflict": "turno in periodo di assenza",
        "x_duration": "ore lavorate {worked}h ≠ {expected}h previste",
        "x_break_8h": "turno da 8h senza pausa valida (dopo 3, 4 o 5 ore)",
        "x_break_none": "pausa non prevista per questa durata",
        "x_overtime": "straordinario: {n} giorni (max ordinario {max})",
        "x_week_days": "{n} giorni > max {max}",
        "x_contract_days": "{done} giorni < {due} da contratto",
        "x_rest_days": "{done} giorni lavorati: servono almeno {rest} giorni di riposo",
        "x_rest_hours": "riposo {hours}h < {min}h",
    },
    "en": {
        "origin_forbidden": "Request origin not allowed",
        "plan_not_found": "Plan not found",
        "team_not_found": "Team not found",
        "teams_not_found": "Teams not found: {ids}",
        "operator_not_found": "Operator not found",
        "operators_not_found": "Operators not found: {ids}",
        "absence_not_found": "Absence not found",
        "row_not_found": "Row not found",
        "action_not_found": "Action not found",
        "team_exists": "Team already exists",
        "csv_bad_encoding": "Invalid file: use a CSV with UTF-8 encoding",
        "csv_row": "row {n}: {error}",
        "csv_missing_column": "row {n}: missing column {column}",
        "csv_team_unknown": "team '{team}' does not exist",
        "csv_row_incomplete": "incomplete row",
        "csv_name_missing": "first or last name missing",
        "csv_hours_nan": "daily_hours '{value}' is not a number",
        "csv_hours_invalid": "daily_hours '{value}' not valid (allowed: 4, 6, 8)",
        "csv_teams_unknown": "team does not exist: {teams}",
        "csv_homonyms": "more than one existing operator named '{name}'",
        "assistant_not_configured": "Assistant not configured: set the API key in Settings",
        "provider_http_error": "AI provider error (HTTP {status}): {detail}",
        "provider_timeout": "The AI provider did not answer in time: retry or pick a faster model",
        "provider_network": "Network error while contacting the AI provider",
        "provider_bad_args": "The AI provider sent invalid arguments for the tool {tool}: retry",
        "provider_check_settings": "check the API key and the model in Settings",
        "step_limit": "I reached the step limit for this request.",
        "operator_deleted": "deleted operator",
        "action_already": "Action already {status}",
        "action_still_pending": "Action is still pending confirmation",
        "actions_batch_pending": "Other proposed actions are still pending confirmation",
        "action_payload_invalid": "Invalid action payload: {error}",
        "action_payload_missing": "Invalid action payload: missing {fields}",
        "action_ids_int": "Invalid action payload: {field} must contain integer ids",
        "action_failed": "Error while running the action",
        "tool_team_missing": "team does not exist",
        "tool_unknown": "unknown tool: {name}",
        "tool_bad_int": "Invalid parameter: {field} must be an integer",
        "tool_bad_date": "Invalid parameter: {field} must be a YYYY-MM-DD date",
        "tool_bad_date_range": "Invalid date range: date_to must be >= date_from",
        "plan_infeasible": "Cannot generate shifts that respect the contract hours: "
                           "check team opening days, absences and rest rules",
        "plan_check": "{what} ({reason}): {fix}",
        "plan_rules_invalid": "Rules of plan «{name}» are not valid",
        "plan_rules_fix": "the plan cannot be edited, delete it and create it again",
        "team_hours_invalid": "Service hours of team «{name}» are not valid",
        "team_hours_fix": "fix them in the Teams page",
        "absence_invalid": "Absence of «{name}» from {start} is not valid",
        "absence_fix": "delete it and enter it again in the Absences page",
        "v_day_invalid": "Invalid day: {day} (use {days})",
        "v_window_invalid": "Hours of {day} not valid: opening and closing are required, "
                            "with 0 <= opening < closing <= 24",
        "v_absence_dates": "end_date must be >= start_date",
        "v_absence_both_hours": "An hourly absence needs both start_hour and end_hour",
        "v_absence_hours": "Absence hours not valid: need 0 <= start_hour < end_hour <= 24",
        "v_absence_type": "Invalid absence type: use {types}",
        "v_plan_dates": "The end date cannot be before the start date",
        "v_end_hour": "end_hour must be > start_hour",
        "v_break_hour": "break_hour must be between start_hour and end_hour",
        "x_unknown_operator": "operator does not exist or is not in the plan",
        "x_double_booking": "{n} shifts on the same day",
        "x_not_eligible": "team {team} not enabled",
        "x_absence_conflict": "shift during an absence",
        "x_duration": "worked hours {worked}h ≠ expected {expected}h",
        "x_break_8h": "8h shift without a valid break (after 3, 4 or 5 hours)",
        "x_break_none": "no break expected for this length",
        "x_overtime": "overtime: {n} days (regular max {max})",
        "x_week_days": "{n} days > max {max}",
        "x_contract_days": "{done} days < {due} required by contract",
        "x_rest_days": "{done} days worked: at least {rest} rest days needed",
        "x_rest_hours": "rest {hours}h < {min}h",
    },
}
