from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Team(Base):
    __tablename__ = "teams"
    # AUTOINCREMENT (anche su operators e plans): senza, SQLite riassegna l'id più alto
    # cancellato e un riferimento rimasto al vecchio record (un'azione in attesa
    # dell'assistente, una pagina aperta) finirebbe sul nuovo. I dati collegati si
    # tolgono comunque alla cancellazione: vedi delete_team e delete_operator.
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, unique=True)
    service_hours: Mapped[dict] = mapped_column(JSON, default=dict)


class Operator(Base):
    __tablename__ = "operators"
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    daily_hours: Mapped[int] = mapped_column(default=8)
    max_days_per_week: Mapped[int] = mapped_column(default=5)
    overtime_allowed: Mapped[bool] = mapped_column(default=False)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    team_ids: Mapped[list] = mapped_column(JSON, default=list)


class Absence(Base):
    __tablename__ = "absences"
    id: Mapped[int] = mapped_column(primary_key=True)
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id"))
    type: Mapped[str]  # vacation | permit | sick
    start_date: Mapped[date]
    end_date: Mapped[date]
    start_hour: Mapped[int | None] = mapped_column(nullable=True)
    end_hour: Mapped[int | None] = mapped_column(nullable=True)


class CoverageRequirement(Base):
    __tablename__ = "coverage_requirements"
    __table_args__ = (UniqueConstraint("team_id", "date", "hour"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    date: Mapped[date]
    hour: Mapped[int]
    required: Mapped[int]
    required_skill: Mapped[int] = mapped_column(default=0)
    skill: Mapped[str] = mapped_column(default="english")


class Plan(Base):
    __tablename__ = "plans"
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    team_ids: Mapped[list] = mapped_column(JSON, default=list)
    start_date: Mapped[date]
    end_date: Mapped[date]
    status: Mapped[str] = mapped_column(default="draft")  # draft | solved
    rules: Mapped[dict] = mapped_column(JSON, default=dict)
    alerts: Mapped[list] = mapped_column(JSON, default=list)
    soft_report: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Assignment(Base):
    __tablename__ = "assignments"
    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"))
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id"))
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    date: Mapped[date]
    start_hour: Mapped[int]
    end_hour: Mapped[int]
    break_hour: Mapped[int | None] = mapped_column(nullable=True)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)


class PendingAction(Base):
    __tablename__ = "pending_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    tool_name: Mapped[str]
    payload: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(default="pending")  # pending | confirmed | rejected | failed
    batch_id: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    outcome: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
