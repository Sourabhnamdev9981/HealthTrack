const patientInput = document.getElementById("patient-id");
const descriptionInput = document.getElementById("symptom-description");
const severityInput = document.getElementById("severity");
const timestampInput = document.getElementById("timestamp");

const severityValue = document.getElementById("severity-value");
const symptomForm = document.getElementById("symptom-form");
const submitButton = document.getElementById("submit-button");
const loadButton = document.getElementById("load-history");

const message = document.getElementById("message");
const historyTable = document.getElementById("symptom-history");
const emptyState = document.getElementById("empty-state");

const chartCanvas = document.getElementById("severity-chart");
const chartEmpty = document.getElementById("chart-empty");

let severityChart = null;


// Patient ID validation
function getPatientId() {
    const patientId = patientInput.value.trim();

    if (!patientId) {
        throw new Error("Please enter a patient ID.");
    }

    return patientId;
}


// Display user feedback
function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = type;
    message.style.color = type === "error" ? "red" : "green";
}


// Common API request handler
async function apiRequest(url, options = {}) {
    let response;

    try {
        response = await fetch(url, options);
    } catch {
        throw new Error(
            "Unable to connect to the server. Please try again."
        );
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        if (Array.isArray(data?.detail)) {
            throw new Error(
                data.detail.map(error => error.msg).join(", ")
            );
        }

        throw new Error(
            data?.detail || `Request failed (${response.status})`
        );
    }

    return data;
}


// Submit a new symptom
async function submitSymptom(event) {
    event.preventDefault();

    let saved = false;

    submitButton.disabled = true;
    loadButton.disabled = true;
    patientInput.disabled = true;
    submitButton.textContent = "Saving...";

    try {
        const patientId = getPatientId();
        const description = descriptionInput.value.trim();
        const severity = Number(severityInput.value);

        if (!description) {
            throw new Error("Symptom description cannot be empty.");
        }

        if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
            throw new Error("Severity must be between 1 and 10.");
        }

        const payload = {
            patient_id: patientId,
            symptom_description: description,
            severity: severity
        };

        if (timestampInput.value) {
            const selectedTime = new Date(timestampInput.value);

            if (Number.isNaN(selectedTime.getTime())) {
                throw new Error("Please select a valid date and time.");
            }

            if (selectedTime > new Date()) {
                throw new Error("Symptom time cannot be in the future.");
            }

            payload.timestamp = selectedTime.toISOString();
        }

        await apiRequest("/api/symptoms", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        saved = true;

        symptomForm.reset();
        severityValue.textContent = severityInput.value;

        await loadHistory(patientId);

        showMessage("Symptom saved successfully.", "success");

    } catch (error) {
        if (saved) {
            renderHistory([]);
            renderChart([]);
            showMessage(
                "Symptom saved, but history could not be refreshed."
            );
        } else {
            showMessage(error.message);
        }

    } finally {
        submitButton.disabled = false;
        loadButton.disabled = false;
        patientInput.disabled = false;
        submitButton.textContent = "Save Symptom";
    }
}


// Retrieve patient history
async function loadHistory(patientId) {
    const records = await apiRequest(
        `/api/patients/${encodeURIComponent(patientId)}/symptoms`
    );

    renderHistory(records);
    renderChart(records);

    return records;
}


// Display records in the table
function renderHistory(records) {
    historyTable.replaceChildren();

    emptyState.hidden = records.length > 0;
    emptyState.textContent = "No symptom records found.";

    // Display newest records first
    const sortedRecords = [...records].reverse();

    for (const record of sortedRecords) {
        const row = document.createElement("tr");

        const values = [
            record.symptom_description,
            `${record.severity}/10`,
            new Date(record.timestamp).toLocaleString()
        ];

        for (const value of values) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        }

        historyTable.appendChild(row);
    }
}


// Render severity trend chart
function renderChart(records) {
    if (severityChart) {
        severityChart.destroy();
        severityChart = null;
    }

    chartCanvas.hidden = true;
    chartEmpty.hidden = false;

    if (records.length === 0) {
        chartEmpty.textContent = "No data available for visualization.";
        return;
    }

    if (typeof Chart === "undefined") {
        chartEmpty.textContent = "Chart library could not be loaded.";
        return;
    }

    chartCanvas.hidden = false;
    chartEmpty.hidden = true;

    severityChart = new Chart(chartCanvas, {
        type: "line",

        data: {
            datasets: [{
                label: "Reported symptom severity",

                data: records.map(record => ({
                    x: new Date(record.timestamp).getTime(),
                    y: record.severity
                })),

                borderColor: "#0d9488",
                backgroundColor: "#0d9488",
                pointRadius: 4,
                tension: 0
            }]
        },

        options: {
            responsive: true,

            scales: {
                x: {
                    type: "linear",

                    title: {
                        display: true,
                        text: "Date and time"
                    },

                    ticks: {
                        callback: value =>
                            new Date(value).toLocaleDateString()
                    }
                },

                y: {
                    min: 1,
                    max: 10,

                    ticks: {
                        stepSize: 1
                    },

                    title: {
                        display: true,
                        text: "Severity"
                    }
                }
            },

            plugins: {
                tooltip: {
                    callbacks: {
                        title: items =>
                            new Date(items[0].parsed.x).toLocaleString(),

                        afterLabel: item =>
                            records[item.dataIndex].symptom_description
                    }
                }
            }
        }
    });
}


// Event listeners
severityInput.addEventListener("input", () => {
    severityValue.textContent = severityInput.value;
});


symptomForm.addEventListener("submit", submitSymptom);


loadButton.addEventListener("click", async () => {
    loadButton.disabled = true;
    submitButton.disabled = true;
    patientInput.disabled = true;

    try {
        const patientId = getPatientId();
        const records = await loadHistory(patientId);

        showMessage(
            `${records.length} symptom record(s) loaded.`,
            "success"
        );

    } catch (error) {
        renderHistory([]);
        renderChart([]);
        showMessage(error.message);

    } finally {
        loadButton.disabled = false;
        submitButton.disabled = false;
        patientInput.disabled = false;
    }
});


patientInput.addEventListener("input", () => {
    renderHistory([]);
    renderChart([]);

    emptyState.textContent = "Load the selected patient's history.";
    message.textContent = "";
});