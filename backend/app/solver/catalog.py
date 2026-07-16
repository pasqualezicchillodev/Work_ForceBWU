from dataclasses import dataclass
from datetime import date as Date, timedelta

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


@dataclass(frozen=True)
class ShiftSlot:
    team_id: int
    date: Date
    start_hour: int
    end_hour: int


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
                for start in range(open_h, close_h - duration + 1):
                    catalog.append(ShiftSlot(team.id, day, start, start + duration))
        day += timedelta(days=1)
    return catalog
