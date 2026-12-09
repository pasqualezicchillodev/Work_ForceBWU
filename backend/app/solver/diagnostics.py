from collections import defaultdict

from app.solver.engine import is_absent


def _homogeneity_detail(assignments, operators):
    names = {o.id: o.name for o in operators}
    by_ow = defaultdict(set)
    for a in assignments:
        by_ow[(a.operator_id, a.date.isocalendar()[:2])].add(a.start_hour)
    out = []
    for (oid, _wk), starts in by_ow.items():
        if len(starts) > 1:
            out.append({"operator_id": oid, "name": names.get(oid, str(oid)),
                        "distinct_starts": len(starts)})
    return out


def diagnose_gaps(gaps, assignments, operators, absences, rules) -> list[dict]:
    by_op_date = defaultdict(list)
    for a in assignments:
        by_op_date[(a.operator_id, a.date)].append(a)
    out = []
    for g in gaps:
        reasons = [
            {"operator_id": op.id, "name": op.name,
             "reason": _reason(op, g, by_op_date, absences)}
            for op in operators
        ]
        out.append({
            "type": "COVERAGE_GAP",
            "team_id": g.team_id,
            "date": g.date.isoformat(),
            "hour": g.hour,
            "missing": g.missing,
            "missing_skill": g.missing_skill,
            "skill": g.skill,
            "reasons": reasons,
        })
    return out


def _reason(op, gap, by_op_date, absences) -> str:
    if gap.missing == 0 and gap.missing_skill > 0 and gap.skill not in op.skills:
        return "missing_skill"
    if gap.team_id not in op.team_ids:
        return "not_eligible"
    if is_absent(op.id, gap.date, gap.hour, gap.hour + 1, absences):
        return "absent"
    todays = by_op_date.get((op.id, gap.date), [])
    for a in todays:
        if a.start_hour <= gap.hour < a.end_hour and a.break_hour != gap.hour:
            return "already_covering" if a.team_id == gap.team_id else "assigned_other_team"
    if todays:
        return "already_assigned_today"
    week = gap.date.isocalendar()[:2]
    week_assignments = [
        a for (oid, d), lst in by_op_date.items()
        if oid == op.id and d.isocalendar()[:2] == week
        for a in lst
    ]
    if len({a.date for a in week_assignments}) >= op.max_days_per_week:
        return "week_days_limit"
    return "available_tradeoff"


def soft_report_from_assignments(assignments, operators, rules) -> dict:
    """Le stesse misure soft del solver (equità weekend e serali, inizi diversi nella
    settimana), calcolate su turni già fissati, es. dopo una modifica manuale."""
    ids = {o.id for o in operators}
    weekend: dict[int, int] = defaultdict(int)
    evening: dict[int, int] = defaultdict(int)
    starts = defaultdict(set)
    for a in assignments:
        if a.operator_id not in ids:
            continue
        if a.date.weekday() >= 5:
            weekend[a.operator_id] += 1
        if a.end_hour >= rules["evening_start_hour"]:
            evening[a.operator_id] += 1
        starts[(a.operator_id, a.date.isocalendar()[:2])].add(a.start_hour)

    def spread(counts):
        if len(ids) < 2:
            return 0
        values = [counts[i] for i in ids]
        return max(values) - min(values)

    return {"weekend_spread": spread(weekend), "evening_spread": spread(evening),
            "week_homogeneity_excess": sum(len(s) - 1 for s in starts.values())}


def soft_alerts(assignments, operators, soft_report, rules) -> list[dict]:
    if not soft_report:
        return []
    weekend_counts: dict[int, int] = defaultdict(int)
    evening_counts: dict[int, int] = defaultdict(int)
    for a in assignments:
        if a.date.weekday() >= 5:
            weekend_counts[a.operator_id] += 1
        if a.end_hour >= rules["evening_start_hour"]:
            evening_counts[a.operator_id] += 1
    names = {o.id: o.name for o in operators}

    def detail(counts):
        return [{"operator_id": oid, "name": names.get(oid, str(oid)), "count": c}
                for oid, c in sorted(counts.items(), key=lambda kv: -kv[1])]

    alerts = []
    if soft_report.get("weekend_spread", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "weekend_fairness",
                       "spread": soft_report["weekend_spread"], "counts": detail(weekend_counts)})
    if soft_report.get("evening_spread", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "evening_fairness",
                       "spread": soft_report["evening_spread"], "counts": detail(evening_counts)})
    if soft_report.get("week_homogeneity_excess", 0) > 0:
        alerts.append({"type": "SOFT_VIOLATION", "kind": "week_homogeneity",
                       "excess": soft_report["week_homogeneity_excess"],
                       "counts": _homogeneity_detail(assignments, operators)})
    return alerts
