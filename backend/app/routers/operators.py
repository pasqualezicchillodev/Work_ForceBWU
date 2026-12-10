from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.csv_upload import read_csv_upload
from app.db import get_db
from app.i18n import t
from app.models import Absence, Assignment, Operator, Plan, Team
from app.routers.plans import refresh_solved_plans_alerts
from app.routers.teams import check_teams_exist
from app.schemas import OperatorIn, OperatorOut, TeamAssignIn, normalize_skill

router = APIRouter(prefix="/api/operators", tags=["operators"])


def get_or_404(db: Session, operator_id: int) -> Operator:
    op = db.get(Operator, operator_id)
    if not op:
        raise HTTPException(404, t("operator_not_found"))
    return op


@router.get("", response_model=list[OperatorOut])
def list_operators(db: Session = Depends(get_db)):
    return db.query(Operator).all()


@router.post("", response_model=OperatorOut)
def create_operator(data: OperatorIn, db: Session = Depends(get_db)):
    check_teams_exist(db, data.team_ids)
    op = Operator(**data.model_dump())
    db.add(op)
    db.commit()
    db.refresh(op)
    return op


@router.post("/assign-team", response_model=list[OperatorOut])
def assign_team(data: TeamAssignIn, db: Session = Depends(get_db)):
    """Aggiunge (o con remove=true toglie) un team a più operatori in un colpo solo, tutto o niente."""
    if not db.get(Team, data.team_id):
        raise HTTPException(404, t("team_not_found"))
    ops = db.query(Operator).filter(Operator.id.in_(data.operator_ids)).all()
    missing = set(data.operator_ids) - {op.id for op in ops}
    if missing:
        raise HTTPException(404, t("operators_not_found", ids=sorted(missing)))
    for op in ops:
        others = [t for t in op.team_ids if t != data.team_id]
        # nuova lista: SQLAlchemy non rileva le modifiche in place sulle colonne JSON
        op.team_ids = others if data.remove else others + [data.team_id]
    db.commit()
    return ops


@router.put("/{operator_id}", response_model=OperatorOut)
def update_operator(operator_id: int, data: OperatorIn, db: Session = Depends(get_db)):
    op = get_or_404(db, operator_id)
    check_teams_exist(db, data.team_ids)
    for k, v in data.model_dump().items():
        setattr(op, k, v)
    db.commit()
    db.refresh(op)
    return op


@router.delete("/{operator_id}", status_code=204)
def delete_operator(operator_id: int, db: Session = Depends(get_db)):
    op = get_or_404(db, operator_id)
    # piani da ricalcolare: quelli con i suoi turni e quelli dei suoi team, dove gli
    # alert lo citano fra i motivi dei buchi
    with_shifts = {pid for (pid,) in db.query(Assignment.plan_id).filter_by(operator_id=op.id)}
    touched = [p for p in db.query(Plan).all()
               if p.id in with_shifts or set(p.team_ids) & set(op.team_ids)]
    # SQLite qui non applica le foreign key: assenze e turni vanno tolti a mano, sennò
    # restano orfani. I turni spariscono anche dai piani passati: senza l'operatore il
    # piano non saprebbe a chi mostrarli e la validazione li segnalerebbe come errore.
    db.query(Absence).filter_by(operator_id=op.id).delete()
    db.query(Assignment).filter_by(operator_id=op.id).delete()
    db.delete(op)
    # il piano resta, con i buchi lasciati dai turni tolti visibili negli alert
    refresh_solved_plans_alerts(db, touched)
    db.commit()


@router.post("/import")
async def import_csv(file: UploadFile, db: Session = Depends(get_db)):
    reader = await read_csv_upload(file)
    by_name: dict[str, list[Operator]] = {}
    for op in db.query(Operator).all():
        by_name.setdefault(op.name.strip().lower(), []).append(op)
    teams = {t.name.strip().lower(): t.id for t in db.query(Team).all()}
    imported, errors = 0, []
    for n, row in enumerate(reader, start=2):
        try:
            if None in row.values():
                raise ValueError(t("csv_row_incomplete"))
            nome, cognome = row["nome"].strip(), row["cognome"].strip()
            if not nome or not cognome:
                raise ValueError(t("csv_name_missing"))
            name = f"{nome} {cognome}"
            try:
                daily_hours = int(row["daily_hours"])
            except ValueError:
                raise ValueError(t("csv_hours_nan", value=row["daily_hours"]))
            if daily_hours not in (4, 6, 8):
                raise ValueError(t("csv_hours_invalid", value=row["daily_hours"]))
            skill = normalize_skill(row.get("skill") or "")
            skills = [skill] if skill else []
            # colonna facoltativa: più team separati da ";", cella vuota = team invariati
            team_names = [t.strip() for t in (row.get("team") or "").split(";") if t.strip()]
            unknown = [t for t in team_names if t.lower() not in teams]
            if unknown:
                raise ValueError(t("csv_teams_unknown", teams=", ".join(unknown)))
            team_ids = list(dict.fromkeys(teams[t.lower()] for t in team_names))
            existing = by_name.get(name.lower(), [])
            if len(existing) > 1:
                raise ValueError(t("csv_homonyms", name=name))
            if existing:
                existing[0].daily_hours = daily_hours
                existing[0].skills = skills
                if team_ids:
                    existing[0].team_ids = team_ids
            else:
                op = Operator(name=name, daily_hours=daily_hours, skills=skills, team_ids=team_ids)
                db.add(op)
                by_name[name.lower()] = [op]
            imported += 1
        except KeyError as e:
            errors.append(t("csv_missing_column", n=n, column=e))
        except (ValueError, AttributeError, TypeError) as e:
            errors.append(t("csv_row", n=n, error=e))
    db.commit()
    return {"imported": imported, "errors": errors}
