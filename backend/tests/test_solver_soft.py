from datetime import date, timedelta

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)
SAT = date(2026, 8, 8)
SUN = date(2026, 8, 9)


def op(id):
    return OperatorData(id, f"Op{id}", 40, 5, False, 0, (), (1,))


def test_weekend_fairness_spreads_load():
    ops = [op(1), op(2)]
    catalog = [ShiftSlot(1, SAT, 9, 17), ShiftSlot(1, SUN, 9, 17)]
    coverage = [CoverageData(1, SAT, 9, 1), CoverageData(1, SUN, 9, 1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    workers = sorted(a.operator_id for a in r.assignments)
    assert workers == [1, 2]           # un giorno di weekend a testa
    assert r.soft_report["weekend_spread"] == 0


def test_stability_prefers_same_start():
    tue = MON + timedelta(days=1)
    catalog = [
        ShiftSlot(1, MON, 8, 16), ShiftSlot(1, MON, 14, 22),
        ShiftSlot(1, tue, 8, 16), ShiftSlot(1, tue, 14, 22),
    ]
    # lun forzato a 8-16 (copertura ora 8); mar coperto da entrambi (ora 14)
    coverage = [CoverageData(1, MON, 8, 1), CoverageData(1, tue, 14, 1)]
    r = solve_plan([op(1)], [], coverage, catalog, DEFAULT_RULES)
    by_date = {a.date: a for a in r.assignments}
    assert by_date[MON].start_hour == 8
    assert by_date[tue].start_hour == 8   # stesso start, non 14
    assert r.soft_report["start_changes"] == 0
