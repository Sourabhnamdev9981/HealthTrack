from datetime import datetime, timezone

from sqlalchemy import Integer, String, DateTime, CheckConstraint, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SymptomLog(Base):
    __tablename__ = "symptom_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    patient_id: Mapped[str] = mapped_column(String(100), nullable=False)

    symptom_description: Mapped[str] = mapped_column(String(1000), nullable=False)

    severity: Mapped[int] = mapped_column(Integer, nullable=False)

    timestamp: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )

    __table_args__ = (
        CheckConstraint(
            "typeof(severity) = 'integer' AND severity BETWEEN 1 AND 10",
            name="check_severity_range",
        ),
        CheckConstraint(
            "length(trim(symptom_description)) BETWEEN 1 AND 1000",
            name="check_description",
        ),
        CheckConstraint(
            "length(trim(patient_id)) BETWEEN 1 AND 100", name="check_patient_id"
        ),
        Index("idx_patient_timestamp", "patient_id", "timestamp"),
    )

