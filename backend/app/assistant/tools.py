from datetime import date as Date

from app.i18n import t
from app.models import Absence, Assignment, CoverageRequirement, Operator, Plan, Team
from app.schemas import (AbsenceIn, AbsenceOut, CoverageIn, CoverageOut, OperatorIn, OperatorOut,
                         TeamOut)


def _obj(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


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
                "reasons": [{"operator_id": r["operator_id"], "nome": f"[OP_{r['operator_id']}]",
                             "motivo": REASON_IT.get(r["reason"], "non disponibile per questa fascia")}
                            for r in a.get("reasons", [])],
            })
        elif a.get("type") == "SOFT_VIOLATION":
            out.append({"tipo": "avviso_qualita",
                        "descrizione": SOFT_KIND_IT.get(a.get("kind"), "assetto migliorabile")})
    return out


TOOLS = [
    {"name": "list_teams", "description": "Elenca i team con orari di servizio.",
     "parameters": _obj({}), "write": False},
    {"name": "list_operators", "description": "Elenca gli operatori con ore, skill e team.",
     "parameters": _obj({
         "team_id": {"type": "integer"},
         "operator_id": {"type": "integer"},
     }), "write": False},
    {"name": "list_absences", "description": "Elenca ferie, permessi e malattie inserite.",
     "parameters": _obj({
         "team_id": {"type": "integer"},
         "operator_id": {"type": "integer"},
         "date_from": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
         "date_to": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
     }), "write": False},
    {"name": "list_plans", "description": "Elenca i piani con stato e numero di alert.",
     "parameters": _obj({}), "write": False},
    {"name": "get_plan_alerts",
     "description": "Alert di un piano con diagnosi per operatore (perché ogni operatore non copre il buco).",
     "parameters": _obj({"plan_id": {"type": "integer"}}, ["plan_id"]), "write": False},
    {"name": "get_plan_shifts",
     "description": "Legge i turni assegnati in un piano. Filtra opzionalmente per team, operatore e periodo (per un solo giorno usa la stessa data in date_from e date_to).",
     "parameters": _obj({
         "plan_id": {"type": "integer"},
         "team_id": {"type": "integer"},
         "operator_id": {"type": "integer"},
         "date_from": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
         "date_to": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
     }, ["plan_id"]), "write": False},
    {"name": "list_coverage",
     "description": "Legge il fabbisogno di copertura oraria (operatori richiesti e bilingue). Filtra opzionalmente per team e periodo.",
     "parameters": _obj({
         "team_id": {"type": "integer"},
         "date_from": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
         "date_to": {"type": "string", "description": "YYYY-MM-DD (inclusa)"},
     }), "write": False},
    {"name": "create_operator", "description": "Crea un operatore.",
     "parameters": _obj({
         "name": {"type": "string"},
         "daily_hours": {"type": "integer", "enum": [4, 6, 8]},
         "max_days_per_week": {"type": "integer"},
         "overtime_allowed": {"type": "boolean"},
         "skills": {"type": "array", "items": {"type": "string"}},
         "team_ids": {"type": "array", "items": {"type": "integer"}}},
         ["name", "daily_hours", "team_ids"]), "write": True},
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
         "required_skill": {"type": "integer"},
         "skill": {"type": "string", "description": "skill richiesta (default english)"}},
         ["team_id", "date", "hour", "required"]), "write": True},
    {"name": "run_plan", "description": "Genera (o rigenera) i turni di un piano.",
     "parameters": _obj({"plan_id": {"type": "integer"}}, ["plan_id"]), "write": True},
    {"name": "extend_plan",
     "description": ("Aggiunge una o più settimane a un piano esistente: estende il "
                      "periodo, ricopia la copertura dell'ultima settimana sulle nuove "
                      "date e rigenera i turni tenendo fissi quelli già presenti. I turni "
                      "non più compatibili (ore da contratto, team o assenze cambiati) "
                      "vengono cancellati ed elencati nel risultato, in `dropped`."),
     "parameters": _obj({"plan_id": {"type": "integer"},
                         "weeks": {"type": "integer", "description": "default 1"}},
                        ["plan_id"]), "write": True},
]

_WRITE = {t["name"] for t in TOOLS if t["write"]}
_REQUIRED = {t["name"]: t["parameters"]["required"] for t in TOOLS}
READ_TOOLS = [t for t in TOOLS if not t["write"]]


def sanitize_write_result(name: str, result: dict) -> dict:
    """Pulisce l'esito di una scrittura prima che torni al provider AI: nomi
    sostituiti da `[OP_<id>]`, alert sanitizzati e nessun dettaglio interno."""
    if name == "create_operator":
        op = result["created"]
        return {"created": {**op, "name": f"[OP_{op['id']}]"}}
    if name == "create_absence":
        return {"created": "absence"}
    if name == "set_coverage":
        return {"updated": "coverage"}
    if name in ("run_plan", "extend_plan"):
        alerts = result.get("alerts", [])
        out = {
            "status": result["status"],
            "assignments": result["assignments"],
            "n_alerts": len(alerts),
            "alerts": sanitize_alerts(alerts),
        }
        if name == "extend_plan":
            out["extended_to"] = result["extended_to"]
            out["coverage_copied"] = result["coverage_copied"]
            out["unpinned"] = result["unpinned"]
            out["dropped"] = [
                {**d, "name": f"[OP_{d['operator_id']}]"} for d in result.get("dropped", [])
            ]
        return out
    return {k: v for k, v in result.items() if k != "soft_report"}


def sanitize_action_payload(name: str, payload: dict) -> dict:
    """Toglie dai parametri dell'azione i dati sensibili per il provider
    (motivo delle assenze, nome dell'operatore appena creato)."""
    if name == "create_absence":
        return {k: v for k, v in payload.items() if k != "type"}
    if name == "create_operator":
        return {k: v for k, v in payload.items() if k != "name"}
    return dict(payload)


def is_write(name: str) -> bool:
    return name in _WRITE


def _missing(name: str, args: dict) -> str | None:
    """Campi obbligatori del tool assenti dal payload: senza questo controllo un
    args["..."] mancante diventa un KeyError, cioè un 500 generico."""
    missing = [k for k in _REQUIRED.get(name, []) if k not in args]
    return t("action_payload_missing", fields=", ".join(missing)) if missing else None


def _parse_int(args: dict, key: str) -> tuple[int | None, str | None]:
    val = args.get(key)
    if val is None:
        return None, None
    if type(val) is not int or not (-2**63 < val < 2**63):
        return None, t("tool_bad_int", field=key)
    return val, None


def _parse_date(args: dict, key: str) -> tuple[Date | None, str | None]:
    val = args.get(key)
    if val is None:
        return None, None
    if isinstance(val, str):
        try:
            return Date.fromisoformat(val.strip()), None
        except ValueError:
            pass
    return None, t("tool_bad_date", field=key)


def _parse_date_range(args: dict) -> tuple[Date | None, Date | None, str | None]:
    date_from, err = _parse_date(args, "date_from")
    if err:
        return None, None, err
    date_to, err = _parse_date(args, "date_to")
    if err:
        return None, None, err
    if date_from is not None and date_to is not None and date_to < date_from:
        return None, None, t("tool_bad_date_range")
    return date_from, date_to, None


def _parse_filters(args: dict, *, operator: bool = True, dates: bool = True) -> tuple[dict, str | None]:
    team_id, err = _parse_int(args, "team_id")
    if err:
        return {}, err
    operator_id = None
    if operator:
        operator_id, err = _parse_int(args, "operator_id")
        if err:
            return {}, err
    date_from = date_to = None
    if dates:
        date_from, date_to, err = _parse_date_range(args)
        if err:
            return {}, err
    return {"team_id": team_id, "operator_id": operator_id,
            "date_from": date_from, "date_to": date_to}, None


def _get_plan(args: dict, db) -> tuple[Plan | None, str | None]:
    plan_id, err = _parse_int(args, "plan_id")
    if err or plan_id is None:
        return None, err or t("tool_bad_int", field="plan_id")
    plan = db.get(Plan, plan_id)
    return (plan, None) if plan else (None, t("plan_not_found"))


def _filter_team_dates(q, model, f: dict):
    if f["team_id"] is not None:
        q = q.filter(model.team_id == f["team_id"])
    if f["date_from"] is not None:
        q = q.filter(model.date >= f["date_from"])
    if f["date_to"] is not None:
        q = q.filter(model.date <= f["date_to"])
    return q


def execute_read(name: str, args: dict, db):
    if error := _missing(name, args):
        return {"error": error}
    if name == "list_teams":
        return [TeamOut.model_validate(t).model_dump() for t in db.query(Team).all()]
    if name == "list_operators":
        f, err = _parse_filters(args, dates=False)
        if err:
            return {"error": err}
        q = db.query(Operator)
        if f["operator_id"] is not None:
            q = q.filter(Operator.id == f["operator_id"])
        ops = q.all()
        if f["team_id"] is not None:
            ops = [o for o in ops if f["team_id"] in (o.team_ids or [])]
        # il nome non esce mai: solo il segnaposto, che il backend rimette al suo posto
        return [{**OperatorOut.model_validate(o).model_dump(), "name": f"[OP_{o.id}]"} for o in ops]
    if name == "list_absences":
        f, err = _parse_filters(args)
        if err:
            return {"error": err}
        q = db.query(Absence)
        if f["operator_id"] is not None:
            q = q.filter(Absence.operator_id == f["operator_id"])
        if f["team_id"] is not None:
            op_ids = [o.id for o in db.query(Operator).all() if f["team_id"] in (o.team_ids or [])]
            if not op_ids:
                return []
            q = q.filter(Absence.operator_id.in_(op_ids))
        if f["date_from"] is not None:
            q = q.filter(Absence.end_date >= f["date_from"])
        if f["date_to"] is not None:
            q = q.filter(Absence.start_date <= f["date_to"])
        rows = q.order_by(Absence.start_date, Absence.operator_id).all()
        # il motivo (malattia compresa) resta nel database: al provider arriva solo "assente"
        return [{**{k: v for k, v in AbsenceOut.model_validate(a).model_dump().items()
                    if k != "type"},
                 "operator_name": f"[OP_{a.operator_id}]",
                 "stato": "assente"} for a in rows]
    if name == "list_plans":
        return [{"id": p.id, "nome": p.name, "team_ids": p.team_ids, "stato": p.status,
                 "dal": p.start_date.isoformat(), "al": p.end_date.isoformat(),
                 "n_alert": len(p.alerts)} for p in db.query(Plan).all()]
    if name == "get_plan_alerts":
        plan, err = _get_plan(args, db)
        return {"error": err} if err else sanitize_alerts(plan.alerts)
    if name == "get_plan_shifts":
        f, err = _parse_filters(args)
        if err:
            return {"error": err}
        plan, err = _get_plan(args, db)
        if err:
            return {"error": err}
        q = _filter_team_dates(db.query(Assignment).filter(Assignment.plan_id == plan.id), Assignment, f)
        if f["operator_id"] is not None:
            q = q.filter(Assignment.operator_id == f["operator_id"])
        rows = q.order_by(Assignment.date, Assignment.start_hour, Assignment.operator_id).all()
        return [{"operator_id": a.operator_id, "operator_name": f"[OP_{a.operator_id}]",
                 "team_id": a.team_id, "date": a.date.isoformat(),
                 "start_hour": a.start_hour, "end_hour": a.end_hour, "break_hour": a.break_hour}
                for a in rows]
    if name == "list_coverage":
        f, err = _parse_filters(args, operator=False)
        if err:
            return {"error": err}
        q = _filter_team_dates(db.query(CoverageRequirement), CoverageRequirement, f)
        rows = q.order_by(CoverageRequirement.date, CoverageRequirement.team_id, CoverageRequirement.hour).all()
        return [CoverageOut.model_validate(c).model_dump() for c in rows]
    return {"error": t("tool_unknown", name=name)}


_ID_FIELDS = {"operator_id": Operator, "operator_ids": Operator,
              "team_id": Team, "team_ids": Team, "plan_id": Plan}


def _id_name(model, value, db) -> str:
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value)
    # oltre 2**63 SQLite alza OverflowError: l'id non può comunque esistere
    if not isinstance(value, int) or isinstance(value, bool) or not 0 < value < 2**63:
        return "inesistente"
    row = db.get(model, value)
    return row.name if row else "inesistente"


def payload_labels(args: dict, db) -> dict:
    """Nomi degli operatori, team e piani a cui puntano gli id del payload, per la
    card di conferma: con il solo id un riferimento sbagliato non si riconosce."""
    labels = {}
    for key, model in _ID_FIELDS.items():
        if key not in args:
            continue
        value = args[key]
        labels[key] = ([_id_name(model, v, db) for v in value] if isinstance(value, list)
                       else _id_name(model, value, db))
    return labels


class ToolError(Exception):
    """Fallimento di un tool write che deve essere visibile all'utente, non incassato
    come se l'azione fosse riuscita."""


def execute_write(name: str, args: dict, db) -> dict:
    if error := _missing(name, args):
        raise ToolError(error)
    for key in _ID_FIELDS.keys() & args.keys():
        values = args[key] if isinstance(args[key], list) else [args[key]]
        # come _id_name: solo int veri, non bool, float o stringhe che pydantic/db.get coerciscono
        if any(type(v) is not int for v in values):
            raise ToolError(t("action_ids_int", field=key))
    if name == "create_operator":
        # la stessa route REST: anche i team devono esistere (l'azione può essere
        # confermata dopo che il team è stato cancellato)
        from app.routers.operators import create_operator
        op = create_operator(OperatorIn(**args), db)
        return {"created": OperatorOut.model_validate(op).model_dump()}
    if name == "create_absence":
        # la stessa route REST: AbsenceIn (date in ordine) e check_operator
        from app.routers.absences import create_absence
        create_absence(AbsenceIn(**args), db)
        return {"created": "absence"}
    if name == "set_coverage":
        data = CoverageIn(**args)
        if not db.get(Team, data.team_id):
            raise ToolError(t("tool_team_missing"))
        from app.routers.coverage import upsert
        upsert(db, data)
        db.commit()
        return {"updated": "coverage"}
    if name == "run_plan":
        from app.routers.plans import run_plan
        return run_plan(args["plan_id"], db)
    if name == "extend_plan":
        from app.routers.plans import extend_plan
        from app.schemas import PlanExtendIn
        return extend_plan(args["plan_id"], PlanExtendIn(weeks=args.get("weeks", 1)), db)
    raise ToolError(t("tool_unknown", name=name))
