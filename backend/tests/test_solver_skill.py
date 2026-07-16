from datetime import date

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot
from app.solver.engine import CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)


def op(id, skills=()):
    return OperatorData(id, f"Op{id}", 40, 5, False, 0, tuple(skills), (1,))


def test_skill_requirement_satisfied():
    ops = [op(1, ["english"]), op(2)]
    catalog = [ShiftSlot(1, MON, 9, 17)]
    coverage = [CoverageData(1, MON, 9, required=2, required_skill=1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert r.gaps == []


def test_skill_gap_when_no_bilingual():
    ops = [op(1)]  # nessuna skill
    catalog = [ShiftSlot(1, MON, 9, 17)]
    coverage = [CoverageData(1, MON, 9, required=1, required_skill=1)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1          # copertura numerica ok
    assert len(r.gaps) == 1
    assert r.gaps[0].missing == 0
    assert r.gaps[0].missing_skill == 1
    assert r.gaps[0].skill == "english"
