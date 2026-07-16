from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class TeamIn(BaseModel):
    name: str
    service_hours: dict[str, list[int] | None] = {}


class TeamOut(TeamIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class OperatorIn(BaseModel):
    name: str
    weekly_hours: int
    max_days_per_week: int = 5
    overtime_allowed: bool = False
    max_overtime_hours: int = 0
    skills: list[str] = []
    team_ids: list[int] = []


class OperatorOut(OperatorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class AbsenceIn(BaseModel):
    operator_id: int
    type: str
    start_date: date
    end_date: date
    start_hour: int | None = None
    end_hour: int | None = None


class AbsenceOut(AbsenceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CoverageIn(BaseModel):
    team_id: int
    date: date
    hour: int
    required: int
    required_skill: int = 0
    skill: str = "english"


class CoverageOut(CoverageIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PlanIn(BaseModel):
    name: str
    team_ids: list[int]
    start_date: date
    end_date: date
    rules: dict = {}


class PlanOut(PlanIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    status: str
    alerts: list
    soft_report: dict
    created_at: datetime


class AssignmentIn(BaseModel):
    operator_id: int
    team_id: int
    date: date
    start_hour: int
    end_hour: int


class AssignmentOut(AssignmentIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    plan_id: int
