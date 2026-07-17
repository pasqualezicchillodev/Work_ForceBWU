from datetime import date as Date

from app.models import Absence, Operator, Plan, Team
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
         "required_skill": {"type": "integer"},
         "skill": {"type": "string", "description": "skill richiesta (default english)"}},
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
        if not db.get(Team, args["team_id"]):
            return {"error": "team inesistente"}
        from app.routers.coverage import upsert
        upsert(db, CoverageIn(**args))
        db.commit()
        return {"updated": "coverage"}
    if name == "run_plan":
        from app.routers.plans import run_plan
        return run_plan(args["plan_id"], db)
    return {"error": f"tool sconosciuto: {name}"}
