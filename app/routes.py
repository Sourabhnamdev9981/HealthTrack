import logging
import traceback

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from app.database import get_db
from app.schemas import PATIENT_ID_PATTERN, SymptomCreate, SymptomResponse
from app.crud import create_symptom, get_patient_symptoms

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)


def log_db_error(action: str, error: SQLAlchemyError) -> None:
    """Log where a database call failed without leaking request data.

    str(SQLAlchemyError) embeds the SQL statement and its bound parameters
    (patient ID, symptom text), so only the exception types, the driver's own
    message and the stack frames are logged.
    """
    driver_error = getattr(error, "orig", None)

    logger.error(
        "Failed to %s: %s (driver: %s: %s)\n%s",
        action,
        type(error).__name__,
        type(driver_error).__name__,
        driver_error,
        "".join(traceback.format_tb(error.__traceback__)),
    )


@router.post("/symptoms", response_model=SymptomResponse, status_code=201)
def submit_symptom(symptom: SymptomCreate, db: Session = Depends(get_db)):
    try:
        return create_symptom(db, symptom)

    except SQLAlchemyError as error:
        log_db_error("save symptom", error)
        raise HTTPException(
            status_code=500, detail="Unable to save symptom. Please try again."
        )


@router.get("/patients/{patient_id}/symptoms", response_model=list[SymptomResponse])
def retrieve_symptoms(
    patient_id: str = Path(min_length=1, max_length=100, pattern=PATIENT_ID_PATTERN),
    db: Session = Depends(get_db),
):
    try:
        return get_patient_symptoms(db, patient_id)

    except SQLAlchemyError as error:
        log_db_error("retrieve symptoms", error)
        raise HTTPException(
            status_code=500, detail="Unable to retrieve symptoms. Please try again."
        )
