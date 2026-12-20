const patientForm = document.getElementById("patient-form");
const patientInput = document.getElementById("patient-id");
const loadButton = document.getElementById("load-history");

const symptomForm = document.getElementById("symptom-form");
const descriptionInput = document.getElementById("symptom-description");
const descriptionCount = document.getElementById("description-count");
const severityValue = document.getElementById("severity-value");
const timestampInput = document.getElementById("timestamp");
const timestampHint = document.getElementById("timestamp-hint");
const timestampClearButton = document.getElementById("timestamp-clear");
const submitButton = document.getElementById("submit-button");

const historyTable = document.getElementById("symptom-history");
const historyCount = document.getElementById("history-count");
const emptyState = document.getElementById("empty-state");

const filters = document.getElementById("filters");
const searchInput = document.getElementById("filter-search");
const fromInput = document.getElementById("filter-from");
const toInput = document.getElementById("filter-to");
const filterClearButton = document.getElementById("filter-clear");
const filterHint = document.getElementById("filter-hint");
const exportButton = document.getElementById("export-csv");

const chartCanvas = document.getElementById("severity-chart");
const chartEmpty = document.getElementById("chart-empty");

const themeToggle = document.getElementById("theme-toggle");
const toastStatus = document.getElementById("toast-status");
const toastAlert = document.getElementById("toast-alert");

const THEME_KEY = "healthtrack-theme";
const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE_TEXT = "Load a patient's history to view records.";

let allRecords = [];       // full API response for the loaded patient (oldest first)
let visibleRecords = [];   // allRecords after search / date filters
let loadedPatientId = null;
let idleText = IDLE_TEXT;  // empty-state wording when there are no records at all
let severityChart = null;


// ---------- Helpers ----------

// Severity bands are a display aid for the 1-10 self-reported scale, not a clinical grading.
function severityBand(severity) {
    if (severity <= 3) return "mild";
    if (severity <= 6) return "moderate";
    return "severe";
}

const BAND_LABELS = { mild: "Mild", moderate: "Moderate", severe: "Severe" };


// Colours live in styles.css (per theme); read them so the chart matches the UI.
function cssVar(name) {
    return getComputedStyle(document.documentElement)
        .getPropertyValue(`--${name}`)
        .trim();
}


function getSelectedSeverity() {
    return Number(symptomForm.elements.severity.value);
}


// Format a Date as "YYYY-MM-DDTHH:MM" in local time, as datetime-local expects.
function toLocalInputValue(date) {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}


function formatDateTime(value) {
    return new Date(value).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}


function truncate(text, max) {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}


// Patient ID validation. Same rule as the API: ASCII letters, digits, "_" and "-".
const PATIENT_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function isValidPatientId(patientId) {
    return patientId.length <= 100 && PATIENT_ID_PATTERN.test(patientId);
}


function getPatientId() {
    const patientId = patientInput.value.trim();

    if (!patientId) {
        throw new Error("Please enter a patient ID.");
    }

    if (!isValidPatientId(patientId)) {
        throw new Error("Patient ID may only contain letters, digits, underscores and hyphens.");
    }

    return patientId;
}


// Disable controls while a request is in flight to prevent duplicate submissions
function setBusy(busy) {
    submitButton.disabled = busy;
    loadButton.disabled = busy;
    patientInput.disabled = busy;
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


// ---------- Toast notifications ----------

const TOAST_MS = { success: 4000, info: 4000, error: 8000 };

// Errors go to the role="alert" region (announced immediately), the rest to role="status".
function showToast(text, type = "error") {
    const region = type === "error" ? toastAlert : toastStatus;

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;

    const message = document.createElement("span");
    message.textContent = text;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "toast-close";
    close.setAttribute("aria-label", "Dismiss notification");
    close.textContent = "×";
    close.addEventListener("click", () => toast.remove());

    toast.append(message, close);
    region.append(toast);

    // Keep at most 3 per region
    while (region.children.length > 3) {
        region.firstElementChild.remove();
    }

    setTimeout(() => toast.remove(), TOAST_MS[type]);
}


// ---------- Theme ----------

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;

    themeToggle.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
    );

    // Chart colours are read at render time, so redraw
    applyFilters();
}


themeToggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";

    try {
        localStorage.setItem(THEME_KEY, next);
    } catch {
        // Storage blocked: the theme still changes for this visit.
    }

    applyTheme(next);
});


// ---------- Form UI ----------

function updateSeverityReadout() {
    const severity = getSelectedSeverity();
    const band = severityBand(severity);

    severityValue.textContent = `${severity} · ${BAND_LABELS[band]}`;
    severityValue.dataset.band = band;
}


function updateDescriptionCount() {
    descriptionCount.textContent = `${descriptionInput.value.length} / 1000`;
}


// A blank time is sent as "no timestamp", so the server records the moment of saving.
// A prefilled value would go stale while the page stays open.
function updateTimestampHint() {
    const chosen = Boolean(timestampInput.value);

    timestampClearButton.hidden = !chosen;
    timestampHint.textContent = chosen
        ? "The selected time will be used."
        : "Leave blank to record the time you press Save.";
}


function resetSymptomForm() {
    symptomForm.reset();
    updateSeverityReadout();
    updateDescriptionCount();
    updateTimestampHint();
}


// ---------- Submit a new symptom ----------

async function submitSymptom(event) {
    event.preventDefault();

    // Guard against implicit (Enter key) submission while a request is running
    if (submitButton.disabled) return;

    let saved = false;

    setBusy(true);
    submitButton.textContent = "Saving…";

    try {
        const patientId = getPatientId();
        const description = descriptionInput.value.trim();
        const severity = getSelectedSeverity();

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

        // Only an explicitly chosen time is sent; otherwise the server timestamps the save.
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
        resetSymptomForm();

        await loadHistory(patientId);

        showToast("Symptom saved successfully.", "success");

    } catch (error) {
        if (saved) {
            clearRecords("History could not be refreshed. Use “Load history” to try again.");
            showToast("Symptom saved, but history could not be refreshed.");
        } else {
            showToast(error.message);
        }

    } finally {
        setBusy(false);
        submitButton.textContent = "Save symptom";
    }
}


// ---------- Records, overview and filters ----------

async function loadHistory(patientId) {
    emptyState.textContent = "Loading history…";
    chartEmpty.textContent = "Loading…";

    const records = await apiRequest(
        `/api/patients/${encodeURIComponent(patientId)}/symptoms`
    );

    setRecords(records, patientId);

    return records;
}


// Store a fresh set of records and redraw everything derived from them.
// Filters are reset so a newly saved entry can never be hidden by an old filter.
function setRecords(records, patientId, emptyText = "No symptoms recorded for this patient yet.") {
    allRecords = records;
    loadedPatientId = patientId;
    idleText = emptyText;

    searchInput.value = "";
    fromInput.value = "";
    toInput.value = "";
    filters.disabled = records.length === 0;

    renderOverview(records, patientId);
    applyFilters();
}


function clearRecords(text = IDLE_TEXT) {
    setRecords([], null, text);
}


// Pure: records matching a search term and an inclusive local date range.
function filterRecords(records, { query = "", from = "", to = "" } = {}) {
    const term = query.trim().toLowerCase();
    const start = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
    const end = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;

    return records.filter(record => {
        const time = new Date(record.timestamp).getTime();

        return time >= start
            && time <= end
            && (!term || record.symptom_description.toLowerCase().includes(term));
    });
}


function applyFilters() {
    const criteria = {
        query: searchInput.value,
        from: fromInput.value,
        to: toInput.value
    };

    visibleRecords = filterRecords(allRecords, criteria);

    const active = Boolean(criteria.query.trim() || criteria.from || criteria.to);
    const emptyText = allRecords.length ? "No records match the current filters." : idleText;

    filterClearButton.hidden = !active;
    exportButton.disabled = visibleRecords.length === 0;
    filterHint.textContent = criteria.from && criteria.to && criteria.from > criteria.to
        ? "The start date is after the end date."
        : "";

    renderHistory(visibleRecords, allRecords.length, emptyText);
    renderChart(visibleRecords, emptyText);
}


// Pure: summary figures from the API records, or null when there is nothing to summarise.
function summarize(records) {
    if (records.length === 0) return null;

    // Latest by timestamp; ties go to the later-listed (higher id) record.
    const newest = list => list.reduce((a, b) =>
        new Date(b.timestamp) >= new Date(a.timestamp) ? b : a);

    const highest = Math.max(...records.map(record => record.severity));
    const total = records.reduce((sum, record) => sum + record.severity, 0);
    const latest = newest(records);
    const highestRecord = newest(records.filter(record => record.severity === highest));

    return {
        count: records.length,
        average: total / records.length,
        highest,
        highestAt: highestRecord.timestamp,
        latest: latest.severity,
        latestAt: latest.timestamp
    };
}


function setStat(name, value, unit, sub) {
    const valueEl = document.getElementById(`stat-${name}`);

    valueEl.textContent = value;

    if (unit) {
        const unitEl = document.createElement("span");
        unitEl.className = "stat-unit";
        unitEl.textContent = ` / ${unit}`;
        valueEl.append(unitEl);
    }

    document.getElementById(`stat-${name}-sub`).textContent = sub;
}


// Overview always reflects every loaded record, regardless of the table filters.
function renderOverview(records, patientId) {
    document.getElementById("overview-patient").textContent = patientId ? `· ${patientId}` : "";

    const summary = summarize(records);

    if (!summary) {
        const note = patientId ? "No entries yet" : "Load a patient to see a summary";

        setStat("total", "—", null, note);
        setStat("average", "—", null, "");
        setStat("highest", "—", null, "");
        setStat("latest", "—", null, "");
        return;
    }

    setStat("total", String(summary.count), null, summary.count === 1 ? "entry recorded" : "entries recorded");
    setStat("average", summary.average.toFixed(1), "10", "mean of all entries");
    setStat("highest", String(summary.highest), "10", formatDateTime(summary.highestAt));
    setStat("latest", String(summary.latest), "10", formatDateTime(summary.latestAt));
}


// Display records in the table (safe DOM rendering via textContent)
function renderHistory(records, totalCount, emptyText) {
    historyTable.replaceChildren();

    emptyState.hidden = records.length > 0;
    emptyState.textContent = emptyText;

    historyCount.hidden = totalCount === 0;
    historyCount.textContent = records.length === totalCount
        ? `${totalCount} ${totalCount === 1 ? "entry" : "entries"}`
        : `${records.length} of ${totalCount} entries`;

    // Display newest records first
    const sortedRecords = [...records].reverse();

    for (const record of sortedRecords) {
        const row = document.createElement("tr");

        const timeCell = document.createElement("td");
        timeCell.textContent = new Date(record.timestamp).toLocaleString();

        const descriptionCell = document.createElement("td");
        descriptionCell.textContent = record.symptom_description;

        const severityCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.dataset.band = severityBand(record.severity);
        badge.textContent = `${record.severity} / 10`;
        severityCell.appendChild(badge);

        row.append(timeCell, descriptionCell, severityCell);
        historyTable.appendChild(row);
    }
}


// ---------- CSV export ----------

// Quote every cell and double any quotes. Cells that a spreadsheet would read as a formula
// (leading = + - @, tab or carriage return) get a leading apostrophe so they stay plain text.
function csvCell(value) {
    let text = String(value ?? "");

    if (/^\s*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) {
        text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
}


function buildCsv(records) {
    const header = [
        "Patient ID",
        "Date and time (local)",
        "Date and time (UTC)",
        "Symptom description",
        "Severity (1-10)"
    ];

    const rows = records.map(record => {
        const date = new Date(record.timestamp);

        return [
            record.patient_id,
            toLocalInputValue(date).replace("T", " "),
            date.toISOString(),
            record.symptom_description,
            record.severity
        ];
    });

    return [header, ...rows]
        .map(row => row.map(csvCell).join(","))
        .join("\r\n") + "\r\n";
}


function exportCsv() {
    if (visibleRecords.length === 0) return;

    // BOM makes Excel read the file as UTF-8
    const blob = new Blob(["﻿" + buildCsv(visibleRecords)], {
        type: "text/csv;charset=utf-8"
    });

    const safeId = String(loadedPatientId).replace(/[^A-Za-z0-9_-]+/g, "_");
    const today = toLocalInputValue(new Date()).slice(0, 10);

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `healthtrack-${safeId}-${today}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    const count = visibleRecords.length;
    showToast(`Exported ${count} ${count === 1 ? "entry" : "entries"} to CSV.`, "success");
}


// ---------- Severity trend chart ----------

function renderChart(records, emptyText) {
    if (severityChart) {
        severityChart.destroy();
        severityChart = null;
    }

    chartCanvas.hidden = true;
    chartEmpty.hidden = false;

    if (records.length === 0) {
        chartEmpty.textContent = emptyText;
        return;
    }

    if (typeof Chart === "undefined") {
        chartEmpty.textContent = "Chart library could not be loaded.";
        return;
    }

    chartCanvas.hidden = false;
    chartEmpty.hidden = true;

    const points = records.map(record => ({
        x: new Date(record.timestamp).getTime(),
        y: record.severity
    }));

    let minX = Math.min(...points.map(point => point.x));
    let maxX = Math.max(...points.map(point => point.x));

    // One record, or several with identical timestamps, would give a zero-width axis.
    // Pad it to a day; otherwise add a little margin so edge points are not clipped.
    if (minX === maxX) {
        minX -= DAY_MS / 2;
        maxX += DAY_MS / 2;
    } else {
        const margin = (maxX - minX) * 0.04;
        minX -= margin;
        maxX += margin;
    }

    const span = maxX - minX;

    // Time of day is only useful on short ranges; add the year on long ones.
    const labelOptions = span <= 2 * DAY_MS
        ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
        : span > 300 * DAY_MS
            ? { month: "short", day: "numeric", year: "numeric" }
            : { month: "short", day: "numeric" };

    const textColor = cssVar("text-muted");
    const gridColor = cssVar("border");

    chartCanvas.setAttribute(
        "aria-label",
        `Line chart of ${records.length} reported severity ${records.length === 1 ? "entry" : "entries"}, ` +
        `from ${formatDateTime(records[0].timestamp)} to ${formatDateTime(records[records.length - 1].timestamp)}`
    );

    severityChart = new Chart(chartCanvas, {
        type: "line",

        data: {
            datasets: [{
                label: "Reported severity",
                data: points,
                borderColor: cssVar("primary"),
                borderWidth: 2,
                pointBackgroundColor: records.map(record => cssVar(severityBand(record.severity))),
                pointBorderColor: cssVar("surface"),
                pointBorderWidth: 1.5,
                pointRadius: 5,
                pointHoverRadius: 7,
                pointHitRadius: 8,
                tension: 0,
                clip: false
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            layout: { padding: { left: 6, right: 10, top: 6 } },

            // Every point under the cursor, so records sharing a timestamp are all listed
            interaction: { mode: "point", intersect: true },

            scales: {
                x: {
                    type: "linear",
                    min: minX,
                    max: maxX,

                    grid: { display: false },
                    border: { color: gridColor },

                    ticks: {
                        color: textColor,
                        maxTicksLimit: 5,
                        maxRotation: 0,
                        callback: value => new Date(value).toLocaleString([], labelOptions)
                    }
                },

                y: {
                    min: 1,
                    max: 10,

                    grid: { color: gridColor },
                    border: { display: false },

                    ticks: {
                        color: textColor,
                        stepSize: 1
                    },

                    title: {
                        display: true,
                        color: textColor,
                        text: "Severity (1–10)"
                    }
                }
            },

            plugins: {
                legend: { display: false },

                tooltip: {
                    callbacks: {
                        title: items => formatDateTime(items[0].parsed.x),

                        label: item => {
                            const record = records[item.dataIndex];

                            return [
                                `Severity ${record.severity} / 10`,
                                truncate(record.symptom_description, 80)
                            ];
                        }
                    }
                }
            }
        }
    });
}


// ---------- Event listeners ----------

symptomForm.addEventListener("change", event => {
    if (event.target.name === "severity") {
        updateSeverityReadout();
    }
});

descriptionInput.addEventListener("input", updateDescriptionCount);

timestampInput.addEventListener("input", updateTimestampHint);

// Stop the picker offering future times (the API rejects them)
timestampInput.addEventListener("focus", () => {
    timestampInput.max = toLocalInputValue(new Date());
});

timestampClearButton.addEventListener("click", () => {
    timestampInput.value = "";
    updateTimestampHint();
});

symptomForm.addEventListener("submit", submitSymptom);

searchInput.addEventListener("input", applyFilters);
fromInput.addEventListener("input", applyFilters);
toInput.addEventListener("input", applyFilters);

filterClearButton.addEventListener("click", () => {
    searchInput.value = "";
    fromInput.value = "";
    toInput.value = "";
    applyFilters();
});

exportButton.addEventListener("click", exportCsv);


patientForm.addEventListener("submit", async event => {
    event.preventDefault();

    setBusy(true);
    loadButton.textContent = "Loading…";

    try {
        const patientId = getPatientId();
        const records = await loadHistory(patientId);

        showToast(
            `${records.length} symptom record(s) loaded for ${patientId}.`,
            records.length ? "success" : "info"
        );

    } catch (error) {
        clearRecords("History could not be loaded.");
        showToast(error.message);

    } finally {
        setBusy(false);
        loadButton.textContent = "Load history";
    }
});


// Changing the patient clears the previous patient's data from view
patientInput.addEventListener("input", () => {
    clearRecords("Load the selected patient's history.");
});


// Initial state
resetSymptomForm();
clearRecords();
applyTheme(document.documentElement.dataset.theme);
