# HealthTrack – Patient Symptom Tracker

HealthTrack is a web application that allows patients to record, monitor, and track their symptoms over time. It provides a chronological symptom history, severity visualizations, and downloadable records that patients can share with healthcare providers.

This project was developed as part of an AidenAI software engineering hiring assessment, with a focus on functionality, maintainability, input validation, testing, and user experience.

## Features

### Core Features

- Record symptoms using a unique patient ID.
- Log symptom descriptions, severity levels (1–10), and occurrence timestamps.
- Retrieve patient-specific symptom history in chronological order.
- Automatically record the current time or allow patients to select a past occurrence time.
- Validate inputs at the frontend, backend, and database levels.
- Display symptom severity trends through an interactive line chart.
- Handle validation errors, network failures, and empty records.

### Additional Features

- Responsive healthcare dashboard.
- Light and dark themes with persistent preferences.
- Patient overview with total logs, average severity, highest severity, and latest severity.
- Symptom search and date-range filtering.
- CSV export for sharing symptom records with healthcare providers.
- CSV formula injection protection.
- Accessible success and error notifications.
- Offline chart rendering using locally bundled Chart.js.

## Technology Stack

| Technology | Purpose |
|---|---|
| Python | Backend development |
| FastAPI | REST API development |
| SQLAlchemy | Database ORM and transaction management |
| SQLite | Persistent local storage |
| Pydantic | Request and response validation |
| HTML, CSS, JavaScript | Frontend development |
| Chart.js | Severity trend visualization |
| pytest | Automated backend testing |
| Node.js | Frontend logic testing |
| Git and GitHub | Version control |

## System Architecture

The application follows a layered architecture that separates user interaction, API handling, validation, and database operations.

```text
Patient
   |
   v
Frontend (HTML, CSS, JavaScript)
   |
   | HTTP / JSON
   v
FastAPI REST API
   |
   v
Pydantic Validation
   |
   v
CRUD Operations
   |
   v
SQLAlchemy ORM
   |
   v
SQLite Database
```

The frontend and backend are served through the same FastAPI application, avoiding the need for a separate frontend server or cross-origin configuration.

## Project Structure

```text
HealthTrack/
├── app/
│   ├── __init__.py
│   ├── main.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── crud.py
│   └── routes.py
├── static/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── vendor/
│       ├── chart.umd.js
│       └── chart.js-LICENSE.md
├── tests/
│   ├── conftest.py
│   ├── test_symptoms.py
│   └── frontend_logic_check.js
├── .gitignore
├── pytest.ini
├── requirements.txt
└── README.md
```

## Getting Started

### Prerequisites

- Python 3.11 or a compatible version
- Git
- Node.js (only required for frontend logic tests)

### 1. Clone the Repository

```bash
git clone https://github.com/Sourabhnamdev9981/HealthTrack.git
cd HealthTrack
```

### 2. Create a Virtual Environment

```bash
python -m venv .venv
```

Activate on Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Activate on Linux or macOS:

```bash
source .venv/bin/activate
```

### 3. Install Dependencies

```bash
python -m pip install -r requirements.txt
```

### 4. Run the Application

```bash
python -m uvicorn app.main:app
```

Open the application in your browser:

```text
http://127.0.0.1:8000
```

Interactive API documentation is available at:

```text
http://127.0.0.1:8000/docs
```

The SQLite database and required table are automatically initialized when the application starts. No external database configuration or API keys are required.

## API Documentation

### Create a Symptom Entry

**POST** `/api/symptoms`

Request body:

```json
{
  "patient_id": "P001",
  "symptom_description": "Headache since morning",
  "severity": 7
}
```

The timestamp is optional. If omitted, the server uses the current UTC time.

To record a previous symptom occurrence, include a timezone-aware timestamp.

```json
{
  "patient_id": "P001",
  "symptom_description": "Headache",
  "severity": 5,
  "timestamp": "2025-12-15T08:30:00+05:30"
}
```

Successful response — `201 Created`:

```json
{
  "id": 1,
  "patient_id": "P001",
  "symptom_description": "Headache",
  "severity": 5,
  "timestamp": "2025-12-15T03:00:00Z"
}
```

### Retrieve Patient Symptom History

**GET** `/api/patients/{patient_id}/symptoms`

Example:

```text
GET /api/patients/P001/symptoms
```

Successful response — `200 OK`:

```json
[
  {
    "id": 1,
    "patient_id": "P001",
    "symptom_description": "Headache",
    "severity": 5,
    "timestamp": "2025-12-15T03:00:00Z"
  }
]
```

Records are returned in ascending timestamp order, with the record ID used as a secondary sorting criterion when timestamps are identical.

Patients with no symptom records receive an empty array.

### HTTP Status Codes

| Status Code | Description |
|---|---|
| 200 | Records retrieved successfully |
| 201 | Symptom entry created successfully |
| 422 | Input validation failed |
| 500 | Internal database or server error |

## Database Design

The application uses a single `symptom_logs` table.

| Field | Type | Description |
|---|---|---|
| id | Integer | Auto-generated primary key |
| patient_id | String | Patient identifier |
| symptom_description | String | Description of the reported symptom |
| severity | Integer | Severity between 1 and 10 |
| timestamp | DateTime | Symptom occurrence time stored in UTC |

Each symptom submission creates a new record rather than overwriting previous entries. This preserves historical observations and allows patients to monitor changes over time.

A composite index on `patient_id` and `timestamp` supports efficient patient-specific retrieval and chronological sorting.

## Input Validation and Error Handling

Validation is implemented across three layers:

- **Frontend:** Provides immediate feedback and prevents common invalid submissions.
- **Backend:** Validates incoming requests independently using Pydantic.
- **Database:** Enforces required fields, severity constraints, and basic text constraints.

Additional validation includes:

- Rejecting empty and whitespace-only symptom descriptions.
- Restricting patient IDs to letters, digits, underscores, and hyphens.
- Limiting patient IDs to 100 characters and descriptions to 1,000 characters.
- Rejecting invalid, non-integer, or out-of-range severity values.
- Rejecting invalid, timezone-naive, future, and overflowing timestamps.

Database operations use transactions with rollback on failure. Internal database errors are not exposed directly to the client.

## Testing

The project includes automated backend tests and frontend logic checks.

### Run Backend Tests

```bash
python -m pytest -v
```

Alternatively:

```bash
pytest
```

### Run Frontend Logic Tests

```bash
node tests/frontend_logic_check.js
```

### Verify Dependencies

```bash
python -m pip check
```

### Latest Reported Test Results

| Test Suite | Result |
|---|---|
| Backend automated tests | 67 passed |
| Frontend logic checks | Passed |
| Dependency compatibility | Passed |

Backend test coverage includes:

- Valid symptom creation.
- Invalid and missing input fields.
- Severity boundary conditions.
- Patient ID validation.
- Patient-specific record retrieval.
- Chronological and identical-timestamp sorting.
- UTC timestamp conversion.
- Timestamp overflow handling.
- Database constraint enforcement.
- Transaction rollback.
- Database failure handling and recovery.
- Sensitive data logging protection.

Frontend logic tests cover patient ID validation, summary calculations, date filtering, symptom search, CSV escaping, and CSV formula injection protection.

Backend tests use an isolated in-memory SQLite database, preventing test operations from modifying application data.

The frontend logic tests exercise JavaScript helpers using a simulated DOM and do not replace full browser-based end-to-end testing.

## Key Engineering Decisions

### FastAPI and SQLite

FastAPI provides structured API development, automatic validation integration, and interactive API documentation. SQLite was selected because the assessment requires a lightweight local application without external infrastructure.

### Separate Record Identifier

A patient can have multiple symptom records, so the patient ID cannot serve as the primary key. Each entry receives an independent identifier to preserve and distinguish historical observations.

### Layered Architecture

Database configuration, models, validation schemas, database operations, and API routes are separated into individual modules. This improves readability, maintainability, and testability without introducing unnecessary abstractions.

### Timestamp Normalization

Timestamps are normalized to UTC before storage and converted to local time for display. This prevents inconsistent ordering when records originate from different time zones.

### Composite Database Index

The patient ID and timestamp index aligns with the primary retrieval query. It improves history retrieval at the cost of additional index storage and a small insertion overhead.

### Defensive Input Validation

Frontend validation improves usability, while backend validation and database constraints protect application correctness and data integrity independently of the client.

### Locally Bundled Chart.js

Chart.js is bundled with the application instead of being loaded from a CDN. This removes the runtime internet dependency for severity visualization.

### Secure Data Rendering and Export

User-provided descriptions are rendered as plain text rather than executable HTML. CSV export applies proper escaping and neutralizes formula-like cell values to reduce spreadsheet injection risks.

## Known Limitations

- Authentication and authorization are not implemented because they are explicitly outside the assessment scope.
- Patient IDs are identifiers, not access credentials.
- The application is intended for local assessment use with synthetic patient data, not production healthcare records.
- Live deployment and external healthcare system integration are outside the project scope.
- Symptom descriptions are free text and are not medically classified.
- Severity statistics represent self-reported observations, not clinical conclusions or medical diagnoses.
- History retrieval is not paginated, as the application is designed for small-scale local usage.
- CSV export includes the currently filtered symptom records.

## AI Usage

AI tools were used during development, as permitted by the assessment.

### ChatGPT

ChatGPT assisted with:

- Requirement analysis and scope planning.
- Architecture and database design discussions.
- Backend code generation and implementation guidance.
- API validation and error-handling decisions.
- Automated testing and debugging guidance.
- Code review evaluation.
- README documentation.

### Claude Code

Claude Code assisted with:

- Frontend implementation and visual redesign.
- Theme switching, summary cards, filtering, and CSV export.
- Repository-wide code review.
- Identification and resolution of implementation issues.
- Additional regression tests.
- Dependency cleanup and local Chart.js integration.

### Developer Contributions and Verification

I made the project scope and engineering decisions through iterative technical discussions, including preserving historical symptom records, selecting a separate primary key, allowing manual occurrence timestamps, and avoiding unnecessary features.

I implemented the backend through guided development, ran automated tests, tested application functionality, reviewed AI-generated recommendations, and evaluated proposed changes against the assessment requirements.

AI-generated code was treated as implementation assistance rather than a substitute for understanding the application. The project went through a code review and regression-testing cycle before final submission.

## Disclaimer

HealthTrack is a synthetic software engineering assessment project. It is not a medical device, diagnostic tool, or production-ready healthcare platform.

## Author

**Sourabh Namdev**

GitHub: [Sourabhnamdev9981](https://github.com/Sourabhnamdev9981)