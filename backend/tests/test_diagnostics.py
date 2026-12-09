from datetime import date

from app.rules import DEFAULT_RULES
from app.solver.diagnostics import diagnose_gaps
from app.solver.engine import AbsenceData, AssignmentData, Gap, OperatorData

MON = date(2026, 8, 3)


def op(id, name, teams=(1,), skills=(), daily_hours=8):
    return OperatorData(id, name, daily_hours, 5, False, tuple(skills), tuple(teams))


def test_absent_reason():
    gap = Gap(1, MON, 9, 1, 0, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna")], [AbsenceData(1, MON, MON)], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "absent"
    assert out[0]["type"] == "COVERAGE_GAP"


def test_not_eligible_reason():
    gap = Gap(1, MON, 9, 1, 0, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna", teams=(2,))], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "not_eligible"


def test_week_days_limit_reason():
    gap = Gap(1, date(2026, 8, 8), 9, 1, 0, "english")
    assignments = [AssignmentData(1, 1, date(2026, 8, 3 + i), 9, 17) for i in range(5)]
    out = diagnose_gaps([gap], assignments, [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "week_days_limit"


def test_missing_skill_reason():
    gap = Gap(1, MON, 9, 0, 1, "english")
    out = diagnose_gaps([gap], [], [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "missing_skill"


def test_already_covering_reason():
    gap = Gap(1, MON, 10, 1, 0, "english")
    assignments = [AssignmentData(1, 1, MON, 9, 17)]
    out = diagnose_gaps([gap], assignments, [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "already_covering"


def test_assigned_other_team_reason():
    gap = Gap(1, MON, 10, 1, 0, "english")
    assignments = [AssignmentData(1, 2, MON, 9, 17)]
    out = diagnose_gaps([gap], assignments, [op(1, "Anna", teams=(1, 2))], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "assigned_other_team"


def test_already_assigned_today_reason():
    gap = Gap(1, MON, 10, 1, 0, "english")
    assignments = [AssignmentData(1, 1, MON, 14, 18)]
    out = diagnose_gaps([gap], assignments, [op(1, "Anna")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "already_assigned_today"


def test_available_tradeoff_reason():
    gap = Gap(1, MON, 9, 1, 0, "english")
    out = diagnose_gaps([gap], [], [op(2, "Luca")], [], DEFAULT_RULES)
    assert out[0]["reasons"][0]["reason"] == "available_tradeoff"


def test_already_covering_excludes_break_hour():
    from app.solver.diagnostics import _reason
    a = AssignmentData(1, 1, date(2026, 8, 3), 9, 18, break_hour=13)
    by = {(1, date(2026, 8, 3)): [a]}
    gap = Gap(1, date(2026, 8, 3), 13, 1, 0, "english")
    # l'operatore è in turno ma in pausa alle 13: non "already_covering"
    assert _reason(op(1, "Anna"), gap, by, []) != "already_covering"


def test_soft_alerts_weekend():
    from app.solver.diagnostics import soft_alerts
    assignments = [AssignmentData(1, 1, date(2026, 8, 8), 9, 17),
                   AssignmentData(1, 1, date(2026, 8, 9), 9, 17)]
    ops = [op(1, "Anna"), op(2, "Luca")]
    report = {"weekend_spread": 2, "evening_spread": 0, "week_homogeneity_excess": 0}
    out = soft_alerts(assignments, ops, report, DEFAULT_RULES)
    assert out[0]["type"] == "SOFT_VIOLATION" and out[0]["kind"] == "weekend_fairness"
    assert out[0]["counts"][0] == {"operator_id": 1, "name": "Anna", "count": 2}


def test_soft_alert_week_homogeneity():
    from app.solver.diagnostics import soft_alerts
    assignments = [AssignmentData(1, 1, date(2026, 8, 3), 9, 17),
                   AssignmentData(1, 1, date(2026, 8, 5), 14, 22)]
    report = {"weekend_spread": 0, "evening_spread": 0, "week_homogeneity_excess": 1}
    out = soft_alerts(assignments, [op(1, "Anna")], report, DEFAULT_RULES)
    kinds = [a["kind"] for a in out]
    assert "week_homogeneity" in kinds


def test_soft_report_from_assignments_matches_solver_and_manual_edits():
    # dopo una modifica manuale gli avvisi soft si ricalcolano dai turni: sui turni
    # del solver devono dare lo stesso soft_report del solver.
    from app.solver.catalog import ShiftSlot
    from app.solver.diagnostics import soft_report_from_assignments
    from app.solver.engine import CoverageData, solve_plan
    sat, sun = date(2026, 8, 8), date(2026, 8, 9)
    ops = [op(1, "Anna"), op(2, "Luca")]
    catalog = [ShiftSlot(1, sat, 9, 17), ShiftSlot(1, sun, 9, 17)]
    coverage = [CoverageData(1, sat, 9, 1), CoverageData(1, sun, 9, 1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert soft_report_from_assignments(r.assignments, ops, DEFAULT_RULES) == r.soft_report

    manual = [AssignmentData(1, 1, sat, 9, 17), AssignmentData(1, 1, sun, 14, 22)]
    assert soft_report_from_assignments(manual, ops, DEFAULT_RULES) == {
        "weekend_spread": 2, "evening_spread": 1, "week_homogeneity_excess": 1}
