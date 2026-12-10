from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.i18n import t
from app.models import Absence, Operator
from app.schemas import AbsenceIn, AbsenceOut

router = APIRouter(prefix="/api/absences", tags=["absences"])


def get_or_404(db: Session, absence_id: int) -> Absence:
    a = db.get(Absence, absence_id)
    if not a:
        raise HTTPException(404, t("absence_not_found"))
    return a


def check_operator(db: Session, operator_id: int):
    if not db.get(Operator, operator_id):
        raise HTTPException(404, t("operator_not_found"))


@router.get("", response_model=list[AbsenceOut])
def list_absences(db: Session = Depends(get_db)):
    return db.query(Absence).all()


@router.post("", response_model=AbsenceOut)
def create_absence(data: AbsenceIn, db: Session = Depends(get_db)):
    check_operator(db, data.operator_id)
    a = Absence(**data.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


@router.put("/{absence_id}", response_model=AbsenceOut)
def update_absence(absence_id: int, data: AbsenceIn, db: Session = Depends(get_db)):
    a = get_or_404(db, absence_id)
    check_operator(db, data.operator_id)
    for k, v in data.model_dump().items():
        setattr(a, k, v)
    db.commit()
    db.refresh(a)
    return a


@router.delete("/{absence_id}", status_code=204)
def delete_absence(absence_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, absence_id))
    db.commit()
