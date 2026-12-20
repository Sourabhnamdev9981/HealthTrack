from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SymptomCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    patient_id: str = Field(min_length=1, max_length=100)

    symptom_description: str = Field(min_length=1, max_length=1000)

    severity: int = Field(ge=1, le=10, strict=True)

    timestamp: datetime | None = None

    @field_validator("timestamp")
    @classmethod
    def validate_timestamp(cls, value):
        if value is None:
            return None

        if value.tzinfo is None:
            raise ValueError("Timestamp must include timezone")

        value = value.astimezone(timezone.utc)

        if value > datetime.now(timezone.utc):
            raise ValueError("Timestamp cannot be in the future")

        return value.replace(tzinfo=None)


class SymptomResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: str
    symptom_description: str
    severity: int
    timestamp: datetime

    @field_validator("timestamp")
    @classmethod
    def normalize_timestamp(cls, value):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)

        return value.astimezone(timezone.utc)
