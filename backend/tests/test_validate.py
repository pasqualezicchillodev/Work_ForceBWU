from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, OperatorData
from app.solver.validate import validate_assignments

MON = date(2026, 8, 3)


def op(id=1, teams=(1,), skills=(), daily_hours=8, max_days=5, overtime=False):
    return OperatorData(id, f"Op{id}", daily_hours, max_days, overtime, tuple(skills), tuple(teams))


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


def test_duration_mismatch():
    # op da 8h, assegnazione da 4h -> violazione error
    a = AssignmentData(1, 1, MON, 9, 13)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    v = [x for x in out["violations"] if x["code"] == "duration_mismatch"]
    assert v and v[0]["severity"] == "error"


def test_overtime_day_is_warning_when_allowed():
    # 6 giorni, max 5, overtime consentito -> avviso, non errore
    days = [MON + timedelta(days=i) for i in range(6)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op(1, daily_hours=8, max_days=5, overtime=True)],
                               [], [], DEFAULT_RULES)
    codes = {x["code"]: x for x in out["violations"]}
    assert "overtime_day" in codes
    assert codes["overtime_day"]["severity"] == "warning"
    assert "week_days_limit" not in codes


def test_days_limit_is_error_when_overtime_not_allowed():
    days = [MON + timedelta(days=i) for i in range(6)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op(1, daily_hours=8, max_days=5, overtime=False)],
                               [], [], DEFAULT_RULES)
    codes = {x["code"]: x for x in out["violations"]}
    assert codes["week_days_limit"]["severity"] == "error"


def test_unknown_operator():
    # assegnazione che referenzia un operatore non nel piano: violazione, nessuna eccezione
    coverage = [CoverageData(1, MON, 9, required=1)]
    assignments = [AssignmentData(999, 1, MON, 9, 17)]
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert any(v["code"] == "unknown_operator" and v["operator_id"] == 999
               for v in out["violations"])
    # l'assegnazione invalida non copre il buco
    assert out["gaps"][0]["missing"] == 1


def test_duration_mismatch_counts_worked_hours_with_break():
    # 8h operatore, assegnazione span 9 con pausa valida -> nessun mismatch
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=13)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    assert not [v for v in out["violations"] if v["code"] == "duration_mismatch"]


def test_break_invalid_when_eight_hour_shift_missing_break():
    # span 9 ma senza pausa -> break_invalid (lavora 9h ≠ 8)
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=None)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    codes = {v["code"] for v in out["violations"]}
    assert "break_invalid" in codes


def test_break_invalid_when_offset_out_of_range():
    # pausa dopo 2 ore (offset 2 non in {3,4,5})
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=11)
    out = validate_assignments([a], [op(1, daily_hours=8)], [], [], DEFAULT_RULES)
    codes = {v["code"] for v in out["violations"]}
    assert "break_invalid" in codes


def test_break_hour_excluded_from_gap_coverage():
    # 8h operatore copre 9-18 con pausa 13; copertura richiesta a 13 resta scoperta
    a = AssignmentData(1, 1, MON, 9, 18, break_hour=13)
    coverage = [CoverageData(1, MON, 13, 1)]
    out = validate_assignments([a], [op(1, daily_hours=8)], [], coverage, DEFAULT_RULES)
    assert out["gaps"] and out["gaps"][0]["hour"] == 13


def test_clean_plan_no_findings():
    coverage = [CoverageData(1, MON, 9, required=1)]
    assignments = [AssignmentData(1, 1, MON, 9, 18, break_hour=13)]
    out = validate_assignments(assignments, [op()], [], coverage, DEFAULT_RULES)
    assert out == {"violations": [], "gaps": []}


def _week_catalog():
    from app.solver.catalog import ShiftSlot
    return [ShiftSlot(1, MON + timedelta(days=i), 9, 17) for i in range(7)]


def test_contract_days_violation_when_shift_removed():
    days = [MON + timedelta(days=i) for i in range(4)]  # 4 su 5 dovuti
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op()], [], [], DEFAULT_RULES, catalog=_week_catalog())
    v = [x for x in out["violations"] if x["code"] == "contract_days"]
    assert len(v) == 1
    assert v[0]["severity"] == "error" and v[0]["date"] == MON.isoformat()
    assert v[0]["detail"] == "4 giorni < 5 da contratto"


def test_contract_days_ok_when_complete_or_without_catalog():
    days = [MON + timedelta(days=i) for i in range(5)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op()], [], [], DEFAULT_RULES, catalog=_week_catalog())
    assert not any(x["code"] == "contract_days" for x in out["violations"])
    out = validate_assignments([], [op()], [], [], DEFAULT_RULES)
    assert not any(x["code"] == "contract_days" for x in out["violations"])


def test_contract_days_reduced_by_absence():
    # 3 giorni di assenza: dovuti 5 - 3 = 2 (i giorni disponibili sarebbero 4);
    # 2 giorni assegnati bastano. Senza la sottrazione ne servirebbero 4.
    absences = [AbsenceData(1, MON, MON + timedelta(days=2))]
    days = [MON + timedelta(days=i) for i in range(3, 5)]
    assigns = [AssignmentData(1, 1, d, 9, 17) for d in days]
    out = validate_assignments(assigns, [op()], absences, [], DEFAULT_RULES,
                               catalog=_week_catalog())
    assert not any(x["code"] == "contract_days" for x in out["violations"])


def test_rest_days_violation_in_full_week():
    # H4 del solver: in una settimana piena del catalogo al massimo 7 - 2 giorni di lavoro.
    # Con max_days_per_week 7 né week_days_limit né contract_days lo vedevano.
    six = [AssignmentData(1, 1, MON + timedelta(days=i), 9, 18, break_hour=13) for i in range(6)]
    out = validate_assignments(six, [op(max_days=7)], [], [], DEFAULT_RULES, catalog=_week_catalog())
    v = [x for x in out["violations"] if x["code"] == "rest_days"]
    assert len(v) == 1, out
    assert v[0]["severity"] == "error" and v[0]["date"] == MON.isoformat()
    assert v[0]["detail"] == "6 giorni lavorati: servono almeno 2 giorni di riposo"

    # straordinario ammesso: avviso, come week_days_limit
    out = validate_assignments(six, [op(max_days=7, overtime=True)], [], [], DEFAULT_RULES,
                               catalog=_week_catalog())
    assert [x["severity"] for x in out["violations"] if x["code"] == "rest_days"] == ["warning"]

    # 5 giorni, o settimana non piena nel catalogo (il solver non applica H4): nessuna violazione
    out = validate_assignments(six[:5], [op(max_days=7)], [], [], DEFAULT_RULES, catalog=_week_catalog())
    assert not any(x["code"] == "rest_days" for x in out["violations"])
    out = validate_assignments(six, [op(max_days=7)], [], [], DEFAULT_RULES, catalog=_week_catalog()[:6])
    assert not any(x["code"] == "rest_days" for x in out["violations"])
