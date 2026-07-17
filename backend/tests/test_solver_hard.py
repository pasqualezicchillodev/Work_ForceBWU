from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import AbsenceData, CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)  # lunedì


def op(id=1, name="Anna", weekly_hours=40, max_days=5, skills=(), teams=(1,),
       overtime=False, extra=0):
    return OperatorData(id, name, weekly_hours, max_days, overtime, extra,
                        tuple(skills), tuple(teams))


def slot(d, start=9, end=17, team=1):
    return ShiftSlot(team, d, start, end)


def cov(d, hour=9, required=1, team=1, req_skill=0):
    return CoverageData(team, d, hour, required, req_skill)


def test_assigns_operator_to_cover():
    r = solve_plan([op()], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert r.assignments[0].operator_id == 1 and r.assignments[0].start_hour == 9
    assert r.gaps == []


def test_absence_blocks_assignment():
    absences = [AbsenceData(1, MON, MON)]
    r = solve_plan([op()], absences, [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1 and r.gaps[0].missing == 1


def test_max_days_per_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # max 5 giorni
    assert len(r.gaps) == 2


def test_min_rest_days_binds_on_full_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=80, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # 7 - min_rest_days(2)
    assert len(r.gaps) == 2


def test_weekly_hours_cap():
    days = [MON, MON + timedelta(days=1)]
    catalog = [slot(d) for d in days]           # 8h ciascuno
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert len(r.gaps) == 1


def test_overtime_extends_cap():
    days = [MON, MON + timedelta(days=1)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op(weekly_hours=8, overtime=True, extra=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.gaps == []


def test_min_rest_between_shifts():
    tue = MON + timedelta(days=1)
    catalog = [slot(MON, 15, 23), slot(tue, 7, 11)]  # riposo 8h < 11
    coverage = [cov(MON, hour=15), cov(tue, hour=7)]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert len(r.gaps) == 1


def test_team_eligibility():
    r = solve_plan([op(teams=(2,))], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1


def test_no_spurious_assignments():
    # due operatori disponibili, serve 1 solo turno: il solver non deve assegnare turni inutili
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert len(r.assignments) == 1


def test_no_spurious_weekend_assignments():
    # copertura sabato per 1: il solver non deve aggiungere il secondo operatore per pareggiare lo spread weekend
    sat = date(2026, 8, 8)
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(sat)], [slot(sat)], DEFAULT_RULES)
    assert len(r.assignments) == 1


def test_no_spurious_evening_assignments():
    # copertura serale per 1: il solver non deve aggiungere il secondo operatore per pareggiare lo spread serale
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(MON, hour=20)], [slot(MON, start=14, end=22)], DEFAULT_RULES)
    assert len(r.assignments) == 1
