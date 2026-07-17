from datetime import date

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import Absence, CoverageRequirement, Operator, Plan, Team


def make_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine)()


def test_team_operator_roundtrip():
    db = make_session()
    team = Team(name="Support", service_hours={"mon": [7, 21], "sat": [9, 14]})
    db.add(team)
    db.commit()
    op = Operator(name="Anna", daily_hours=8, skills=["english"], team_ids=[team.id])
    db.add(op)
    db.commit()
    db.refresh(op)
    assert op.max_days_per_week == 5
    assert op.daily_hours == 8
    assert op.skills == ["english"]
    assert db.query(Team).one().service_hours["mon"] == [7, 21]


def test_absence_coverage_plan():
    db = make_session()
    db.add(Absence(operator_id=1, type="vacation", start_date=date(2026, 8, 3), end_date=date(2026, 8, 7)))
    db.add(CoverageRequirement(team_id=1, date=date(2026, 8, 3), hour=9, required=3, required_skill=1))
    db.add(Plan(name="Agosto", team_ids=[1], start_date=date(2026, 8, 1), end_date=date(2026, 8, 31), rules={}))
    db.commit()
    cov = db.query(CoverageRequirement).one()
    assert cov.skill == "english"
    assert db.query(Plan).one().status == "draft"
