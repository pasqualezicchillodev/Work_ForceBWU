from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from app.rules import PlanRules
from app.solver.catalog import WEEKDAYS


class TeamBase(BaseModel):
    name: str
    service_hours: dict[str, list[int] | None] = {}


class TeamIn(TeamBase):
    @field_validator("service_hours")
    @classmethod
    def _check_service_hours(cls, hours):
        # il catalogo dei turni legge [apertura, chiusura] per giorno: altro fa 500 o
        # turni oltre le 24. null = giorno chiuso.
        for day, window in hours.items():
            if day not in WEEKDAYS:
                raise ValueError(f"Giorno non valido: {day} (usa {', '.join(WEEKDAYS)})")
            if window is not None and not (len(window) == 2 and 0 <= window[0] < window[1] <= 24):
                raise ValueError(f"Orario di {day} non valido: servono apertura e chiusura, "
                                 "con 0 <= apertura < chiusura <= 24")
        return hours


# TeamOut non eredita i controlli di TeamIn: un team salvato prima dei controlli
# deve restare leggibile e correggibile.
class TeamOut(TeamBase):
    model_config = ConfigDict(from_attributes=True)
    id: int


def normalize_skill(skill: str) -> str:
    """Unico punto di normalizzazione delle skill: «English » e «english» sono la stessa."""
    return skill.strip().lower()


class OperatorIn(BaseModel):
    name: str
    daily_hours: Literal[4, 6, 8] = 8
    max_days_per_week: int = Field(default=5, ge=1, le=7)
    overtime_allowed: bool = False
    skills: list[str] = []
    team_ids: list[int] = []

    @field_validator("skills")
    @classmethod
    def _normalize_skills(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(s for s in map(normalize_skill, v) if s))


class TeamAssignIn(BaseModel):
    operator_ids: list[int] = Field(min_length=1)
    team_id: int
    remove: bool = False


class OperatorOut(OperatorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int

    @computed_field
    @property
    def weekly_hours(self) -> int:
        return self.daily_hours * self.max_days_per_week


ABSENCE_TYPES = ("vacation", "permit", "sick")


class AbsenceBase(BaseModel):
    operator_id: int
    type: str
    start_date: date
    end_date: date
    start_hour: int | None = None
    end_hour: int | None = None


class AbsencePeriod(AbsenceBase):
    """Solo i campi che il solver legge (date e ore): con questo si ricontrollano le
    assenze salvate prima dei controlli, il cui tipo può essere libero ("holiday")."""

    @model_validator(mode="after")
    def _check_period(self):
        if self.end_date < self.start_date:
            raise ValueError("end_date deve essere >= start_date")
        # giornata intera (nessuna ora) o fascia completa: il solver confronta entrambe
        if (self.start_hour is None) != (self.end_hour is None):
            raise ValueError("Per un'assenza a ore servono sia start_hour sia end_hour")
        if self.start_hour is not None and not (0 <= self.start_hour < self.end_hour <= 24):
            raise ValueError("Orario dell'assenza non valido: serve 0 <= start_hour < end_hour <= 24")
        return self


class AbsenceIn(AbsencePeriod):
    @model_validator(mode="after")
    def _check_type(self):
        if self.type not in ABSENCE_TYPES:
            raise ValueError(f"Tipo di assenza non valido: usa {', '.join(ABSENCE_TYPES)}")
        return self


# AbsenceOut non eredita i controlli di AbsenceIn: un'assenza salvata prima dei
# controlli deve restare leggibile ed eliminabile.
class AbsenceOut(AbsenceBase):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CoverageIn(BaseModel):
    team_id: int
    date: date
    hour: int = Field(ge=0, le=23)
    required: int = Field(ge=0)
    required_skill: int = Field(default=0, ge=0)
    skill: str = "english"

    @field_validator("skill")
    @classmethod
    def _normalize_skill(cls, v: str) -> str:
        return normalize_skill(v) or "english"


class CoverageOut(CoverageIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PlanBase(BaseModel):
    name: str
    team_ids: list[int]
    start_date: date
    end_date: date
    rules: dict = {}


class PlanIn(PlanBase):
    rules: PlanRules = Field(default_factory=PlanRules)

    @model_validator(mode="after")
    def _check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("La data di fine non può precedere la data di inizio")
        return self


# PlanOut non eredita i controlli di PlanIn: un piano salvato prima dei controlli
# deve restare leggibile (ed eliminabile), non far fallire la lista con un 500.
class PlanOut(PlanBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    status: str
    alerts: list
    soft_report: dict
    created_at: datetime


class PlanExtendIn(BaseModel):
    weeks: int = Field(default=1, ge=1, le=8)


class AssignmentBase(BaseModel):
    operator_id: int
    team_id: int
    date: date
    start_hour: int
    end_hour: int
    break_hour: int | None = None


class AssignmentIn(AssignmentBase):
    start_hour: int = Field(ge=0, le=23)
    end_hour: int = Field(ge=1, le=24)
    break_hour: int | None = Field(default=None, ge=0, le=23)

    @model_validator(mode="after")
    def _check_hours(self):
        if self.end_hour <= self.start_hour:
            raise ValueError("end_hour deve essere > start_hour")
        if self.break_hour is not None and not (self.start_hour < self.break_hour < self.end_hour):
            raise ValueError("break_hour deve stare tra start_hour ed end_hour")
        return self


# AssignmentOut non eredita i controlli di AssignmentIn: un turno salvato prima dei
# controlli (es. oltre le 24 da un team "9-30") deve restare leggibile e correggibile.
class AssignmentOut(AssignmentBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    plan_id: int
