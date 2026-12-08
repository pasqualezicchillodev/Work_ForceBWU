from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)
SAT = date(2026, 8, 8)
SUN = date(2026, 8, 9)


def op(id, max_days=5):
    return OperatorData(id, f"Op{id}", 8, max_days, False, (), (1,))


def test_weekend_fairness_spreads_load():
    ops = [op(1), op(2)]
    catalog = [ShiftSlot(1, SAT, 9, 17), ShiftSlot(1, SUN, 9, 17)]
    coverage = [CoverageData(1, SAT, 9, 1), CoverageData(1, SUN, 9, 1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    workers = sorted(a.operator_id for a in r.assignments)
    assert workers == [1, 2]           # un giorno di weekend a testa
    assert r.soft_report["weekend_spread"] == 0


def test_weekly_homogeneity_same_start():
    tue = MON + timedelta(days=1)
    catalog = [
        ShiftSlot(1, MON, 8, 16), ShiftSlot(1, MON, 14, 22),
        ShiftSlot(1, tue, 8, 16), ShiftSlot(1, tue, 14, 22),
    ]
    # lun coperto solo a ora 8; mar coperto a ora 14 (entrambi i turni lo coprono)
    coverage = [CoverageData(1, MON, 8, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    by_date = {a.date: a for a in r.assignments}
    assert by_date[MON].start_hour == 8
    assert by_date[tue].start_hour == 8   # stesso inizio, non 14
    assert r.soft_report["week_homogeneity_excess"] == 0


def test_weekly_homogeneity_mixed_when_forced():
    tue = MON + timedelta(days=1)
    catalog = [ShiftSlot(1, MON, 9, 17), ShiftSlot(1, tue, 14, 22)]
    # ogni giorno ha un solo turno possibile a inizio diverso: mix inevitabile
    coverage = [CoverageData(1, MON, 9, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.soft_report["week_homogeneity_excess"] == 1


def test_weekly_homogeneity_counts_non_adjacent():
    wed = MON + timedelta(days=2)
    catalog = [ShiftSlot(1, MON, 9, 17), ShiftSlot(1, wed, 14, 22)]
    coverage = [CoverageData(1, MON, 9, 1), CoverageData(1, wed, 14, 1)]
    r = solve_plan([op(1, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    assert r.soft_report["week_homogeneity_excess"] == 1
