from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from app.models import SymptomLog
from app.schemas import SymptomCreate


def create_symptom(db: Session, symptom: SymptomCreate) -> SymptomLog:

    new_symptom = SymptomLog(**symptom.model_dump(exclude_none=True))

    try:
        db.add(new_symptom)
        db.flush()
        db.refresh(new_symptom)
        db.commit()

    except SQLAlchemyError:
        db.rollback()
        raise

    return new_symptom


def get_patient_symptoms(db: Session, patient_id: str) -> list[SymptomLog]:

    statement = (
        select(SymptomLog)
        .where(SymptomLog.patient_id == patient_id)
        .order_by(SymptomLog.timestamp.asc(), SymptomLog.id.asc())
    )

    return list(db.scalars(statement).all())
