from collections import defaultdict
from datetime import timedelta

from app.solver.catalog import BREAK_DURATIONS, BREAK_OFFSETS, worked_hours
from app.solver.engine import contract_days, is_absent, operator_full_day_absences, week_len_in_range


def validate_assignments(assignments, operators, absences, coverage, rules, catalog=None, period=None) -> dict:
    violations = []
    ops = {o.id: o for o in operators}

    # assegnazioni verso operatori inesistenti (cancellati o non inclusi nel piano):
    # segnalale ed escludile da ogni controllo e dal conteggio copertura.
    for a in assignments:
        if a.operator_id not in ops:
            violations.append({"code": "unknown_operator", "operator_id": a.operator_id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": "operatore inesistente o non incluso nel piano"})
    assignments = [a for a in assignments if a.operator_id in ops]

    by_op_date = defaultdict(list)
    for a in assignments:
        by_op_date[(a.operator_id, a.date)].append(a)

    for (oid, d), lst in by_op_date.items():
        if len(lst) > 1:
            violations.append({"code": "double_booking", "operator_id": oid,
                               "date": d.isoformat(), "severity": "error",
                               "detail": f"{len(lst)} turni nello stesso giorno"})

    for a in assignments:
        op = ops[a.operator_id]
        if a.team_id not in op.team_ids:
            violations.append({"code": "not_eligible", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": f"team {a.team_id} non abilitato"})
        if is_absent(op.id, a.date, a.start_hour, a.end_hour, absences):
            violations.append({"code": "absence_conflict", "operator_id": op.id,
                               "date": a.date.isoformat(), "severity": "error",
                               "detail": "turno in periodo di assenza"})
        worked = worked_hours(a)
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
                                   "detail": f"straordinario: {len(days)} giorni (max ordinario {op.max_days_per_week})"})
            else:
                violations.append({"code": "week_days_limit", "operator_id": oid,
                                   "date": min(days).isoformat(), "severity": "error",
                                   "detail": f"{len(days)} giorni > max {op.max_days_per_week}"})

    # ore da contratto: giorni lavorati < giorni dovuti nella settimana
    if catalog:
        first, last = period or (min(s.date for s in catalog), max(s.date for s in catalog))
        weeks = defaultdict(set)
        slots_by_date = defaultdict(list)
        teams_by_date = defaultdict(set)
        for s in catalog:
            weeks[s.date.isocalendar()[:2]].add(s.date)
            slots_by_date[s.date].append(s)
            teams_by_date[s.date].add(s.team_id)
        for op in operators:
            for week, wdates in sorted(weeks.items()):
                available = sum(
                    1 for d in wdates
                    if any(s.team_id in op.team_ids and worked_hours(s) == op.daily_hours
                           and not is_absent(op.id, d, s.start_hour, s.end_hour, absences)
                           for s in slots_by_date[d]))
                due = contract_days(op.max_days_per_week,
                                    week_len_in_range(min(wdates), first, last), available,
                                    rules["min_rest_days_per_week"],
                                    operator_full_day_absences(op, wdates, teams_by_date, absences))
                done = len({a.date for a in assignments
                            if a.operator_id == op.id and a.date in wdates})
                if done < due:
                    violations.append({"code": "contract_days", "operator_id": op.id,
                                       "date": min(wdates).isoformat(), "severity": "error",
                                       "detail": f"{done} giorni < {due} da contratto"})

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
                                       "detail": f"riposo {24 - prev.end_hour + cur.start_hour}h < {min_rest}h"})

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
