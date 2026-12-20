import pytest
from sqlalchemy.exc import IntegrityError, OperationalError
from app.database import get_db
from app.main import app
from app.models import SymptomLog
from app import crud

def test_create_symptom(client):

    payload = {"patient_id": "P001", "symptom_description": "Headache", "severity": 7}

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 201

    data = response.json()

    assert data["patient_id"] == "P001"
    assert data["symptom_description"] == "Headache"
    assert data["severity"] == 7
    assert data["id"] > 0
    assert data["timestamp"] is not None


@pytest.mark.parametrize("severity", [1, 10])
def test_valid_severity(client, severity):
    response = client.post(
        "/api/symptoms",
        json={
            "patient_id": "P001",
            "symptom_description": "Headache",
            "severity": severity,
        },
    )

    assert response.status_code == 201


@pytest.mark.parametrize("severity", [0, 11, -1, 5.5, "5", True, None])
def test_invalid_severity(client, severity):
    response = client.post(
        "/api/symptoms",
        json={
            "patient_id": "P001",
            "symptom_description": "Headache",
            "severity": severity,
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize("description", ["", "   ", "\n\t", "a" * 1001])
def test_invalid_description(client, description):
    response = client.post(
        "/api/symptoms",
        json={"patient_id": "P001", "symptom_description": description, "severity": 5},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("patient_id", ["", "   ", "a" * 101])
def test_invalid_patient_id(client, patient_id):
    response = client.post(
        "/api/symptoms",
        json={
            "patient_id": patient_id,
            "symptom_description": "Headache",
            "severity": 5,
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["patient_id", "symptom_description", "severity"])
def test_missing_required_fields(client, field):
    payload = {"patient_id": "P001", "symptom_description": "Headache", "severity": 5}

    del payload[field]

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 422


def test_retrieve_patient_history(client):
    payload = {"patient_id": "P001", "symptom_description": "Headache", "severity": 7}

    created = client.post("/api/symptoms", json=payload)

    assert created.status_code == 201

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0] == created.json()


def test_unknown_patient(client):
    response = client.get("/api/patients/UNKNOWN/symptoms")

    assert response.status_code == 200
    assert response.json() == []


def test_patient_isolation(client):
    for patient_id in ["P001", "P002"]:
        response = client.post(
            "/api/symptoms",
            json={
                "patient_id": patient_id,
                "symptom_description": "Headache",
                "severity": 5,
            },
        )

        assert response.status_code == 201

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200

    records = response.json()

    assert len(records) == 1
    assert records[0]["patient_id"] == "P001"


def test_timestamp_sorting(client):
    timestamps = [
        "2025-01-03T10:00:00Z",
        "2025-01-01T10:00:00Z",
        "2025-01-02T10:00:00Z",
    ]

    for timestamp in timestamps:
        response = client.post(
            "/api/symptoms",
            json={
                "patient_id": "P001",
                "symptom_description": "Headache",
                "severity": 5,
                "timestamp": timestamp,
            },
        )

        assert response.status_code == 201

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200

    records = response.json()

    actual_timestamps = [record["timestamp"] for record in records]

    assert len(records) == 3
    assert actual_timestamps == sorted(timestamps)


@pytest.mark.parametrize(
    "timestamp", ["invalid-date", "2025-01-01T10:00:00", "2099-01-01T10:00:00Z"]
)
def test_invalid_timestamp(client, timestamp):
    response = client.post(
        "/api/symptoms",
        json={
            "patient_id": "P001",
            "symptom_description": "Headache",
            "severity": 5,
            "timestamp": timestamp,
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize("severity", [0, 11, 5.5])
def test_database_severity_constraint(client, severity):

    dependency = app.dependency_overrides[get_db]
    generator = dependency()
    db = next(generator)

    try:
        record = SymptomLog(
            patient_id="P001", symptom_description="Headache", severity=severity
        )

        db.add(record)

        with pytest.raises(IntegrityError):
            db.commit()

        db.rollback()

    finally:
        generator.close()


def test_identical_timestamp_sorting(client):

    ids = []

    for description in ["Headache", "Fever", "Cough"]:

        response = client.post(
            "/api/symptoms",
            json={
                "patient_id": "P001",
                "symptom_description": description,
                "severity": 5,
                "timestamp": "2025-01-01T10:00:00Z",
            },
        )

        assert response.status_code == 201
        ids.append(response.json()["id"])

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200

    returned_ids = [record["id"] for record in response.json()]

    assert returned_ids == sorted(ids)


def test_database_failure(client, monkeypatch):

    original_flush = crud.Session.flush

    def failing_flush(self, *args, **kwargs):
        raise OperationalError("INSERT", {}, Exception("Database unavailable"))

    monkeypatch.setattr(crud.Session, "flush", failing_flush)

    payload = {"patient_id": "P001", "symptom_description": "Headache", "severity": 5}

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 500

    assert response.json()["detail"] == ("Unable to save symptom. Please try again.")

    monkeypatch.setattr(crud.Session, "flush", original_flush)

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200
    assert response.json() == []

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 201
