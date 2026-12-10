from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.i18n import t
from app.models import Assignment, CoverageRequirement, Operator, Plan, Team
from app.routers.plans import refresh_solved_plans_alerts
from app.schemas import TeamIn, TeamOut

router = APIRouter(prefix="/api/teams", tags=["teams"])


def get_or_404(db: Session, team_id: int) -> Team:
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, t("team_not_found"))
    return team


def check_teams_exist(db: Session, team_ids) -> None:
    """I team_ids di operatori e piani: un id inesistente è proprio il riferimento
    orfano che delete_team toglie, non deve rientrare da una creazione o modifica."""
    # fuori dagli interi di SQLite la query alza OverflowError: quegli id non possono
    # esistere, restano fra i mancanti senza andare nella query
    valid = [tid for tid in team_ids if 0 < tid < 2**63]
    found = {tid for (tid,) in db.query(Team.id).filter(Team.id.in_(valid))}
    missing = set(team_ids) - found
    if missing:
        raise HTTPException(404, t("teams_not_found", ids=sorted(missing)))


def commit_unique_name(db: Session):
    # il nome del team è UNIQUE: un doppione va segnalato, non diventare un 500
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, t("team_exists"))


@router.get("", response_model=list[TeamOut])
def list_teams(db: Session = Depends(get_db)):
    return db.query(Team).all()


@router.post("", response_model=TeamOut)
def create_team(data: TeamIn, db: Session = Depends(get_db)):
    team = Team(**data.model_dump())
    db.add(team)
    commit_unique_name(db)
    db.refresh(team)
    return team


@router.put("/{team_id}", response_model=TeamOut)
def update_team(team_id: int, data: TeamIn, db: Session = Depends(get_db)):
    team = get_or_404(db, team_id)
    for k, v in data.model_dump().items():
        setattr(team, k, v)
    commit_unique_name(db)
    db.refresh(team)
    return team


@router.delete("/{team_id}", status_code=204)
def delete_team(team_id: int, db: Session = Depends(get_db)):
    team = get_or_404(db, team_id)
    with_shifts = {pid for (pid,) in db.query(Assignment.plan_id).filter_by(team_id=team.id)}
    touched = [p for p in db.query(Plan).all() if p.id in with_shifts or team.id in p.team_ids]
    # SQLite qui non applica le foreign key e team_ids è una lista JSON: copertura,
    # turni e riferimenti al team vanno tolti a mano, sennò restano orfani.
    db.query(CoverageRequirement).filter_by(team_id=team.id).delete()
    db.query(Assignment).filter_by(team_id=team.id).delete()
    for row in [*db.query(Operator).all(), *db.query(Plan).all()]:
        if team.id in row.team_ids:
            # nuova lista: SQLAlchemy non rileva le modifiche in place sulle colonne JSON
            row.team_ids = [t for t in row.team_ids if t != team.id]
    db.delete(team)
    # gli alert salvati dei piani toccati non devono citare il team né i suoi buchi
    refresh_solved_plans_alerts(db, touched)
    db.commit()
