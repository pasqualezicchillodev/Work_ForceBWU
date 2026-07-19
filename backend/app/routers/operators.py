import csv
import io

from fastapi import APIRouter, Depends, HTTPException, UploadFile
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


@router.post("/import")
async def import_csv(file: UploadFile, db: Session = Depends(get_db)):
    try:
        content = (await file.read()).decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(400, "File non valido: usare un CSV con codifica UTF-8")
    reader = csv.DictReader(io.StringIO(content))
    by_name: dict[str, list[Operator]] = {}
    for op in db.query(Operator).all():
        by_name.setdefault(op.name.strip().lower(), []).append(op)
    imported, errors = 0, []
    for n, row in enumerate(reader, start=2):
        try:
            if None in row.values():
                raise ValueError("riga incompleta")
            nome, cognome = row["nome"].strip(), row["cognome"].strip()
            if not nome or not cognome:
                raise ValueError("nome o cognome mancante")
            name = f"{nome} {cognome}"
            try:
                daily_hours = int(row["daily_hours"])
            except ValueError:
                raise ValueError(f"daily_hours '{row['daily_hours']}' non è un numero")
            if daily_hours not in (4, 6, 8):
                raise ValueError(f"daily_hours '{row['daily_hours']}' non valido (ammessi 4, 6, 8)")
            skill = (row.get("skill") or "").strip()
            skills = [skill] if skill else []
            existing = by_name.get(name.lower(), [])
            if len(existing) > 1:
                raise ValueError(f"più operatori esistenti con nome '{name}'")
            if existing:
                existing[0].daily_hours = daily_hours
                existing[0].skills = skills
            else:
                op = Operator(name=name, daily_hours=daily_hours, skills=skills)
                db.add(op)
                by_name[name.lower()] = [op]
            imported += 1
        except KeyError as e:
            errors.append(f"riga {n}: colonna mancante {e}")
        except (ValueError, AttributeError, TypeError) as e:
            errors.append(f"riga {n}: {e}")
    db.commit()
    return {"imported": imported, "errors": errors}
