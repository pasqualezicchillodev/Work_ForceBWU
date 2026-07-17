from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, OperatorData
from app.solver.validate import validate_assignments

MON = date(2026, 8, 3)


def op(id=1, teams=(1,), skills=(), weekly_hours=40):
    return OperatorData(id, f"Op{id}", weekly_hours, 5, False, 0, tuple(skills), tuple(teams))


def test_double_booking():
    assignments = [AssignmentData(1, 1, MON, 9, 13), AssignmentData(1, 1, MON, 14, 18)]
    out = validate_assignments(assignments, [op()], [], [], DEFAULT_RULES)
    assert any(v["code"] == "double_booking" for v in out["violations"])


def test_absence_conflict():
    assignments = [AssignmentData(1, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [AbsenceData(1, MON, MON)], [], DEFAULT_RULES)
    assert any(v["code"] == "absence_conflict" for v in out["violations"])


def test_rest_violation():
    tue = MON + timedelta(days=1)
    assignments = [AssignmentData(1, 1, MON, 15, 23), AssignmentData(1, 1, tue, 7, 11)]
    out = validate_assignments(assignments, [op()], [], [], DEFAULT_RULES)
    assert any(v["code"] == "rest_violation" for v in out["violations"])


def test_gap_detection_with_skill():
    coverage = [CoverageData(1, MON, 9, required=1, required_skill=1)]
    assignments = [AssignmentData(1, 1, MON, 9, 17)]  # op senza english
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert out["gaps"][0]["missing"] == 0
    assert out["gaps"][0]["missing_skill"] == 1


def test_not_eligible():
    assignments = [AssignmentData(1, 2, MON, 9, 17)]
    out = validate_assignments(assignments, [op(teams=(1,))], [], [], DEFAULT_RULES)
    assert any(v["code"] == "not_eligible" for v in out["violations"])


def test_week_days_limit():
    assignments = [AssignmentData(1, 1, MON + timedelta(days=i), 9, 13) for i in range(6)]
    out = validate_assignments(assignments, [op()], [], [], DEFAULT_RULES)
    assert any(v["code"] == "week_days_limit" for v in out["violations"])


def test_week_hours_limit():
    tue = MON + timedelta(days=1)
    assignments = [AssignmentData(1, 1, MON, 9, 17), AssignmentData(1, 1, tue, 9, 17)]
    out = validate_assignments(assignments, [op(weekly_hours=8)], [], [], DEFAULT_RULES)
    assert any(v["code"] == "week_hours_limit" for v in out["violations"])


def test_unknown_operator():
    # assegnazione che referenzia un operatore non nel piano: violazione, nessuna eccezione
    coverage = [CoverageData(1, MON, 9, required=1)]
    assignments = [AssignmentData(999, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert any(v["code"] == "unknown_operator" and v["operator_id"] == 999
               for v in out["violations"])
    # l'assegnazione invalida non copre il buco
    assert out["gaps"][0]["missing"] == 1


def test_clean_plan_no_findings():
    coverage = [CoverageData(1, MON, 9, required=1)]
    assignments = [AssignmentData(1, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert out == {"violations": [], "gaps": []}
