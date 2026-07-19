from datetime import date
from types import SimpleNamespace

from app.solver.catalog import BREAK_OFFSETS, ShiftSlot, generate_catalog, worked_hours

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def _team(service_hours):
    return SimpleNamespace(id=1, service_hours=service_hours)


def test_eight_hour_shift_generates_break_variants():
    # lun 2026-08-03, team aperto 8-20 (finestra 12h). Un turno 8h ha span 9.
    team = _team({"mon": [8, 20]})
    cat = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [8])
    # per ogni start ammissibile (8..11, perché start+9<=20) 3 varianti pausa
    starts = sorted({s.start_hour for s in cat})
    assert starts == [8, 9, 10, 11]
    for s in cat:
        assert s.end_hour - s.start_hour == 9          # span 9
        assert s.break_hour in {s.start_hour + o for o in BREAK_OFFSETS}
        assert worked_hours(s) == 8
    # 3 varianti per ogni start
    by_start = {}
    for s in cat:
        by_start.setdefault(s.start_hour, set()).add(s.break_hour)
    assert by_start[8] == {11, 12, 13}                 # 8+3, 8+4, 8+5


def test_four_and_six_hour_shifts_have_no_break():
    team = _team({"mon": [8, 20]})
    cat = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4, 6])
    for s in cat:
        assert s.break_hour is None
        assert worked_hours(s) == s.end_hour - s.start_hour
    assert {s.end_hour - s.start_hour for s in cat} == {4, 6}


def test_generates_shifts_within_service_hours():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21]})
    # 2026-08-03 è lunedì
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4, 8])
    four_h = [s for s in catalog if s.end_hour - s.start_hour == 4]
    # un turno 8h ora ha span 9 (include 1h di pausa)
    eight_h = [s for s in catalog if s.end_hour - s.start_hour == 9]
    assert [s.start_hour for s in four_h] == list(range(7, 18))   # 7..17, fine ≤ 21
    assert sorted({s.start_hour for s in eight_h}) == list(range(7, 13))  # 7..12, span 9 ≤ 21
    for s in eight_h:
        assert worked_hours(s) == 8
        assert s.break_hour is not None
    assert all(s.team_id == 1 and s.date == date(2026, 8, 3) for s in catalog)


def test_closed_day_produces_no_shifts():
    team = SimpleNamespace(id=1, service_hours={"mon": [7, 21], "tue": None})
    catalog = generate_catalog([team], date(2026, 8, 4), date(2026, 8, 5), [4])
    assert catalog == []  # mar chiuso esplicito, mer chiave assente


def test_duration_longer_than_window_skipped():
    team = SimpleNamespace(id=1, service_hours={"mon": [9, 12]})
    catalog = generate_catalog([team], date(2026, 8, 3), date(2026, 8, 3), [4])
    assert catalog == []
