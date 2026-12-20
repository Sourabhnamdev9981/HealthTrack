import logging

import pytest
from sqlalchemy import event, func, select
from sqlalchemy.exc import IntegrityError, OperationalError
from app.database import get_db
from app.main import app
from app.models import SymptomLog
from app import crud
from app.database import make_session_factory
from app.schemas import SymptomCreate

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


@pytest.mark.parametrize(
    "patient_id",
    ["", "   ", "a" * 101, ".", "..", "a/b", "a b", "a.b", "a?b", "a#b", "caf\u00e9"],
)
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

    def failing_commit(self):
        raise OperationalError("INSERT", {}, Exception("Database unavailable"))

    payload = {"patient_id": "P001", "symptom_description": "Headache", "severity": 5}

    with monkeypatch.context() as patch:
        patch.setattr(crud.Session, "commit", failing_commit)

        response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 500
    assert response.json()["detail"] == "Unable to save symptom. Please try again."

    # Nothing was stored and the app still works afterwards
    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 200
    assert response.json() == []

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 201


def test_failed_commit_rolls_back(engine, monkeypatch):
    db = make_session_factory(engine)()
    rollbacks = []
    real_rollback = db.rollback

    def commit_after_insert():
        db.flush()  # the INSERT really reaches the database, then the commit fails
        raise OperationalError("COMMIT", {}, Exception("disk I/O error"))

    def spy_rollback():
        rollbacks.append(True)
        real_rollback()

    monkeypatch.setattr(db, "commit", commit_after_insert)
    monkeypatch.setattr(db, "rollback", spy_rollback)

    symptom = SymptomCreate(patient_id="P001", symptom_description="Headache", severity=5)

    try:
        with pytest.raises(OperationalError):
            crud.create_symptom(db, symptom)

        assert rollbacks == [True]
        assert not db.new and not db.in_transaction()
        assert db.scalar(select(func.count()).select_from(SymptomLog)) == 0
    finally:
        db.close()


def test_retrieval_failure_returns_500(client, monkeypatch):
    def failing_query(*args, **kwargs):
        raise OperationalError("SELECT", {}, Exception("Database unavailable"))

    monkeypatch.setattr("app.routes.get_patient_symptoms", failing_query)

    response = client.get("/api/patients/P001/symptoms")

    assert response.status_code == 500
    assert response.json()["detail"] == "Unable to retrieve symptoms. Please try again."


def test_database_errors_are_logged_without_request_data(client, monkeypatch, caplog):
    def failing_commit(self):
        raise OperationalError(
            "INSERT INTO symptom_logs VALUES (?)",
            {"symptom_description": "SECRET-DESCRIPTION", "patient_id": "SECRET-PATIENT"},
            Exception("Database unavailable"),
        )

    monkeypatch.setattr(crud.Session, "commit", failing_commit)

    with caplog.at_level(logging.ERROR, logger="app.routes"):
        response = client.post(
            "/api/symptoms",
            json={
                "patient_id": "SECRET-PATIENT",
                "symptom_description": "SECRET-DESCRIPTION",
                "severity": 5,
            },
        )

    assert response.status_code == 500
    assert "SECRET" not in response.text

    assert "OperationalError" in caplog.text
    assert "Database unavailable" in caplog.text
    assert "create_symptom" in caplog.text  # stack frames are kept for debugging
    assert "SECRET" not in caplog.text
    assert "INSERT INTO" not in caplog.text


def test_create_issues_a_single_insert(client, engine):
    statements = []

    @event.listens_for(engine, "before_cursor_execute")
    def record(connection, cursor, statement, *args):
        statements.append(statement.split()[0])

    response = client.post(
        "/api/symptoms",
        json={"patient_id": "P001", "symptom_description": "Headache", "severity": 5},
    )

    assert response.status_code == 201
    assert response.json()["timestamp"].endswith("Z")
    assert statements == ["INSERT"]  # no refresh before or reload after the commit


@pytest.mark.parametrize("patient_id", ["P001", "patient_1", "A-b-9", "_", "-", "1"])
def test_valid_patient_id_round_trip(client, patient_id):
    created = client.post(
        "/api/symptoms",
        json={"patient_id": patient_id, "symptom_description": "Headache", "severity": 5},
    )

    assert created.status_code == 201

    response = client.get(f"/api/patients/{patient_id}/symptoms")

    assert response.status_code == 200
    assert response.json() == [created.json()]


@pytest.mark.parametrize(
    "path_id", ["%20", "a%20b", "a.b", "a%3Fb", "a%23b", "%C3%A9", "P1%0A", "a" * 101]
)
def test_invalid_patient_id_in_url_is_rejected(client, path_id):
    response = client.get(f"/api/patients/{path_id}/symptoms")

    assert response.status_code == 422


@pytest.mark.parametrize("path_id", ["a%2Fb", "%2E%2E", "."])
def test_unroutable_patient_id_in_url_is_never_served(client, path_id):
    # "/" and dot segments change the URL structure itself, so these never reach the
    # handler. POST rejects the same IDs, so no such records can exist.
    response = client.get(f"/api/patients/{path_id}/symptoms")

    assert 400 <= response.status_code < 500


@pytest.mark.parametrize(
    "timestamp", ["0001-01-01T00:00:00+05:00", "9999-12-31T23:59:59-05:00"]
)
def test_timestamp_overflow_is_a_validation_error(client, timestamp):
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
    assert "out of the supported range" in response.text


@pytest.mark.parametrize(
    "sent, stored",
    [
        ("2025-01-01T10:00:00Z", "2025-01-01T10:00:00Z"),
        ("2025-01-01T10:00:00+05:30", "2025-01-01T04:30:00Z"),
        ("2025-01-01T23:00:00-08:00", "2025-01-02T07:00:00Z"),
    ],
)
def test_timestamp_is_normalised_to_utc(client, sent, stored):
    created = client.post(
        "/api/symptoms",
        json={
            "patient_id": "P001",
            "symptom_description": "Headache",
            "severity": 5,
            "timestamp": sent,
        },
    )

    assert created.status_code == 201
    assert created.json()["timestamp"] == stored

    history = client.get("/api/patients/P001/symptoms").json()

    assert history[0]["timestamp"] == stored


def test_whitespace_is_trimmed_before_saving(client):
    created = client.post(
        "/api/symptoms",
        json={
            "patient_id": "  P001  ",
            "symptom_description": "  Headache \n",
            "severity": 5,
        },
    )

    assert created.status_code == 201
    assert created.json()["patient_id"] == "P001"
    assert created.json()["symptom_description"] == "Headache"

    # Found under the trimmed ID; a padded ID in the URL is rejected
    history = client.get("/api/patients/P001/symptoms").json()

    assert history == [created.json()]
    assert client.get("/api/patients/%20P001%20/symptoms").status_code == 422
