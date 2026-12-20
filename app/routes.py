import logging

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from app.database import get_db
from app.schemas import SymptomCreate, SymptomResponse
from app.crud import create_symptom, get_patient_symptoms

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)


@router.post("/symptoms", response_model=SymptomResponse, status_code=201)
def submit_symptom(symptom: SymptomCreate, db: Session = Depends(get_db)):
    try:
        return create_symptom(db, symptom)

    except SQLAlchemyError:
        logger.error("Failed to save symptom")
        raise HTTPException(
            status_code=500, detail="Unable to save symptom. Please try again."
        )


@router.get("/patients/{patient_id}/symptoms", response_model=list[SymptomResponse])
def retrieve_symptoms(
    patient_id: str = Path(min_length=1, max_length=100), db: Session = Depends(get_db)
):
    patient_id = patient_id.strip()

    if not patient_id:
        raise HTTPException(status_code=422, detail="Patient ID cannot be empty.")

    try:
        return get_patient_symptoms(db, patient_id)

    except SQLAlchemyError:
        logger.error("Failed to retrieve symptoms")
        raise HTTPException(
            status_code=500, detail="Unable to retrieve symptoms. Please try again."
        )
