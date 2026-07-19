from dataclasses import dataclass
from datetime import date as Date, timedelta

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

# durate lavorate (in ore) che includono 1 ora di pausa pranzo, e le posizioni
# ammesse della pausa (ore di lavoro prima della pausa). La pausa dura 1 ora.
BREAK_DURATIONS = {8}
BREAK_OFFSETS = (3, 4, 5)


@dataclass(frozen=True)
class ShiftSlot:
    team_id: int
    date: Date
    start_hour: int
    end_hour: int
    break_hour: int | None = None


def worked_hours(slot: ShiftSlot) -> int:
    return (slot.end_hour - slot.start_hour) - (1 if slot.break_hour is not None else 0)


def generate_catalog(teams, start_date: Date, end_date: Date, durations: list[int]) -> list[ShiftSlot]:
    catalog = []
    day = start_date
    while day <= end_date:
        key = WEEKDAYS[day.weekday()]
        for team in teams:
            window = (team.service_hours or {}).get(key)
            if not window:
                continue
            open_h, close_h = window
            for duration in durations:
                if duration in BREAK_DURATIONS:
                    span = duration + 1
                    for start in range(open_h, close_h - span + 1):
                        for off in BREAK_OFFSETS:
                            catalog.append(ShiftSlot(team.id, day, start, start + span, start + off))
                else:
                    for start in range(open_h, close_h - duration + 1):
                        catalog.append(ShiftSlot(team.id, day, start, start + duration))
        day += timedelta(days=1)
    return catalog
