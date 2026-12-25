// End-to-end check of the three demo scenarios against a RUNNING backend on a
// FRESH database (`npm run deploy:sqlite`, then start the server).
//   node scripts/e2e-healthcare.mjs [baseUrl]
import { readFileSync } from 'node:fs';
import { request } from 'node:http';

const BASE = process.argv[2] || 'http://127.0.0.1:4018';
const SRV = `${BASE}/api/cnma/EIGHTD_SRV`;

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
    if (ok) passes++; else failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${String(detail).slice(0, 400)}`}`);
}

const auth = (user) => (user ? { Authorization: `Basic ${Buffer.from(`${user}:demo`).toString('base64')}` } : {});

async function call(user, method, path, body, headers = {}) {
    const res = await fetch(path.startsWith('http') ? path : `${SRV}/${path}`, {
        method,
        headers: { ...auth(user), ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON answer */ }
    return { status: res.status, json, text, headers: res.headers, error: json?.error?.message ?? (res.ok ? '' : text) };
}

/** A PDF upload that announces more bytes than it ever sends. */
function stalledUpload(evidenceId) {
    const req = request(`${SRV}/TaskEvidences(${evidenceId})/content`, {
        method: 'PUT', headers: { ...auth('engineer'), 'Content-Type': 'application/pdf', 'Content-Length': 100000 },
    });
    req.on('error', () => { /* destroyed on purpose */ });
    req.write('%PDF-1.4\n');
    return req;
}

const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const action = async (user, name, body) => {
    const r = await call(user, 'POST', name, body);
    return { ...r, value: parse(r.json?.value) };
};
const func = async (user, name, args) => {
    const q = Object.entries(args ?? {}).map(([k, v]) => `${k}='${encodeURIComponent(v)}'`).join(',');
    const r = await call(user, 'GET', `${name}(${q})`);
    return { ...r, value: parse(r.json?.value) };
};
const rows = async (user, path) => (await call(user, 'GET', path)).json?.value ?? [];

async function report(id) {
    const r = await call('quality', 'GET', `Reports(${id})?$expand=disciplines`);
    return r.json;
}
const step = (rep, code) => rep.disciplines.find((d) => d.code === code);

async function open(incidentId, extra = {}) {
    const [incident] = await rows('engineer', `Incidents?$filter=incidentId eq '${incidentId}'`);
    check(`${incidentId}: seeded incident is readable`, !!incident);
    const started = await action('engineer', 'startEightD', {
        incidentKey: incident.ID, title: '', dueDate: '', coordinator: 'Kỹ sư thiết bị 1', ...extra,
    });
    check(`${incidentId}: startEightD`, started.status === 200, started.error);
    const id = started.json?.value;
    let rep;
    for (let i = 0; i < 90; i++) {
        rep = await report(id);
        if (rep.status !== 'Analyzing' && rep.status !== 'Draft') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    check(`${incidentId}: analysis finished`, rep.status === 'Analyzed', `${rep.status} ${rep.errorMessage ?? ''}`);
    check(`${incidentId}: provider is labelled mock`, rep.aiProvider === 'mock', rep.aiProvider);
    check(`${incidentId}: eight disciplines`, rep.disciplines.length === 8, rep.disciplines.length);
    return { id, rep, incident };
}

const nameTeam = async (rep) => {
    await start(rep, 'D1');
    return save(rep, 'D1', 'team.assignedRoster', [{
        partnerId: 'U-1', partnerName: 'Kỹ sư thiết bị 1', functionTitle: 'Kỹ sư thiết bị y tế', partnerRole: '8D Team Leader',
    }]);
};

async function approve(user, rep, code) {
    const d = step(rep, code);
    await action('engineer', 'setDisciplineWorkState', { disciplineID: d.ID, workState: 'InProgress' });
    return action(user, 'reviewDiscipline', { disciplineID: d.ID, decision: 'approve', note: '' });
}
const save = (rep, code, fieldKey, value, user = 'engineer') =>
    action(user, 'saveDisciplineField', { disciplineID: step(rep, code).ID, fieldKey, valueJson: JSON.stringify(value) });
const start = (rep, code) => action('engineer', 'setDisciplineWorkState', { disciplineID: step(rep, code).ID, workState: 'InProgress' });

const task = (id, name, extra = {}) => ({
    id, name, assignee: 'Kỹ sư thiết bị 1', status: 'Done', plannedEndDate: '2026-12-31',
    published: true, evidenceRequired: false, note: 'Đã thực hiện (dữ liệu giả lập)', ...extra,
});

const blocking = (stops) => (Array.isArray(stops) ? stops : stops?.stops ?? []).filter((s) => s.blocking && !s.resolved && !s.resolution);

async function security() {
    const anon = await call(null, 'GET', 'Reports?$top=1');
    check('security: anonymous request is 401', anon.status === 401, anon.status);
    const harness = await call(null, 'GET', `${BASE}/api/verify/sprint1`);
    check('security: old judge harness is gone', harness.status === 404, harness.status);
    const cors = await call(null, 'GET', `${BASE}/health`, undefined, { Origin: 'https://evil.example' });
    check('security: unknown origin gets no CORS grant', !cors.headers.get('access-control-allow-origin'), cors.headers.get('access-control-allow-origin'));
    const me = await func('quality', 'getCurrentUser');
    check('security: getCurrentUser returns the role', me.value?.roles?.includes('Quality'), me.text);
}

async function demoA() {
    const { id, rep } = await open('INC-2026-0001', { dueDate: '2027-01-08' });
    const tl = (await func('engineer', 'getCaseTimeline', { reportID: id })).value;
    check('A: downtime is 42 minutes', tl?.timeline?.downtimeMinutes === 42 && rep.downtimeMinutes === 42, `${tl?.timeline?.downtimeMinutes} / ${rep.downtimeMinutes}`);
    check('A: every observation points at a source', tl?.observations?.every((o) => tl.sources.some((s) => s.sourceId === o.sourceId)), '');
    const prec = (await func('quality', 'findPrecedents', { reportID: id })).value;
    const ids = (prec?.union ?? []).map((p) => p.incidentId);
    check('A: precedents found, current case excluded', ids.length > 0 && !ids.includes('INC-2026-0001'), JSON.stringify(ids) + (prec?.byStep?.D4?.reason ?? ''));

    const reporterTry = await approve('reporter', rep, 'D1');
    check('A: Reporter cannot approve', reporterTry.status === 403, reporterTry.status);
    const engineerTry = await approve('engineer', rep, 'D1');
    check('A: Engineer cannot approve', engineerTry.status === 403, engineerTry.status);

    const early = await approve('quality', rep, 'D4');
    check('A: D4 cannot be approved before D3', early.status >= 400, early.status);

    const unnamed = await approve('quality', rep, 'D1');
    check('A: D1 needs a named team leader', unnamed.status === 400, `${unnamed.status} ${unnamed.error}`);
    check('A: save D1 team', (await nameTeam(rep)).status === 200);
    for (const code of ['D1', 'D2']) {
        const r = await approve('quality', rep, code);
        check(`A: approve ${code}`, r.status === 200, r.error);
    }
    await start(rep, 'D3');
    let r = await save(rep, 'D3', 'containment.assignedActions', [task('c1', 'Chuyển mẫu sang máy dự phòng theo quy trình')]);
    check('A: save D3 task', r.status === 200, r.error);
    r = await approve('quality', rep, 'D3');
    check('A: approve D3', r.status === 200, r.error);

    await start(rep, 'D4');
    r = await save(rep, 'D4', 'confirmedRootCategory', 'Method');
    check('A: person marks the root cause', r.status === 200, r.error);
    r = await approve('quality', rep, 'D4');
    check('A: approve D4', r.status === 200, r.error);

    await start(rep, 'D5');
    const corrective = [task('k1', 'Bổ sung hạng mục kiểm tra bộ lọc vào bảo trì định kỳ', {
        status: 'Open', evidenceRequired: true, priority: 'High', successCriteria: 'Áp suất 1.2–1.6 bar trong 30 ngày',
    })];
    const typed = await save(rep, 'D5', 'corrective.assignedActions', [{ ...corrective[0], attachments: [{ id: 'fake', fileName: 'gia.pdf' }] }]);
    const forgedTask = JSON.parse(step(await report(id), 'D5').resultJson).corrective.assignedActions[0];
    check('A: typed attachments are not evidence', typed.status === 200 && !forgedTask.attachments, `${typed.status} ${typed.error} ${JSON.stringify(forgedTask)}`);
    r = await save(rep, 'D5', 'corrective.assignedActions', corrective);
    check('A: save D5 task', r.status === 200, r.error);
    r = await approve('quality', rep, 'D5');
    check('A: approve D5', r.status === 200, r.error);

    await start(rep, 'D6');
    r = await approve('quality', rep, 'D6');
    check('A: D6 blocked while the task is open and has no evidence', r.status === 400, `${r.status} ${r.error}`);

    const created = await call('engineer', 'POST', 'TaskEvidences', {
        reportID: id, disciplineCode: 'D5', taskId: 'k1', fileName: 'bien-ban.pdf', fileSize: 40, mediaType: 'application/pdf',
    });
    check('A: evidence record', created.status === 201, created.error);
    const put = (evidenceId, bytes) => call('engineer', 'PUT', `TaskEvidences(${evidenceId})/content`, bytes, { 'Content-Type': 'application/pdf' });
    const taskState = async () => JSON.parse(step(await report(id), 'D5').resultJson).corrective.assignedActions[0].status;
    const stalled = stalledUpload(created.json?.ID);
    await new Promise((r) => setTimeout(r, 1500));
    const started = Date.now();
    const other = await fetch(`${SRV}/Reports?$top=1`, { headers: auth('quality'), signal: AbortSignal.timeout(8000) }).catch((e) => e);
    check('A: a stalled upload does not block other readers', other.status === 200, `${other.status ?? other.name} after ${Date.now() - started} ms`);
    stalled.destroy();
    const notPdf = await put(created.json?.ID, Buffer.from('MZ not a pdf'));
    check('A: a file that is not a PDF is refused', notPdf.status === 400, `${notPdf.status} ${notPdf.error}`);
    check('A: a refused file does not complete the task', (await taskState()) === 'Open', await taskState());
    const upload = await call('engineer', 'PUT', `TaskEvidences(${created.json?.ID})/content`,
        Buffer.from('%PDF-1.4\n% synthetic evidence\n%%EOF\n'), { 'Content-Type': 'application/pdf' });
    check('A: evidence upload', upload.status < 300, upload.error);
    check('A: the uploaded file completes the open task', (await taskState()) === 'Done', await taskState());
    const replaced = await put(created.json?.ID, Buffer.from('%PDF-1.4\nreplaced\n'));
    check('A: uploaded evidence cannot be replaced', replaced.status === 409, `${replaced.status} ${replaced.error}`);
    const evidence = (fileName, fileSize, extra = {}) => call('engineer', 'POST', 'TaskEvidences', {
        reportID: id, disciplineCode: 'D5', taskId: 'k1', fileName, fileSize, mediaType: 'application/pdf', ...extra,
    });
    const inline = await evidence('x.pdf', 4, { content: 'JVBERg==' });
    check('A: evidence cannot be smuggled into the create call', inline.status === 400, `${inline.status} ${inline.error}`);
    const big = await evidence('lon.pdf', 2_000_000);
    const bigUpload = await put(big.json?.ID, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2_000_000, 32)]));
    check('A: a 2 MB evidence file uploads', bigUpload.status < 300, `${bigUpload.status} ${bigUpload.error}`);
    r = await save(await report(id), 'D5', 'corrective.assignedActions', [{ ...corrective[0], status: 'Done' }]);
    check('A: D5 task marked done', r.status === 200, r.error);
    const kept = JSON.parse(step(await report(id), 'D5').resultJson).corrective.assignedActions[0];
    check('A: priority and success criterion survive the save', kept.priority === 'High' && !!kept.successCriteria, JSON.stringify(kept));

    r = await approve('quality', rep, 'D6');
    check('A: D6 still blocked without an effectiveness verdict', r.status === 400, `${r.status} ${r.error}`);
    r = await action('quality', 'recordEffectiveness', {
        disciplineID: step(rep, 'D6').ID, result: 'effective', criteria: 'Áp suất trong giới hạn', note: 'Theo dõi giả lập 30 ngày',
    });
    check('A: record effectiveness', r.status === 200, r.error);
    r = await approve('quality', rep, 'D6');
    check('A: approve D6', r.status === 200, r.error);

    r = await save(rep, 'D5', 'corrective.assignedActions', [{ ...corrective[0], status: 'Done', name: 'Việc khác' }]);
    check('A: an approved D5 task cannot be rewritten after D6', r.status === 409, `${r.status} ${r.error}`);
    const removed = await call('engineer', 'DELETE', `TaskEvidences(${created.json?.ID})`);
    check('A: D5 evidence cannot be deleted after D6', removed.status === 409, `${removed.status} ${removed.error}`);
    r = await save(rep, 'D3', 'containment.assignedActions', [task('c1', 'Kế hoạch bị sửa sau duyệt')]);
    check('A: an approved task plan cannot be rewritten', r.status === 409, `${r.status} ${r.error}`);
    for (const value of [null, 'xoa']) {
        r = await save(rep, 'D5', 'corrective.assignedActions', value);
        check(`A: approved D5 tasks cannot be wiped with ${JSON.stringify(value)}`, r.status === 400, `${r.status} ${r.error}`);
    }
    r = await action('engineer', 'reanalyze', { reportID: id });
    check('A: a rerun cannot wipe approvals', r.status === 409, `${r.status} ${r.error}`);
    r = await action('engineer', 'reanalyzeDownstream', { reportID: id, fromStep: 'D4' });
    check('A: a downstream rerun cannot wipe approvals', r.status === 409, `${r.status} ${r.error}`);

    r = await approve('manager', rep, 'D8');
    check('A: D8 blocked before D7', r.status >= 400, r.status);

    await start(rep, 'D7');
    r = await save(rep, 'D7', 'preventive.assignedActions', [task('p1', 'Rà soát hạng mục bảo trì cho các máy cùng loại')]);
    check('A: save D7 task', r.status === 200, r.error);
    const asText = await save(rep, 'D7', 'preventive.maintenancePlan', JSON.stringify({ proposals: [{ id: 'm1', status: 'Approved' }] }));
    check('A: a plan sent as text is refused', asText.status === 400, `${asText.status} ${asText.error}`);
    const forgedPlan = await save(rep, 'D7', 'preventive.maintenancePlan', { proposals: [{ id: 'm1', status: 'Approved', decidedBy: 'manager' }] });
    const proposal = JSON.parse(step(await report(id), 'D7').resultJson).preventive?.maintenancePlan?.proposals?.[0];
    check('A: a saved preview cannot approve a proposal', forgedPlan.status === 200 && proposal?.status === 'Proposed' && !proposal?.decidedBy, `${forgedPlan.status} ${forgedPlan.error} ${JSON.stringify(proposal)}`);
    r = await approve('quality', rep, 'D7');
    check('A: approve D7', r.status === 200, r.error);

    await start(rep, 'D8');
    r = await approve('quality', rep, 'D8');
    check('A: Quality cannot close (Manager only)', r.status === 403, r.status);
    r = await approve('manager', rep, 'D8');
    check('A: Manager closes the record', r.status === 200, r.error);
    const closed = await report(id);
    check('A: report is Closed with closedAt', closed.status === 'Closed' && !!closed.closedAt, `${closed.status} ${closed.closedAt}`);
    const incidentOf = async () => (await rows('quality', "Incidents?$filter=incidentId eq 'INC-2026-0001'"))[0];
    let incident = await incidentOf();
    check('A: the incident is Completed too', incident.status === 'Completed' && !!incident.completionDate, `${incident.status} ${incident.completionDate}`);
    r = await approve('manager', rep, 'D8');
    check('A: D8 cannot be approved twice (closing date stays)', r.status === 409 && (await report(id)).closedAt === closed.closedAt, `${r.status} ${r.error}`);
    const rewrite = await call('reporter', 'PATCH', `Incidents(${incident.ID})`, { symptomShortText: 'sửa sau khi đóng', observations: [] });
    check('A: a completed incident cannot be rewritten', rewrite.status === 409, `${rewrite.status} ${rewrite.error}`);

    const trail = (await func('quality', 'getReviewTrail', { reportID: id })).value;
    check('A: audit trail recorded the approvals', JSON.stringify(trail).length > 500, JSON.stringify(trail));
    let lib = await rows('quality', "HistoricalCases?$filter=incidentId eq 'INC-2026-0001'");
    check('A: closed case written to the knowledge base once', lib.length === 1, lib.length);
    check('A: library keeps the person-marked cause', lib[0]?.rootCauseCategory === 'Method', lib[0]?.rootCauseCategory);
    const patched = await call('quality', 'PATCH', `HistoricalCases(${lib[0]?.ID})`, { rootCauseCategory: 'Machine' });
    check('A: library cases cannot be edited', patched.status === 403 || patched.status === 405, `${patched.status} ${patched.error}`);

    const again = await action('engineer', 'startEightD', {
        incidentKey: (await rows('engineer', "Incidents?$filter=incidentId eq 'INC-2026-0001'"))[0].ID, title: '', dueDate: '', coordinator: '',
    });
    check('A: a second investigation of one incident is refused', again.status === 409, `${again.status} ${again.error}`);

    const reopen = (user, code) => action(user, 'reviewDiscipline', { disciplineID: step(rep, code).ID, decision: 'reopen', note: 'Kiểm tra lại (giả lập)' });
    r = await reopen('quality', 'D4');
    check('A: a closed record cannot be edited before D8 is reopened', r.status >= 400, r.status);
    r = await reopen('quality', 'D8');
    check('A: only a Manager reopens D8', r.status === 403, r.status);
    r = await reopen('manager', 'D8');
    check('A: Manager reopens D8', r.status === 200, r.error);
    lib = await rows('quality', "HistoricalCases?$filter=incidentId eq 'INC-2026-0001'");
    check('A: reopened case leaves the knowledge base', lib.length === 0, lib.length);
    incident = await incidentOf();
    check('A: the incident goes back to InProcess', incident.status === 'InProcess' && !incident.completionDate, `${incident.status} ${incident.completionDate}`);
}

/** Writes that reach a record without naming its key, and edits that would hide a disagreement. */
async function bypass() {
    const [incident] = await rows('reporter', "Incidents?$filter=incidentId eq 'INC-2026-0004'&$expand=observations,sources");
    const [source] = incident.sources;
    const via = await call('reporter', 'PATCH', `IncidentSources(${source.ID})/incident`, { symptomShortText: 'ghi qua lien ket', observations: [] });
    check('bypass: no write through a navigation path', via.status === 405, `${via.status} ${via.error}`);
    const [after] = await rows('reporter', `Incidents?$filter=ID eq ${incident.ID}&$expand=observations`);
    check('bypass: the incident is untouched', after?.incidentId === incident.incidentId && after.observations.length === incident.observations.length, JSON.stringify(after));

    const made = await call('reporter', 'POST', 'Incidents', {
        symptomShortText: 'Máy ly tâm dừng, hai nguồn ghi khác giờ', departmentId: 'LAB-HEM', severity: 'Low',
        sources: [
            { sourceId: 'S1', kind: 'incident-slip', title: 'Phiếu', text: '09:10', origin: 'manual' },
            { sourceId: 'S2', kind: 'device-log', title: 'Nhật ký', text: '09:00', origin: 'manual' },
        ],
        observations: [
            { observationId: 'O1', sourceId: 'S1', field: 'stoppedAt', value: '2026-12-25T09:10:00+07:00' },
            { observationId: 'O2', sourceId: 'S2', field: 'stoppedAt', value: '2026-12-25T09:00:00+07:00' },
        ],
    });
    const list = () => rows('reporter', `IncidentObservations?$filter=incident_ID eq ${made.json.ID}`);
    const drop = await call('reporter', 'PATCH', `Incidents(${made.json.ID})`, {
        observations: [{ observationId: 'O1', sourceId: 'S1', field: 'stoppedAt', value: '2026-12-25T09:10:00+07:00' }],
    });
    check('bypass: a disagreeing reading cannot be dropped', drop.status === 409 && (await list()).length === 2, `${made.status} ${drop.status} ${drop.error}`);
    await call('reporter', 'PUT', `Incidents(${made.json.ID})`, { symptomShortText: 'Sửa mô tả', departmentId: 'LAB-HEM', severity: 'Low' });
    check('bypass: PUT without observations keeps both readings', (await list()).length === 2, (await list()).length);
}

async function demoB() {
    const { id, rep } = await open('INC-2026-0002');
    let tl = (await func('engineer', 'getCaseTimeline', { reportID: id })).value;
    check('B: stop-time conflict detected', tl?.timeline?.conflicts?.includes('stoppedAt'), JSON.stringify(tl?.timeline?.conflicts));
    check('B: no downtime is chosen', tl?.timeline?.downtimeMinutes === null && rep.downtimeMinutes === null, rep.downtimeMinutes);
    check('B: both sources are shown', new Set(tl?.timeline?.fields?.stoppedAt?.candidates?.map((c) => c.sourceId)).size === 2, '');
    let stops = (await func('quality', 'getCaseStops', { reportID: id })).value;
    const timeStop = blocking(stops).find((s) => s.step === 'D4' && /conflict|mâu thuẫn/i.test(`${s.rule} ${s.reason}`));
    check('B: blocking stop on D4', !!timeStop, JSON.stringify(stops));

    await nameTeam(rep);
    for (const code of ['D1', 'D2']) await approve('quality', rep, code);
    await start(rep, 'D3');
    await save(rep, 'D3', 'containment.assignedActions', [task('c1', 'Chuyển mẫu sang máy dự phòng theo quy trình')]);
    let r = await approve('quality', rep, 'D3');
    check('B: D3 can still be approved', r.status === 200, r.error);
    await start(rep, 'D4');
    await save(rep, 'D4', 'confirmedRootCategory', 'Method');
    r = await approve('quality', rep, 'D4');
    check('B: server refuses to approve D4 while sources disagree', r.status === 400, `${r.status} ${r.error}`);

    if (timeStop) {
        await action('quality', 'resolveStop', { reportID: id, stopId: timeStop.id, note: 'Bỏ qua' });
        r = await approve('quality', rep, 'D4');
        check('B: a note alone does not clear the conflict', r.status === 400, `${r.status} ${r.error}`);
    }

    const args = {
        reportID: id, field: 'stoppedAt', observationId: 'O2',
        relabelJson: JSON.stringify([{ observationId: 'O1', field: 'reportedAt' }]), note: '',
    };
    r = await action('engineer', 'resolveTimelineConflict', args);
    check('B: resolution needs a reason', r.status >= 400, r.status);
    r = await action('reporter', 'resolveTimelineConflict', { ...args, note: 'x' });
    check('B: Reporter cannot resolve', r.status === 403, r.status);
    r = await action('engineer', 'resolveTimelineConflict', { ...args, note: 'Nhật ký máy ghi lỗi lúc 08:05; 08:15 là giờ báo trên biên bản bàn giao.' });
    check('B: engineer resolves with a reason', r.status === 200, r.error);
    tl = r.value;
    check('B: downtime re-computed to 42', tl?.timeline?.downtimeMinutes === 42, tl?.timeline?.downtimeMinutes);
    check('B: 08:15 kept as the report time', /T08:15/.test(tl?.timeline?.fields?.reportedAt?.value ?? ''), tl?.timeline?.fields?.reportedAt?.value);
    check('B: edit history recorded', (tl?.history?.length ?? 0) > 0, JSON.stringify(tl?.history));
    const after = await report(id);
    check('B: D2-D8 returned to draft for re-review', after.disciplines.filter((d) => d.code !== 'D1').every((d) => d.reviewStatus !== 'Approved'), after.disciplines.map((d) => `${d.code}:${d.reviewStatus}`).join(' '));
    check('B: report columns updated', after.downtimeMinutes === 42, after.downtimeMinutes);
    const [inc] = await rows('quality', "Incidents?$filter=incidentId eq 'INC-2026-0002'");
    check('B: incident row updated', inc.downtimeMinutes === 42, inc.downtimeMinutes);
    stops = (await func('quality', 'getCaseStops', { reportID: id })).value;
    check('B: conflict stop is gone', !blocking(stops).some((s) => /conflict|mâu thuẫn/i.test(s.rule)), JSON.stringify(blocking(stops)));
}

async function demoC() {
    const { id, rep } = await open('INC-2026-0003');
    const prec = (await func('quality', 'findPrecedents', { reportID: id })).value;
    check('C: no precedent is invented', Array.isArray(prec?.union) && prec.union.length === 0, JSON.stringify(prec?.union?.map((p) => p.incidentId)));
    check('C: says why there is none', !!prec?.byStep?.D4?.reason, JSON.stringify(prec?.byStep?.D4));
    check('C: downtime unknown, not zero', rep.downtimeMinutes === null, rep.downtimeMinutes);
    const d4 = JSON.parse(step(rep, 'D4').resultJson || '{}');
    check('C: AI does not mark a root cause', !(d4.rootCause?.ishikawaBoard ?? []).some((x) => x.isRootCause === true) && !rep.rootCauseCategory, rep.rootCauseCategory);
    for (const code of ['D1', 'D2']) await approve('quality', rep, code);
    await start(rep, 'D3');
    await save(rep, 'D3', 'containment.assignedActions', [task('c1', 'Ngừng nhận mẫu mới và báo khoa liên quan')]);
    await approve('quality', rep, 'D3');
    await start(rep, 'D4');
    await save(rep, 'D4', 'confirmedRootCategory', 'Machine');
    const r = await approve('quality', rep, 'D4');
    check('C: D4 blocked for lack of evidence', r.status === 400, `${r.status} ${r.error}`);
    const d8 = await approve('manager', rep, 'D8');
    check('C: cannot be closed', d8.status >= 400 && (await report(id)).status !== 'Closed', d8.status);
}

async function intake() {
    const forged = {
        schemaVersion: 'hc-1', incidentId: 'INC-2026-0900', symptomShortText: 'Máy ly tâm rung mạnh',
        equipment: { equipmentId: 'CT-X1', equipmentClass: 'centrifuge' }, department: { departmentId: 'LAB-HEM', name: 'Khoa Huyết học' },
        sources: [{ sourceId: 'S1', kind: 'other', title: 'JSON', text: 'x', origin: 'import' }],
        observations: [{ observationId: 'O1', sourceId: 'S1', field: 'stoppedAt', value: '2026-12-25T09:00:00+07:00', status: 'confirmed', confirmedBy: 'ai-do-nguoi-dung-tu-ghi' }],
    };
    let r = await action('engineer', 'analyzeFromJson', { payload: JSON.stringify(forged), title: '' });
    check('intake: JSON import accepted', r.status === 200, r.error);
    if (r.status === 200) {
        const tl = (await func('engineer', 'getCaseTimeline', { reportID: r.json.value })).value;
        check('intake: a client cannot claim a time was confirmed', tl?.observations?.every((o) => o.status === 'recorded' && !o.confirmedBy), JSON.stringify(tl?.observations));
    }
    r = await action('engineer', 'analyzeFromJson', { payload: '{"incidentId":"X"}', title: '' });
    check('intake: incomplete JSON is refused', r.status === 400 || r.status === 422, `${r.status} ${r.error}`);
    r = await action('engineer', 'analyzeFromJson', { payload: 'not json', title: '' });
    check('intake: broken JSON is refused', r.status === 400, r.status);
    for (const sample of ['demo-a', 'demo-b', 'demo-c', 'sample-investigated']) {
        const payload = readFileSync(new URL(`../app/8D_hackathon_ui/public/samples/${sample}.json`, import.meta.url), 'utf8');
        r = await action('engineer', 'analyzeFromJson', { payload, title: '' });
        check(`intake: the ${sample} sample can be imported`, r.status === 200, `${r.status} ${r.error}`);
    }
    for (const known of ['INC-2026-0001', 'INC-2026-0004']) {
        r = await action('engineer', 'analyzeFromJson', { payload: JSON.stringify({ ...forged, incidentId: known }), title: '' });
        check(`intake: JSON cannot overwrite existing ${known}`, r.status === 409, `${r.status} ${r.error}`);
    }

    const made = await call('reporter', 'POST', 'Incidents', {
        symptomShortText: 'Tủ ấm báo nhiệt độ cao', departmentId: 'LAB-MIC', severity: 'Medium', downtimeMinutes: 999, incidentId: '',
        sources: [{ sourceId: 'S1', kind: 'incident-slip', title: 'Phiếu', text: 'Báo lúc 10:00', origin: 'manual' }],
        observations: [{ observationId: 'O1', sourceId: 'S1', field: 'stoppedAt', value: '2026-12-25T10:00:00+07:00', status: 'confirmed' }],
    });
    check('intake: reporter records an incident', made.status === 201, made.error);
    check('intake: server issues the number and ignores a client downtime', /^INC-/.test(made.json?.incidentId ?? '') && made.json?.downtimeMinutes == null, `${made.json?.incidentId} ${made.json?.downtimeMinutes}`);

    const integ = (await func('quality', 'getIntegrationStatus')).value;
    const sr = integ?.services?.find((s) => s.id === 'smartreader');
    check('vnpt: SmartReader reports mock mode', sr?.mode === 'mock', JSON.stringify(integ));
    const ocr = await action('reporter', 'extractDocument', {
        fileName: 'phieu.png', mediaType: 'image/png', content: Buffer.from('synthetic').toString('base64'),
    });
    check('vnpt: OCR mock is labelled mock', ocr.status === 200 && ocr.value?.mode === 'mock', `${ocr.status} ${ocr.error} ${ocr.value?.mode}`);
    const scan = (bytes) => action('reporter', 'extractDocument', {
        fileName: 'phieu.png', mediaType: 'image/png', content: Buffer.alloc(bytes, 1).toString('base64'),
    });
    const large = await scan(9_500_000);
    check('intake: a 9.5 MB scan is accepted', large.status === 200, `${large.status} ${large.error}`);
    const tooLarge = await scan(10_600_000);
    check('intake: over 10 MB is refused with a readable message', tooLarge.status === 400 && /10 MB/.test(tooLarge.error), `${tooLarge.status} ${tooLarge.error}`);
    const stt = await action('reporter', 'transcribeAudio', { mediaType: 'audio/wav', content: Buffer.from('synthetic').toString('base64') });
    check('vnpt: speech mock is labelled mock', stt.status === 200 && stt.value?.mode === 'mock', `${stt.status} ${stt.error}`);
    const sop = await action('quality', 'askSop', { question: 'Bàn giao ca khi thiết bị ngừng cần ghi gì?' });
    check('vnpt: SOP lookup cites a document', sop.status === 200 && (sop.value?.citations?.length ?? 0) > 0, `${sop.status} ${sop.error} ${JSON.stringify(sop.value)}`);
}

async function dashboard() {
    const d = (await func('manager', 'getDashboard', { fromDate: '', toDate: '' })).value;
    const incidents = await rows('manager', 'Incidents?$top=500');
    check('dashboard: total equals incidents in the database', d?.totals?.total === incidents.length, `${d?.totals?.total} vs ${incidents.length}`);
    const known = incidents.filter((i) => i.downtimeMinutes !== null);
    check('dashboard: downtime is the sum of known values only', d?.totals?.totalDowntimeMinutes === known.reduce((n, i) => n + i.downtimeMinutes, 0) && d?.totals?.downtimeUnknownCount === incidents.length - known.length, JSON.stringify(d?.totals));
    check('dashboard: every KPI has a definition', d && Object.keys(d.totals).every((k) => d.definitions?.[k]), Object.keys(d?.definitions ?? {}).join());
}

for (const part of [security, demoA, demoB, demoC, intake, bypass, dashboard]) {
    console.log(`\n=== ${part.name}`);
    try { await part(); } catch (e) { check(`${part.name}: scenario crashed`, false, e.stack); }
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
