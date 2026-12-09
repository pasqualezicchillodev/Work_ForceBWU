from datetime import date as Date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Absence, Assignment, CoverageRequirement, Operator, Plan, Team
from app.rules import DEFAULT_RULES
from app.schemas import AssignmentIn, AssignmentOut, CoverageIn, PlanExtendIn, PlanIn, PlanOut
from app.solver.catalog import generate_catalog
from app.solver.diagnostics import diagnose_gaps, soft_alerts, soft_report_from_assignments
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, Gap, OperatorData, solve_plan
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
        OperatorData(o.id, o.name, o.daily_hours, o.max_days_per_week,
                     o.overtime_allowed, tuple(o.skills), tuple(o.team_ids))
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
    return [AssignmentData(a.operator_id, a.team_id, a.date, a.start_hour, a.end_hour, a.break_hour)
            for a in db.query(Assignment).filter_by(plan_id=plan_id).all()]


def store_alerts(plan: Plan, gaps, assignments, operators, absences, rules, soft_report) -> None:
    """Alert salvati sul piano (badge della lista, tab Alert, Frank): buchi di
    copertura con la diagnosi per operatore, più gli avvisi di qualità."""
    plan.alerts = (diagnose_gaps(gaps, assignments, operators, absences, rules)
                   + soft_alerts(assignments, operators, soft_report, rules))
    plan.soft_report = soft_report


def run_validation(db: Session, plan: Plan, refresh_alerts: bool = False) -> dict:
    """Valida i turni salvati del piano. Con `refresh_alerts` ricalcola anche gli
    alert del piano sui turni attuali (dopo una modifica manuale)."""
    teams, operators, absences, coverage = load_solver_inputs(db, plan)
    rules = {**DEFAULT_RULES, **plan.rules}
    durations = sorted({o.daily_hours for o in operators}) or rules["shift_durations"]
    catalog = generate_catalog(teams, plan.start_date, plan.end_date, durations)
    assignments = db_assignments_as_data(db, plan.id)
    result = validate_assignments(assignments, operators, absences, coverage, rules,
                                  catalog=catalog, period=(plan.start_date, plan.end_date))
    if refresh_alerts:
        gaps = [Gap(**{**g, "date": Date.fromisoformat(g["date"])}) for g in result["gaps"]]
        store_alerts(plan, gaps, assignments, operators, absences, rules,
                     soft_report_from_assignments(assignments, operators, rules))
    return result


def refresh_solved_plans_alerts(db: Session, plans) -> None:
    """Ricalcola gli alert salvati dei piani già risolti dopo una cancellazione a
    cascata (operatore, team): i turni o la copertura tolti cambiano i buchi."""
    db.flush()  # sessione senza autoflush: la validazione deve vedere le cancellazioni
    for plan in plans:
        if plan.status == "solved":
            run_validation(db, plan, refresh_alerts=True)


@router.post("", response_model=PlanOut)
def create_plan(data: PlanIn, db: Session = Depends(get_db)):
    plan = Plan(name=data.name, team_ids=data.team_ids, start_date=data.start_date,
                end_date=data.end_date, rules=data.rules.model_dump())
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


def solve_and_store(db: Session, plan: Plan, pinned=()) -> dict:
    """Risolve `plan` e salva il risultato. `pinned` sono assegnazioni da tenere
    fisse (es. i turni già confermati di un piano che si sta estendendo)."""
    rules = {**DEFAULT_RULES, **plan.rules}
    teams, operators, absences, coverage = load_solver_inputs(db, plan)
    durations = sorted({o.daily_hours for o in operators}) or rules["shift_durations"]
    catalog = generate_catalog(teams, plan.start_date, plan.end_date, durations)
    result = solve_plan(operators, absences, coverage, catalog, rules, pinned=pinned,
                        period=(plan.start_date, plan.end_date))
    if result.status == "INFEASIBLE":
        db.rollback()  # niente a metà (es. end_date spostata da extend_plan)
        raise HTTPException(422, "Impossibile generare i turni rispettando le ore da contratto: "
                                 "controlla giorni di apertura dei team, assenze e regole di riposo")
    db.query(Assignment).filter_by(plan_id=plan.id).delete()
    for a in result.assignments:
        db.add(Assignment(plan_id=plan.id, operator_id=a.operator_id, team_id=a.team_id,
                          date=a.date, start_hour=a.start_hour, end_hour=a.end_hour,
                          break_hour=a.break_hour))
    store_alerts(plan, result.gaps, result.assignments, operators, absences, rules,
                 result.soft_report)
    plan.status = "solved"
    # turni da tenere fissi che il solver non ha potuto agganciare (ore da contratto,
    # team o assenze cambiati): sono stati cancellati e l'utente deve sapere quali
    dropped = [{"operator_id": a.operator_id,
                "name": op.name if (op := db.get(Operator, a.operator_id)) else None,
                "team_id": a.team_id, "date": a.date.isoformat(),
                "start_hour": a.start_hour, "end_hour": a.end_hour, "break_hour": a.break_hour}
               for a in result.unpinned]
    db.commit()
    return {"status": result.status, "assignments": len(result.assignments),
            "alerts": plan.alerts, "soft_report": plan.soft_report,
            "unpinned": len(result.unpinned), "dropped": dropped}


@router.post("/{plan_id}/run")
def run_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    return solve_and_store(db, plan)


@router.post("/{plan_id}/extend")
def extend_plan(plan_id: int, data: PlanExtendIn, db: Session = Depends(get_db)):
    from app.routers.coverage import upsert

    plan = get_plan_or_404(db, plan_id)
    old_end = plan.end_date
    days = 7 * data.weeks
    new_end = old_end + timedelta(days=days)

    # copia la copertura dell'ultima settimana sulle nuove date: senza, la
    # settimana aggiunta resterebbe senza turni (il solver genera solo dove
    # c'è un CoverageRequirement).
    last_week = (db.query(CoverageRequirement)
                 .filter(CoverageRequirement.team_id.in_(plan.team_ids),
                         CoverageRequirement.date > old_end - timedelta(days=7),
                         CoverageRequirement.date <= old_end)
                 .all())
    existing_dates = {(c.team_id, c.date, c.hour) for c in
                       db.query(CoverageRequirement)
                       .filter(CoverageRequirement.team_id.in_(plan.team_ids),
                               CoverageRequirement.date > old_end,
                               CoverageRequirement.date <= new_end).all()}
    copied = 0
    for k in range(1, data.weeks + 1):
        offset = timedelta(days=7 * k)
        for c in last_week:
            new_date = c.date + offset
            if (c.team_id, new_date, c.hour) in existing_dates:
                continue  # non sovrascrivere copertura già configurata manualmente
            upsert(db, CoverageIn(team_id=c.team_id, date=new_date, hour=c.hour,
                                  required=c.required, required_skill=c.required_skill,
                                  skill=c.skill))
            copied += 1
    # nessun commit qui: copertura copiata, end_date e turni vengono salvati
    # insieme da solve_and_store; se il piano è impossibile si fa rollback di tutto.

    plan.end_date = new_end
    db.flush()  # la sessione non ha autoflush: la query del solver deve vedere copertura e end_date
    pinned = [a for a in db_assignments_as_data(db, plan.id) if a.date <= old_end]
    result = solve_and_store(db, plan, pinned=pinned)
    return {**result, "extended_to": new_end.isoformat(), "coverage_copied": copied}


@router.put("/{plan_id}/assignments")
def replace_assignments(plan_id: int, data: list[AssignmentIn], db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, plan_id)
    db.query(Assignment).filter_by(plan_id=plan.id).delete()
    for item in data:
        db.add(Assignment(plan_id=plan.id, **item.model_dump()))
    db.flush()  # sessione senza autoflush: la validazione deve vedere i turni nuovi
    # gli alert salvati vanno ricalcolati: un buco coperto a mano non deve restare
    result = run_validation(db, plan, refresh_alerts=True)
    db.commit()
    return result


@router.post("/{plan_id}/validate")
def validate_plan(plan_id: int, db: Session = Depends(get_db)):
    return run_validation(db, get_plan_or_404(db, plan_id))
