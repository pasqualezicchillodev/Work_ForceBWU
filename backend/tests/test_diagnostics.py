from datetime import date

from app.rules import DEFAULT_RULES
from app.solver.diagnostics import diagnose_gaps
from app.solver.engine import AbsenceData, AssignmentData, Gap, OperatorData

MON = date(2026, 8, 3)


def op(id, name, teams=(1,), skills=()):
    return OperatorData(id, name, 40, 5, False, 0, tuple(skills), tuple(teams))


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


def test_soft_alerts_weekend():
    from app.solver.diagnostics import soft_alerts
    assignments = [AssignmentData(1, 1, date(2026, 8, 8), 9, 17),
                   AssignmentData(1, 1, date(2026, 8, 9), 9, 17)]
    ops = [op(1, "Anna"), op(2, "Luca")]
    report = {"weekend_spread": 2, "evening_spread": 0, "start_changes": 0}
    out = soft_alerts(assignments, ops, report, DEFAULT_RULES)
    assert out[0]["type"] == "SOFT_VIOLATION" and out[0]["kind"] == "weekend_fairness"
    assert out[0]["counts"][0] == {"operator_id": 1, "name": "Anna", "count": 2}
