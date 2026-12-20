// Run from the project root: node tests/frontend_logic_check.js
// Loads static/app.js against a stub DOM and checks its pure helpers:
// CSV escaping / formula-injection guard, overview summary, and record filtering.
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

// Any property access or call on a stub element returns another stub.
function stub() {
    return new Proxy(function () {}, {
        get: (_target, prop) => (prop === Symbol.toPrimitive ? () => "5" : stub()),
        apply: () => stub(),
        set: () => true
    });
}

const context = vm.createContext({
    document: { getElementById: stub, documentElement: stub(), createElement: stub, body: stub() },
    getComputedStyle: stub,
    localStorage: {},
    console
});

// No try/catch: the script's own start-up (listeners, first render) must run cleanly
// against the stub DOM, so a real initialization error fails this check.
vm.runInContext(fs.readFileSync("static/app.js", "utf8"), context);

function run(code) {
    return vm.runInContext(code, context);
}

function record(timestamp, description, severity, patientId = "P1") {
    return { patient_id: patientId, timestamp, symptom_description: description, severity };
}

// --- CSV ---
const rows = [
    record("2026-12-20T10:00:00+00:00", 'say "hi", ok\nline2', 4),
    record("2026-12-20T11:00:00+00:00", '=HYPERLINK("x")', 9, "=cmd"),
    record("2026-12-20T12:00:00+00:00", "  +1+1", 2),
    record("2026-12-20T13:00:00+00:00", "@SUM(A1)", 2),
    record("2026-12-20T14:00:00+00:00", "-2+3", 2),
    record("2026-12-20T15:00:00+00:00", "\tTabbed", 2)
];

const csv = run(`buildCsv(${JSON.stringify(rows)})`);

assert(csv.startsWith('"Patient ID"'), "header row");
assert(csv.includes('"say ""hi"", ok\nline2"'), "quotes doubled, commas/newlines kept inside quotes");
assert(csv.includes('"\'=cmd"'), "formula in patient id neutralised");
assert(csv.includes('"\'=HYPERLINK(""x"")"'), "= neutralised");
assert(csv.includes('"\'  +1+1"'), "leading spaces then + neutralised");
assert(csv.includes('"\'@SUM(A1)"'), "@ neutralised");
assert(csv.includes('"\'-2+3"'), "- neutralised");
assert(csv.includes('"\'\tTabbed"'), "leading tab neutralised");
assert(csv.endsWith("\r\n"), "CRLF line endings");

// --- Patient ID (same rule as the API: ^[A-Za-z0-9_-]+$, max 100) ---
const isValidPatientId = run("isValidPatientId");

for (const good of ["P001", "patient_1", "A-b-9", "_", "a".repeat(100)]) {
    assert.strictEqual(isValidPatientId(good), true, `valid: ${good}`);
}

for (const bad of ["", " ", ".", "..", "a/b", "a b", "a.b", "a?b", "a\n", "caf\u00e9", "a".repeat(101)]) {
    assert.strictEqual(isValidPatientId(bad), false, `invalid: ${JSON.stringify(bad)}`);
}

// --- Summary ---
const summarize = run("summarize");
assert.strictEqual(summarize([]), null, "no records: no statistics");

const summary = summarize(JSON.parse(JSON.stringify(rows.slice(0, 3))));
assert.strictEqual(summary.count, 3);
assert.strictEqual(summary.highest, 9);
assert.strictEqual(summary.latest, 2);
assert(Math.abs(summary.average - 5) < 1e-9);

const tie = summarize([
    record("2026-01-01T00:00:00+00:00", "a", 3),
    record("2026-01-01T00:00:00+00:00", "b", 7)
]);
assert.strictEqual(tie.latest, 7, "identical timestamps: later-listed record is latest");

// --- Filters ---
const filterRecords = run("filterRecords");
const data = JSON.parse(JSON.stringify(rows));

assert.strictEqual(filterRecords(data, { query: "hyperlink" }).length, 1);
assert.strictEqual(filterRecords(data, { query: "  SAY " }).length, 1);
assert.strictEqual(filterRecords(data, { from: "2026-12-21" }).length, 0);
assert.strictEqual(filterRecords(data, { to: "2026-12-19" }).length, 0);
assert.strictEqual(filterRecords(data, { from: "2026-12-19", to: "2026-12-21" }).length, 6);
assert.strictEqual(filterRecords(data, { from: "2026-12-21", to: "2026-12-19" }).length, 0);

console.log("frontend logic checks passed");
