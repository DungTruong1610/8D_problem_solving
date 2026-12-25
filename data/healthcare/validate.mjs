// Dataset consistency check. Run from anywhere: npx tsx data/healthcare/validate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import cds from '@sap/cds';
import { computeTimeline, parseInstant } from '../../shared/incident-timeline.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HC = path.join(ROOT, 'data/healthcare');
const DB = path.join(ROOT, 'db/data');
const SAMPLES = path.join(ROOT, 'app/8D_hackathon_ui/public/samples');
// The parser `cds deploy` uses, so what passes here is what gets loaded.
const csvParser = createRequire(import.meta.url)(path.join(ROOT, 'node_modules/@sap/cds/lib/compile/etc/csv.js'));

const errors = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const readJson = (file) => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { errors.push(`${file}: ${e.message}`); return null; }
};
const jsonDir = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => [f, readJson(path.join(dir, f))]).filter(([, v]) => v);

// ── CSV against the CDS model ────────────────────────────────────────────────
const model = cds.compile.for.nodejs(await cds.load(path.join(ROOT, 'db/schema'))); // adds foreign keys like incident_ID
const EXPECTED = ['Hospitals', 'Departments', 'MedicalEquipment', 'Incidents', 'IncidentSources', 'IncidentObservations',
    'IncidentChecks', 'EquipmentCheckRecords', 'RiskRegister', 'NumberRanges'];
const found = fs.readdirSync(DB).filter((f) => f.startsWith('cnma.proresolve-')).map((f) => f.slice(16, -4));
ok(same([...found].sort(), [...EXPECTED].sort()), `db/data tables differ from the expected set: ${found.join(', ')}`);

const table = {};
for (const name of EXPECTED) {
    const [header, ...rows] = csvParser.parse(fs.readFileSync(path.join(DB, `cnma.proresolve-${name}.csv`), 'utf8'));
    const elements = model.definitions[`cnma.proresolve.${name}`]?.elements ?? {};
    for (const column of header) ok(column in elements, `${name}.csv: column '${column}' is not a CDS element`);
    rows.forEach((r, i) => ok(r.length <= header.length, `${name}.csv row ${i + 2}: too many columns`));
    table[name] = rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] === undefined || r[i] === '' ? null : r[i]])));
    const keys = [];
    for (const column in elements) if (elements[column].key) keys.push(column);
    ok(new Set(table[name].map((r) => keys.map((k) => r[k]).join('|'))).size === rows.length, `${name}.csv: duplicate or missing key`);
}

const index = (rows, key) => new Map(rows.map((r) => [r[key], r]));
const departments = index(table.Departments, 'departmentId');
const hospitals = index(table.Hospitals, 'hospitalId');
const equipment = index(table.MedicalEquipment, 'equipmentId');
const risks = index(table.RiskRegister, 'riskId');
for (const d of table.Departments) ok(hospitals.has(d.hospitalId), `department ${d.departmentId}: unknown hospital`);
for (const e of table.MedicalEquipment) ok(departments.has(e.departmentId), `equipment ${e.equipmentId}: unknown department`);
for (const r of table.RiskRegister) ok(!r.departmentId || departments.has(r.departmentId), `risk ${r.riskId}: unknown department`);
ok(table.Departments.length >= 6 && table.Departments.length <= 7, 'expected 6-7 departments');
ok(equipment.size >= 20 && equipment.size <= 28, 'expected 20-28 equipment items');
ok(table.Hospitals.length === 1, 'expected 1 hospital');
ok(table.Incidents.length >= 10 && table.Incidents.length <= 14, 'expected 10-14 current incidents');

// ── Shared payload rules ─────────────────────────────────────────────────────
const ANSWERS = ['causesIshikawa', 'fiveWhyChain', 'actions', 'teamAssignments', 'isIsNot', 'lessonsLearned', 'riskLink'];
const ROLE = /^(KTV|Kỹ sư|Chuyên viên|Trưởng|Phó|Điều dưỡng|Kỹ thuật viên|Nhân viên)/;
const clock = (v) => new Date(parseInstant(v) + 7 * 3600_000).toISOString().slice(11, 16);

function checkRow(where, k) {
    const { reading, uom, lowerLimit: lo, upperLimit: hi, result } = k;
    ok(['Pass', 'Fail', '', null].includes(result), `${where}: bad result '${result}'`);
    if (uom) {
        ok(/^-?\d+([.,]\d+)?$/.test(reading), `${where}: reading '${reading}' must be a bare number when uom is set`);
    }
    ok(!/\d\s*(bar|V|°C|%|µS\/cm|µL|g|phút|giây|vòng\/phút|mm|mS\/cm)$/.test(reading ?? ''), `${where}: unit inside reading '${reading}'`);
    const n = Number(reading);
    if (uom && result && Number.isFinite(n)) {
        const inside = (lo === null || n >= lo) && (hi === null || n <= hi);
        ok((result === 'Pass') === inside, `${where}: ${reading} ${uom} contradicts result ${result}`);
    }
}

function checkPayload(where, p, { strict = true } = {}) {
    ok(p.schemaVersion === 'hc-1' && p.incidentId && p.symptomShortText, `${where}: missing schemaVersion/incidentId/symptom`);
    const eq = equipment.get(p.equipment?.equipmentId);
    if (strict) {
        ok(eq, `${where}: unknown equipment ${p.equipment?.equipmentId}`);
        ok(eq && eq.departmentId === p.department?.departmentId && eq.equipmentClass === p.equipment.equipmentClass
            && eq.name === p.equipment.name && eq.model === p.equipment.model, `${where}: equipment block differs from master data`);
        ok(departments.get(p.department?.departmentId)?.name === p.department?.name, `${where}: department name differs`);
        ok(hospitals.has(p.hospital?.hospitalId), `${where}: unknown hospital`);
    }
    const sources = index(p.sources ?? [], 'sourceId');
    ok(sources.size === (p.sources ?? []).length, `${where}: duplicate sourceId`);
    ok(new Set((p.observations ?? []).map((o) => o.observationId)).size === (p.observations ?? []).length, `${where}: duplicate observationId`);
    for (const o of p.observations ?? []) {
        const source = sources.get(o.sourceId);
        ok(source, `${where}/${o.observationId}: unknown source ${o.sourceId}`);
        if (!strict || !source) continue;
        const line = source.text.split('\n')[Number(o.locator?.match(/\d+/)?.[0]) - 1] ?? '';
        const needle = o.field === 'equipmentId' ? o.value : clock(o.value);
        ok(line.includes(needle), `${where}/${o.observationId}: ${o.locator} does not contain '${needle}'`);
        if (o.field === 'equipmentId') ok(o.value === p.equipment.equipmentId, `${where}/${o.observationId}: equipment id differs`);
        else ok(parseInstant(o.value) !== null, `${where}/${o.observationId}: invalid time`);
    }
    for (const [i, k] of (p.checks ?? []).entries()) checkRow(`${where}/check#${i + 1}`, k);
    for (const name of [p.responsibility?.reportedBy, p.responsibility?.coordinator, p.responsibility?.departmentRep,
        ...(p.teamAssignments ?? []).map((m) => m.partnerName)]) {
        if (name) ok(ROLE.test(name), `${where}: '${name}' is not a role name`);
    }
    return computeTimeline(p.observations);
}

const noAnswers = (where, p) => {
    for (const key of ANSWERS) ok(p[key] === undefined || p[key] === null, `${where}: open incident carries '${key}'`);
    for (const s of p.sources) ok(!/nguyên nhân|root cause/i.test(s.text), `${where}/${s.sourceId}: source text states a cause`);
};

// ── Library ──────────────────────────────────────────────────────────────────
const library = jsonDir(path.join(HC, 'library'));
ok(library.length >= 32 && library.length <= 40, `library has ${library.length} cases, expected 32-40`);
const ids = new Set(table.Incidents.map((i) => i.incidentId));
for (const [file, p] of library) {
    const t = checkPayload(file, p);
    ok(file === `${p.incidentId}.json`, `${file}: name differs from incidentId`);
    ok(!ids.has(p.incidentId), `${file}: incidentId used twice`);
    ids.add(p.incidentId);
    ok(p.recordStatus === 'Closed' && p.completionDate >= p.foundDate, `${file}: not closed or completion before found`);
    ok(!t.conflicts.length && t.downtimeMinutes !== null && !t.warnings.length, `${file}: timeline not clean (${t.downtimeReason} ${t.warnings})`);
    ok(p.causesIshikawa.filter((c) => c.isRootCause === true).length === 1, `${file}: needs exactly one root cause`);
    ok(new Set(p.causesIshikawa.map((c) => c.category)).size === p.causesIshikawa.length, `${file}: repeated Ishikawa category`);
    for (const c of p.causesIshikawa) {
        ok(['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'].includes(c.category), `${file}: category ${c.category}`);
        ok(p.sources.some((s) => s.sourceId === c.source), `${file}: cause cites unknown source`);
    }
    p.fiveWhyChain.forEach((w, i) => {
        ok(w.stepNo === i + 1, `${file}: why steps not consecutive`);
        const source = w.evidenceCitation.match(/^sources\.(S\d+)$/)?.[1];
        const row = Number(w.evidenceCitation.match(/^checks#(\d+)$/)?.[1]);
        ok((source && p.sources.some((s) => s.sourceId === source)) || (row >= 1 && row <= p.checks.length), `${file}: citation ${w.evidenceCitation}`);
    });
    ok(p.fiveWhyChain.at(-1).question.includes('(nguyên nhân gốc)'), `${file}: last why is not marked`);
    for (const type of ['Containment', 'Corrective', 'Preventive']) ok(p.actions.some((a) => a.actionType === type), `${file}: no ${type} action`);
    ok(p.teamAssignments.filter((m) => m.partnerRole === '8D Team Leader').length === 1, `${file}: needs one team leader`);
    ok(!p.riskLink || risks.has(p.riskLink.riskId), `${file}: unknown risk ${p.riskLink?.riskId}`);
}

// ── db/data incidents ────────────────────────────────────────────────────────
const utcEqual = (a, b) => (a === null || b === null ? a === b : Date.parse(a) === parseInstant(b));
const byIncident = (name, ID) => table[name].filter((r) => r.incident_ID === ID);
const incidentKeys = new Set(table.Incidents.map((i) => i.ID));
for (const name of ['IncidentSources', 'IncidentObservations', 'IncidentChecks']) {
    for (const r of table[name]) ok(incidentKeys.has(r.incident_ID), `${name} ${r.ID}: unknown incident_ID`);
}
for (const i of table.Incidents) {
    const sources = byIncident('IncidentSources', i.ID);
    const observations = byIncident('IncidentObservations', i.ID);
    const t = computeTimeline(observations);
    for (const f of ['stoppedAt', 'detectedAt', 'reportedAt', 'restoredAt']) {
        ok(utcEqual(i[f], t.fields[f].value), `${i.incidentId}: ${f}=${i[f]} but observations give ${t.fields[f].value}`);
    }
    ok((i.downtimeMinutes === null ? null : Number(i.downtimeMinutes)) === t.downtimeMinutes, `${i.incidentId}: downtimeMinutes differs`);
    const eq = equipment.get(i.equipmentId);
    ok(eq && eq.departmentId === i.departmentId && eq.name === i.equipmentName && eq.equipmentClass === i.equipmentClass, `${i.incidentId}: equipment mismatch`);
    ok(departments.get(i.departmentId)?.name === i.departmentName && hospitals.has(i.hospitalId), `${i.incidentId}: department/hospital mismatch`);
    ok(['Open', 'InProcess', 'Completed'].includes(i.status), `${i.incidentId}: status ${i.status}`);
    ok((i.status === 'Completed') === (i.completionDate !== null), `${i.incidentId}: completionDate does not match status`);
    for (const o of observations) {
        const s = sources.find((x) => x.sourceId === o.sourceId);
        ok(s, `${i.incidentId}/${o.observationId}: unknown source`);
        const line = s?.text.split('\n')[Number(o.locator.match(/\d+/)[0]) - 1] ?? '';
        ok(line.includes(o.field === 'equipmentId' ? o.value : clock(o.value)), `${i.incidentId}/${o.observationId}: locator does not match`);
    }
    for (const s of sources) ok(!/nguyên nhân|root cause/i.test(s.text), `${i.incidentId}/${s.sourceId}: source text states a cause`);
    for (const k of byIncident('IncidentChecks', i.ID)) {
        checkRow(`${i.incidentId}/${k.checkItem}`, {
            ...k, lowerLimit: k.lowerLimit === null ? null : Number(k.lowerLimit), upperLimit: k.upperLimit === null ? null : Number(k.upperLimit),
        });
        ok(k.equipmentId === i.equipmentId, `${i.incidentId}: check on another equipment`);
    }
}
ok(new Set(table.Incidents.map((i) => i.status)).size === 3, 'db incidents should cover Open, InProcess, Completed');

for (const r of table.EquipmentCheckRecords) {
    const eq = equipment.get(r.equipmentId);
    ok(eq && eq.departmentId === r.departmentId && eq.equipmentClass === r.equipmentClass, `${r.recordId}: equipment mismatch`);
    ok(/^-?\d+(\.\d+)?$/.test(r.reading) && r.uom, `${r.recordId}: reading/uom`);
}
const range = index(table.NumberRanges, 'object');
ok(Number(range.get('INCIDENT')?.currentValue) >= Math.max(...table.Incidents.map((i) => Number(i.incidentId.slice(-4)))), 'INCIDENT range behind');
ok(Number(range.get('CHECKREC')?.currentValue) >= table.EquipmentCheckRecords.length, 'CHECKREC range behind');

// ── Demo cases ───────────────────────────────────────────────────────────────
const demo = {};
for (const [letter, id] of [['a', 'INC-2026-0001'], ['b', 'INC-2026-0002'], ['c', 'INC-2026-0003']]) {
    const file = `demo-${letter}.json`;
    const p = readJson(path.join(HC, 'demo', file));
    demo[letter] = { p, t: checkPayload(file, p) };
    noAnswers(file, p);
    const row = table.Incidents.find((i) => i.incidentId === id);
    ok(p.incidentId === id && row?.status === 'Open', `${file}: must be ${id} and Open in db/data`);
    if (!row) continue;
    ok(row.symptomShortText === p.symptomShortText && row.equipmentId === p.equipment.equipmentId && row.foundDate === p.foundDate, `${file}: header differs from CSV`);
    const pick = (list, keys) => list.map((x) => keys.map((k) => (x[k] === null || x[k] === undefined ? null : String(x[k]))));
    for (const [name, list, keys] of [
        ['IncidentSources', p.sources, ['sourceId', 'kind', 'title', 'text', 'origin']],
        ['IncidentObservations', p.observations, ['observationId', 'sourceId', 'field', 'value', 'locator', 'status']],
        ['IncidentChecks', p.checks, ['checkItem', 'reading', 'uom', 'result']],
    ]) ok(same(pick(byIncident(name, row.ID), keys), pick(list, keys)), `${file}: ${name} differ from CSV`);
}
ok(demo.a.t.downtimeMinutes === 42, 'demo A must be 42 minutes');
ok(same(demo.b.t.conflicts, ['stoppedAt']) && demo.b.t.downtimeMinutes === null, 'demo B must have a stop-time conflict');
ok(demo.c.t.downtimeReason === 'missing-restore' && !demo.c.p.checks.length && !demo.c.p.sources.some((s) => s.kind === 'device-log'), 'demo C must lack restore time and cause evidence');
ok(library.some(([, p]) => p.errorCode === demo.a.p.errorCode && p.equipment.equipmentClass === demo.a.p.equipment.equipmentClass), 'demo A has no precedent');
ok(!library.some(([, p]) => p.equipment.equipmentClass === demo.c.p.equipment.equipmentClass || p.department.departmentId === demo.c.p.department.departmentId
    || p.incidentType.code === demo.c.p.incidentType.code || p.errorCode === demo.c.p.errorCode), 'demo C must have no precedent in the library');

// ── Fixtures and samples ─────────────────────────────────────────────────────
const FIXTURES = ['valid', 'dirty-data', 'missing-evidence', 'conflicting-evidence', 'no-precedent', 'repeated-incident',
    'wrong-equipment-id', 'invalid-timestamp', 'duplicate-incident', 'incomplete-corrective-action', 'reopened-case'];
const fixtures = jsonDir(path.join(HC, 'fixtures'));
ok(same(fixtures.map(([f]) => f.slice(0, -5)).sort(), [...FIXTURES].sort()), 'fixture set differs');
for (const [file, p] of fixtures) {
    const e = p.$expect;
    ok(e?.description, `${file}: missing $expect.description`);
    const t = checkPayload(file, p, { strict: false });
    for (const key of ['downtimeMinutes', 'downtimeReason', 'conflicts']) {
        if (key in (e ?? {})) ok(same(t[key], e[key]), `${file}: ${key} is ${JSON.stringify(t[key])}, expected ${JSON.stringify(e[key])}`);
    }
    for (const id of e?.precedentIds ?? []) ok(ids.has(id), `${file}: unknown precedent ${id}`);
}

const samples = readJson(path.join(SAMPLES, 'index.json'));
ok(samples.length >= 4 && samples.length <= 7, 'expected the three demos and at least one more sample');
for (const s of samples) {
    const p = readJson(path.join(SAMPLES, s.file));
    if (!p) continue;
    // Importing only creates new incidents, so a public sample names no recorded one.
    ok(p.incidentId === '', `${s.file}: incidentId must be blank`);
    checkPayload(s.file, { ...p, incidentId: '(mới)' });
    ok(s.label && s.symptom === p.symptomShortText && s.equipment === p.equipment.equipmentId
        && s.department === p.department.name && s.investigated === Boolean(p.causesIshikawa?.length), `${s.file}: index entry differs`);
    if (!s.investigated) noAnswers(s.file, p);
    const source = path.join(HC, 'demo', s.file);
    if (fs.existsSync(source)) ok(same({ ...p, incidentId: readJson(source).incidentId }, readJson(source)), `${s.file}: differs from data/healthcare/demo`);
}

const investigations = readJson(path.join(HC, 'investigations.json'));
for (const x of investigations) {
    const row = table.Incidents.find((i) => i.incidentId === x.incidentId);
    ok(row && row.status !== 'Completed', `investigations: ${x.incidentId} missing or completed`);
}
ok(investigations.some((x) => x.dueDate === null) && investigations.some((x) => x.dueDate && x.dueDate < '2026-12-26')
    && investigations.some((x) => x.dueDate >= '2026-12-26'), 'investigations need no-due, overdue and future examples');

// ── SOP ──────────────────────────────────────────────────────────────────────
const sops = fs.readdirSync(path.join(HC, 'sop')).filter((f) => f.endsWith('.md'));
ok(sops.length === 5, 'expected 5 procedures');
for (const f of sops) ok(/^## 1\. /m.test(fs.readFileSync(path.join(HC, 'sop', f), 'utf8')), `${f}: no numbered sections`);

// ── No manufacturing vocabulary ──────────────────────────────────────────────
const BANNED = new RegExp('(?<![\\p{L}\\p{N}])(plants?|materials?|lots?|suppliers?|copq|fmea|burr|flange|milling|welding|machining|batch(es)?|'
    + 'work ?cent(er|re)s?|manufactur\\w*|customers?|scrap|rework|ppap|sap|qmart|nhà máy|phân xưởng|phế phẩm|khách hàng)(?![\\p{L}\\p{N}])', 'iu');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const scanned = [...walk(HC), ...walk(SAMPLES), ...EXPECTED.map((n) => path.join(DB, `cnma.proresolve-${n}.csv`))]
    .filter((f) => /\.(json|csv|md)$/.test(f));
for (const f of scanned) {
    // 'Material' is the Ishikawa category key fixed by the contract.
    const hit = fs.readFileSync(f, 'utf8').replace(/"category": "Material"/g, '').match(BANNED);
    ok(!hit, `${path.relative(ROOT, f)}: manufacturing word '${hit?.[0]}'`);
}
ok(!fs.existsSync(path.join(ROOT, 'mock-data')), 'mock-data/ still exists');

const counts = {
    library: library.length, rootCauses: library.reduce((m, [, p]) => {
        const c = p.causesIshikawa.find((x) => x.isRootCause).category;
        return { ...m, [c]: (m[c] ?? 0) + 1 };
    }, {}),
    ...Object.fromEntries(EXPECTED.map((n) => [n, table[n].length])),
    fixtures: fixtures.length, samples: samples.length, sop: sops.length, filesScanned: scanned.length,
};
process.stdout.write(`${JSON.stringify(counts)}\n`);
if (errors.length) {
    process.stderr.write(`FAIL (${errors.length})\n${errors.join('\n')}\n`);
    process.exit(1);
}
process.stdout.write('PASS\n');
