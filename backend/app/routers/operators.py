from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Operator
from app.schemas import OperatorIn, OperatorOut

router = APIRouter(prefix="/api/operators", tags=["operators"])


def get_or_404(db: Session, operator_id: int) -> Operator:
    op = db.get(Operator, operator_id)
    if not op:
        raise HTTPException(404, "Operatore non trovato")
    return op


@router.get("", response_model=list[OperatorOut])
def list_operators(db: Session = Depends(get_db)):
    return db.query(Operator).all()


@router.post("", response_model=OperatorOut)
def create_operator(data: OperatorIn, db: Session = Depends(get_db)):
    op = Operator(**data.model_dump())
    db.add(op)
    db.commit()
    db.refresh(op)
    return op


@router.put("/{operator_id}", response_model=OperatorOut)
def update_operator(operator_id: int, data: OperatorIn, db: Session = Depends(get_db)):
    op = get_or_404(db, operator_id)
    for k, v in data.model_dump().items():
        setattr(op, k, v)
    db.commit()
    db.refresh(op)
    return op


@router.delete("/{operator_id}", status_code=204)
def delete_operator(operator_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, operator_id))
    db.commit()
