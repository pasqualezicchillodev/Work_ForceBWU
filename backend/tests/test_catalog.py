from datetime import date
from types import SimpleNamespace

from app.solver.catalog import ShiftSlot, generate_catalog

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def test_generates_shifts_within_service_hours():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21]})
    # 2026-08-03 è lunedì
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4, 8])
    four_h = [s for s in catalog if s.end_hour - s.start_hour == 4]
    eight_h = [s for s in catalog if s.end_hour - s.start_hour == 8]
    assert [s.start_hour for s in four_h] == list(range(7, 18))   # 7..17, fine ≤ 21
    assert [s.start_hour for s in eight_h] == list(range(7, 14))  # 7..13
    assert all(s.team_id == 1 and s.date == date(2026, 8, 3) for s in catalog)


def test_closed_day_produces_no_shifts():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21], "tue": None})
    catalog = generate_catalog([team], date(2026, 8, 4), date(2026, 8, 5), [4])
    assert catalog == []  # mar chiuso esplicito, mer chiave assente


def test_duration_longer_than_window_skipped():
    team = SimpleNamespace(id=1, service_hours={"mon": [9, 12]})
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4])
    assert catalog == []
