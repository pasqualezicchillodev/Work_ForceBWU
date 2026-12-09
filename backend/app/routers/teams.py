from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Assignment, CoverageRequirement, Operator, Plan, Team
from app.schemas import TeamIn, TeamOut

router = APIRouter(prefix="/api/teams", tags=["teams"])


def get_or_404(db: Session, team_id: int) -> Team:
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team non trovato")
    return team


@router.get("", response_model=list[TeamOut])
def list_teams(db: Session = Depends(get_db)):
    return db.query(Team).all()


@router.post("", response_model=TeamOut)
def create_team(data: TeamIn, db: Session = Depends(get_db)):
    team = Team(**data.model_dump())
    db.add(team)
    db.commit()
    db.refresh(team)
    return team


@router.put("/{team_id}", response_model=TeamOut)
def update_team(team_id: int, data: TeamIn, db: Session = Depends(get_db)):
    team = get_or_404(db, team_id)
    for k, v in data.model_dump().items():
        setattr(team, k, v)
    db.commit()
    db.refresh(team)
    return team


@router.delete("/{team_id}", status_code=204)
def delete_team(team_id: int, db: Session = Depends(get_db)):
    team = get_or_404(db, team_id)
    # SQLite qui non applica le foreign key e team_ids è una lista JSON: copertura,
    # turni e riferimenti al team vanno tolti a mano, sennò restano orfani.
    db.query(CoverageRequirement).filter_by(team_id=team.id).delete()
    db.query(Assignment).filter_by(team_id=team.id).delete()
    for row in [*db.query(Operator).all(), *db.query(Plan).all()]:
        if team.id in row.team_ids:
            # nuova lista: SQLAlchemy non rileva le modifiche in place sulle colonne JSON
            row.team_ids = [t for t in row.team_ids if t != team.id]
    db.delete(team)
    db.commit()
