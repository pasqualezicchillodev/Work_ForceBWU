from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class PlanRules(BaseModel):
    """Regole di un piano, come le legge il solver. Nel DB restano un dict JSON
    (model_dump); un nome sbagliato o un valore vuoto è un 422, non un 500 a /run."""

    model_config = ConfigDict(extra="forbid")

    max_days_per_week: int = Field(default=5, ge=1, le=7)  # i limiti veri sono sugli operatori
    min_rest_days_per_week: int = Field(default=2, ge=0, le=6)
    min_rest_hours_between_shifts: int = Field(default=11, ge=0, le=24)
    shift_durations: list[Annotated[int, Field(ge=1, le=24)]] = Field(default=[4, 6, 8], min_length=1)
    weight_shortfall: int = Field(default=1000, ge=0, le=1_000_000)
    weight_fairness: int = Field(default=5, ge=0, le=1_000_000)
    weight_week_homogeneity: int = Field(default=3, ge=0, le=1_000_000)
    evening_start_hour: int = Field(default=20, ge=0, le=24)
    solver_timeout_seconds: int = Field(default=30, ge=1, le=300)


DEFAULT_RULES = PlanRules().model_dump()
