from collections import defaultdict
from datetime import timedelta

from app.i18n import t
from app.solver.catalog import BREAK_DURATIONS, BREAK_OFFSETS, worked_hours
from app.solver.engine import contract_days_by_week, is_absent, iso_weeks


def validate_assignments(assignments, operators, absences, coverage, rules, catalog=None, period=None) -> dict:
    violations = []
    ops = {o.id: o for o in operators}

    # assegnazioni verso operatori inesistenti (cancellati o non inclusi nel piano):
    # segnalale ed escludile da ogni controllo e dal conteggio copertura.
    for a in assignments:
        if a.operator_id not in ops:
            violations.append({"code": "unknown_operator", "operator_id": a.operator_id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_unknown_operator")})
    assignments = [a for a in assignments if a.operator_id in ops]

    by_op_date = defaultdict(list)
    for a in assignments:
        by_op_date[(a.operator_id, a.date)].append(a)

    for (oid, d), lst in by_op_date.items():
        if len(lst) > 1:
            violations.append({"code": "double_booking", "operator_id": oid,
                               "date": d.isoformat(), "severity": "error",
                               "detail": t("x_double_booking", n=len(lst))})

    for a in assignments:
        op = ops[a.operator_id]
        if a.team_id not in op.team_ids:
            violations.append({"code": "not_eligible", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_not_eligible", team=a.team_id)})
        if is_absent(op.id, a.date, a.start_hour, a.end_hour, absences):
            violations.append({"code": "absence_conflict", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_absence_conflict")})
        worked = worked_hours(a)
        if worked != op.daily_hours:
            violations.append({"code": "duration_mismatch", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_duration", worked=worked, expected=op.daily_hours)})
        needs_break = op.daily_hours in BREAK_DURATIONS
        if needs_break and (a.break_hour is None
                            or (a.break_hour - a.start_hour) not in BREAK_OFFSETS):
            violations.append({"code": "break_invalid", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_break_8h")})
        if not needs_break and a.break_hour is not None:
            violations.append({"code": "break_invalid", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": t("x_break_none")})

    # limiti settimanali
    by_op_week = defaultdict(list)
    for a in assignments:
        by_op_week[(a.operator_id, a.date.isocalendar()[:2])].append(a)
    for (oid, week), lst in by_op_week.items():
        op = ops[oid]
        days = {a.date for a in lst}
        if len(days) > op.max_days_per_week:
            if op.overtime_allowed:
                violations.append({"code": "overtime_day", "operator_id": oid,
                                   "date": min(days).isoformat(), "severity": "warning",
                                   "detail": t("x_overtime", n=len(days), max=op.max_days_per_week)})
            else:
                violations.append({"code": "week_days_limit", "operator_id": oid,
                                   "date": min(days).isoformat(), "severity": "error",
                                   "detail": t("x_week_days", n=len(days), max=op.max_days_per_week)})

    # ore da contratto: giorni lavorati < giorni dovuti nella settimana
    if catalog:
        due_days = contract_days_by_week(operators, absences, catalog, rules, period)
        weeks = iso_weeks(s.date for s in catalog)
        for op in operators:
            for week, wdates in weeks.items():
                due = due_days[(op.id, week)]
                done = len({a.date for a in assignments
                            if a.operator_id == op.id and a.date in wdates})
                if done < due:
                    violations.append({"code": "contract_days", "operator_id": op.id,
                                       "date": wdates[0].isoformat(), "severity": "error",
                                       "detail": t("x_contract_days", done=done, due=due)})
                # H4 del solver: giorni di riposo minimi, solo nelle settimane piene
                rest = rules["min_rest_days_per_week"]
                if len(wdates) == 7 and done > 7 - rest:
                    violations.append({"code": "rest_days", "operator_id": op.id,
                                       "date": wdates[0].isoformat(),
                                       "severity": "warning" if op.overtime_allowed else "error",
                                       "detail": t("x_rest_days", done=done, rest=rest)})

    # riposo tra turni consecutivi
    min_rest = rules["min_rest_hours_between_shifts"]
    by_op = defaultdict(list)
    for a in assignments:
        by_op[a.operator_id].append(a)
    for oid, lst in by_op.items():
        lst.sort(key=lambda a: (a.date, a.start_hour))
        for prev, cur in zip(lst, lst[1:]):
            if cur.date == prev.date + timedelta(days=1):
                if 24 - prev.end_hour + cur.start_hour < min_rest:
                    violations.append({"code": "rest_violation", "operator_id": oid,
                                       "date": cur.date.isoformat(), "severity": "error",
                                       "detail": t("x_rest_hours", hours=24 - prev.end_hour + cur.start_hour, min=min_rest)})

    # buchi copertura
    gaps = []
    for c in coverage:
        assigned = [a for a in assignments
                    if a.team_id == c.team_id and a.date == c.date
                    and a.start_hour <= c.hour < a.end_hour and a.break_hour != c.hour]
        skilled = [a for a in assigned if c.skill in ops[a.operator_id].skills]
        missing = max(0, c.required - len(assigned))
        missing_skill = max(0, c.required_skill - len(skilled))
        if missing or missing_skill:
            gaps.append({"team_id": c.team_id, "date": c.date.isoformat(), "hour": c.hour,
                         "missing": missing, "missing_skill": missing_skill, "skill": c.skill})

    return {"violations": violations, "gaps": gaps}
