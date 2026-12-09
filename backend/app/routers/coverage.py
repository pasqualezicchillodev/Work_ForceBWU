import csv
import io
from datetime import date as Date

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CoverageRequirement, Team
from app.schemas import CoverageIn, CoverageOut

router = APIRouter(prefix="/api/coverage", tags=["coverage"])


def upsert(db: Session, data: CoverageIn) -> CoverageRequirement:
    row = (
        db.query(CoverageRequirement)
        .filter_by(team_id=data.team_id, date=data.date, hour=data.hour)
        .one_or_none()
    )
    if row:
        row.required = data.required
        row.required_skill = data.required_skill
        row.skill = data.skill
    else:
        row = CoverageRequirement(**data.model_dump())
        db.add(row)
        # La sessione ha autoflush=False: senza flush la query qui sopra non vede
        # la riga appena aggiunta e un CSV con chiavi ripetute fallisce al commit.
        db.flush()
    return row


@router.get("", response_model=list[CoverageOut])
def list_coverage(team_id: int | None = None, date_from: Date | None = None,
                  date_to: Date | None = None, db: Session = Depends(get_db)):
    q = db.query(CoverageRequirement)
    if team_id is not None:
        q = q.filter(CoverageRequirement.team_id == team_id)
    if date_from:
        q = q.filter(CoverageRequirement.date >= date_from)
    if date_to:
        q = q.filter(CoverageRequirement.date <= date_to)
    return q.order_by(CoverageRequirement.date, CoverageRequirement.hour).all()


@router.post("", response_model=CoverageOut)
def set_coverage(data: CoverageIn, db: Session = Depends(get_db)):
    if not db.get(Team, data.team_id):
        raise HTTPException(404, "Team non trovato")
    row = upsert(db, data)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{coverage_id}", status_code=204)
def delete_coverage(coverage_id: int, db: Session = Depends(get_db)):
    row = db.get(CoverageRequirement, coverage_id)
    if not row:
        raise HTTPException(404, "Riga non trovata")
    db.delete(row)
    db.commit()


@router.post("/import")
async def import_csv(file: UploadFile, db: Session = Depends(get_db)):
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    teams = {t.name: t.id for t in db.query(Team).all()}
    imported, errors = 0, []
    for n, row in enumerate(reader, start=2):
        try:
            team_id = teams.get(row["team"].strip())
            if team_id is None:
                raise ValueError(f"team '{row['team']}' inesistente")
            hour = int(row["fascia"].split(":")[0])
            data = CoverageIn(
                team_id=team_id,
                date=Date.fromisoformat(row["data"].strip()),
                hour=hour,
                required=int(row["richiesti"]),
                required_skill=int(row.get("richiesti_bilingue") or 0),
            )
            upsert(db, data)
            imported += 1
        except (KeyError, ValueError, AttributeError, TypeError) as e:
            errors.append(f"riga {n}: {e}")
    db.commit()
    return {"imported": imported, "errors": errors}
