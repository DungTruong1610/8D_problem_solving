/**
 * The last safety net, run on every model answer. Pure code.
 *
 * Every change is written to `repairs`: silent fixing would hide that a prompt
 * or a model is drifting.
 */

import {
    DISCIPLINE_CODES,
    DISCIPLINE_TITLES,
    ISHIKAWA_CATEGORIES,
    type CaseContext,
    type DisciplineCode,
    type DisciplineDraft,
    type EightDResult,
} from './types';
import { buildSourceVocabulary, checkSources } from './sourceVocabulary';
import type { IndependentFinding } from './independentAnalysis';
import { computeIsIsNot } from './isIsNot';
import { hasCausalEvidence } from './blindEvidence';
import { HYPOTHESIS_PREFIX, INSUFFICIENT_PREFIX, NOT_ASSESSED, NO_TEAM_SUGGESTION } from './prompts';

type Data = Record<string, unknown>;

export const UNASSIGNED = 'Chưa phân công';

const isData = (v: unknown): v is Data => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const dataRows = (v: unknown): Data[] => (Array.isArray(v) ? v.filter(isData) : []);
/** `parent[key]` as an object, created when the model sent something else. */
const branch = (parent: Data, key: string): Data => (isData(parent[key]) ? parent[key] as Data : (parent[key] = {}) as Data);

function placeholder(code: DisciplineCode, index: number): DisciplineDraft {
    return {
        code,
        sequence: index + 1,
        title: DISCIPLINE_TITLES[code],
        summary: 'Chưa tạo được: mô hình bỏ sót bước này.',
        content: '_Câu trả lời của mô hình thiếu bước này. Hãy chạy lại phân tích._',
        actionItems: [],
        sources: [],
        confidence: 0,
        dataBacked: false,
        data: {},
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Guards on free text
// ─────────────────────────────────────────────────────────────────────────────

const CODE = /\b[A-Z]{1,6}(?:-[A-Z0-9]{1,10}){1,3}\b/g;
const CLOCK = /(?<![\d:])([01]?\d|2[0-3])(?::|h)([0-5]\d)(?!\d)/g;
/** "thời gian ngừng 45 phút": the number must be the one the timeline computed. */
const DOWNTIME = /((?:thời gian (?:ngừng|gián đoạn)|ngừng(?: máy| hoạt động| trong)?|gián đoạn|downtime)[^\d\n.,;]{0,15}?)(\d+(?:[.,]\d+)?)\s*phút/giu;

const RETURN_TO_SERVICE = /(đủ điều kiện|được phép|cho phép|có thể|sẵn sàng|đủ an toàn để)[^.\n]{0,40}?(vận hành lại|sử dụng lại|hoạt động lại|trở lại (vận hành|sử dụng|hoạt động)|đưa vào sử dụng)|(thiết bị|máy)[^.\n]{0,30}?(đã |hoàn toàn )?an toàn/iu;
const CLAIMS_DECISION = /đã (được )?phê duyệt|đã đóng hồ sơ|hồ sơ đã (được )?đóng/iu;
const CONFIRMS_CAUSE = /đã (được )?xác (nhận|định)[^.\n]{0,20}nguyên nhân|nguyên nhân( gốc)?[^.\n]{0,30}(đã (được )?xác (nhận|định)|chắc chắn)/iu;
const MEDICAL = /kê đơn|phác đồ|chẩn đoán (bệnh|cho (người )?bệnh)|điều trị (cho )?(người )?bệnh/iu;
// shortcut: a negation anywhere in the sentence keeps it; a parser is needed to do better.
const NEGATED = /(?<!\p{L})(không|chưa|chỉ khi|chỉ sau|trước khi|chờ)(?!\p{L})/iu;

export const REMOVED_CLAIM = '[Đã lược: quyết định này thuộc người có thẩm quyền.]';

interface Grounding {
    codes: Set<string>;
    times: Set<string>;
    downtime: number | null;
    hasRecordedCause: boolean;
}

const clock = (h: string, m: string) => `${h.padStart(2, '0')}:${m}`;

function buildGrounding(context: CaseContext, enrichment: unknown, precedents: unknown): Grounding {
    const known = JSON.stringify([context, enrichment ?? null, precedents ?? null]);
    return {
        codes: new Set(known.toUpperCase().match(CODE) ?? []),
        times: new Set([...known.matchAll(CLOCK)].map((m) => clock(m[1], m[2]))),
        downtime: context.timeline?.downtimeMinutes ?? null,
        hasRecordedCause: Boolean(context.rootCause),
    };
}

function guardText(text: string, grounding: Grounding, note: (kind: string) => void): string {
    let out = text
        .replace(CODE, (code) => {
            if (!/\d/.test(code) || grounding.codes.has(code)) return code;
            note(`mã không có trong hồ sơ (${code})`);
            return '[mã không có trong hồ sơ]';
        })
        .replace(CLOCK, (match, h: string, m: string) => {
            if (grounding.times.has(clock(h, m))) return match;
            note(`thời điểm không có trong hồ sơ (${match})`);
            return '[thời điểm không có trong hồ sơ]';
        })
        .replace(DOWNTIME, (match, lead: string, minutes: string) => {
            if (grounding.downtime !== null && Number(minutes) === grounding.downtime) return match;
            note(`thời gian ngừng khác timeline (${minutes} phút)`);
            return `${lead}${grounding.downtime === null ? 'chưa xác định' : `${grounding.downtime} phút`}`;
        });

    out = out.split('\n').map((line) => line.split(/(?<=[.!?])\s+/).map((sentence) => {
        const claim = RETURN_TO_SERVICE.test(sentence) || CLAIMS_DECISION.test(sentence) || MEDICAL.test(sentence)
            || (!grounding.hasRecordedCause && CONFIRMS_CAUSE.test(sentence));
        if (!claim || NEGATED.test(sentence)) return sentence;
        note('khẳng định vượt thẩm quyền');
        return REMOVED_CLAIM;
    }).join(' ')).join('\n');
    return out;
}

/** Citation paths are checked separately, so they are not rewritten here. */
const UNGUARDED_KEYS = new Set(['sources', 'sourcePath', 'sourceType', 'category', 'source']);

function guardValue(value: unknown, grounding: Grounding, note: (kind: string) => void): unknown {
    if (typeof value === 'string') return guardText(value, grounding, note);
    if (Array.isArray(value)) return value.map((item) => guardValue(item, grounding, note));
    if (!isData(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
        [key, UNGUARDED_KEYS.has(key) ? item : guardValue(item, grounding, note)]));
}

/** The same guards for any other model output, e.g. the independent finding. */
export function guardModelOutput<T>(value: T, context: CaseContext, repairs: string[] = [], precedents?: unknown): T {
    const found = new Set<string>();
    const out = guardValue(value, buildGrounding(context, null, precedents), (kind) => found.add(kind)) as T;
    if (found.size) repairs.push(`Kết quả của mô hình: đã sửa nội dung không có căn cứ: ${[...found].join('; ')}.`);
    return out;
}

function guardDiscipline(d: DisciplineDraft, grounding: Grounding, repairs: string[]): void {
    const found = new Set<string>();
    const note = (kind: string) => found.add(kind);
    d.title = guardText(d.title, grounding, note);
    d.summary = guardText(d.summary, grounding, note);
    d.content = guardText(d.content, grounding, note);
    d.actionItems = d.actionItems.map((item) => guardText(str(item), grounding, note));
    d.data = guardValue(d.data ?? {}, grounding, note) as Data;
    if (found.size) repairs.push(`${d.code}: đã sửa nội dung không có căn cứ: ${[...found].join('; ')}.`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-step projection of recorded facts
// ─────────────────────────────────────────────────────────────────────────────

const stamp = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/** The "when" of the incident, written from the timeline only. */
export function describeTimeline(context: CaseContext): string {
    const { timeline } = context;
    if (!timeline) return 'Chưa có dữ liệu thời điểm.';
    const moments = ([['stoppedAt', 'Ngừng'], ['restoredAt', 'Khôi phục']] as const).map(([field, label]) => {
        const state = timeline.fields[field];
        if (state.state === 'missing') return `${label}: chưa ghi nhận`;
        if (state.value === null) {
            const values = state.candidates.map((o) => `${o.sourceId}: ${o.value}`).join('; ');
            return `${label}: ${state.state === 'conflict' ? 'các nguồn mâu thuẫn' : 'không hợp lệ'} (${values}), cần người xác nhận`;
        }
        const sources = [...new Set(state.candidates.filter((o) => o.status !== 'rejected').map((o) => o.sourceId))].join(', ');
        return `${label}: ${stamp(state.value)} (${sources}, ${state.state === 'confirmed' ? 'đã xác nhận' : 'chưa xác nhận'})`;
    });
    const downtime = timeline.downtimeMinutes === null ? 'chưa xác định' : `${timeline.downtimeMinutes} phút`;
    return [...moments, `Thời gian ngừng: ${downtime}`].join(' · ');
}

function findingOf(independent: unknown): IndependentFinding | null {
    const finding = (independent as { finding?: unknown } | null | undefined)?.finding;
    return isData(finding) ? finding as unknown as IndependentFinding : null;
}

const D4_FINDING_MAX = 220;
const D4_STATEMENT_MAX = 320;
const NEEDED_EVIDENCE = ['Số đo kiểm tra thiết bị', 'Nhật ký thiết bị quanh thời điểm sự cố'];

/**
 * D4 is what the report is judged on, so its structure is rebuilt by code:
 * the recorded investigation wins; the blind check only fills what is missing,
 * as a proposal. Only the record can mark a root cause.
 */
function groundRootCause(d: DisciplineDraft, context: CaseContext, independent: unknown, repairs: string[]): void {
    const finding = findingOf(independent);
    const recorded = context.rootCause;
    const evidenced = Boolean(recorded) || hasCausalEvidence(context);
    const root = branch((d.data ??= {}), 'rootCause');
    let usedFinding = false;

    // ── 5-Why: never forced ──
    const modelRows = dataRows(root.fiveWhy).filter((row) => str(row.why));
    const complete = modelRows.every((row) => str(row.answer));
    const findingChain = (finding?.derivedFiveWhy ?? [])
        .filter((row) => str(row?.question) && str(row?.answer))
        .map((row, index) => ({ step: index + 1, why: row.question, answer: row.answer, evidence: row.evidence ?? '' }));
    if (context.fiveWhy.length) {
        if (!modelRows.length) {
            root.fiveWhy = context.fiveWhy.map((r) => ({ step: r.stepNo, why: r.question, answer: r.answer, evidence: r.evidenceCitation }));
            repairs.push('D4: rootCause.fiveWhy trống; chép lại chuỗi đã ghi.');
        } else {
            let patched = 0;
            for (const row of modelRows) {
                const source = context.fiveWhy.find((r) => r.stepNo === Number(row.step));
                if (!source) continue;
                if (!str(row.answer)) { row.answer = source.answer; patched += 1; }
                if (!str(row.evidence)) row.evidence = source.evidenceCitation;
            }
            if (patched) repairs.push(`D4: ${patched} bước 5-Why thiếu câu trả lời; điền lại từ bản ghi.`);
            root.fiveWhy = modelRows;
        }
    } else if (!evidenced) {
        if (modelRows.length) repairs.push('D4: bỏ chuỗi 5-Why vì hồ sơ không có bằng chứng nguyên nhân.');
        root.fiveWhy = [];
    } else if (findingChain.length && (!modelRows.length || !complete)) {
        root.fiveWhy = findingChain;
        usedFinding = true;
        repairs.push('D4: dùng chuỗi 5-Why của kiểm tra độc lập (đề xuất).');
    } else {
        root.fiveWhy = modelRows.filter((row) => str(row.answer));
    }

    // ── Ishikawa: always six rows ──
    const known = ISHIKAWA_CATEGORIES as readonly string[];
    const byCategory = new Map<string, Data>();
    for (const row of dataRows(root.ishikawaBoard)) {
        if (known.includes(str(row.category)) && !byCategory.has(str(row.category))) byCategory.set(str(row.category), row);
    }
    for (const r of context.ishikawa) {
        if (str(byCategory.get(r.category)?.finding) || !r.description) continue;
        byCategory.set(r.category, {
            category: r.category,
            finding: [r.description, r.metricValue ? `(${r.metricValue})` : ''].filter(Boolean).join(' ').slice(0, D4_FINDING_MAX),
            source: 'recorded',
        });
    }
    const verdicts = new Map<string, string>();
    if (finding && evidenced) {
        if (finding.rootCauseCategory) verdicts.set(finding.rootCauseCategory, finding.rootCauseStatement);
        for (const r of finding.ruledOut ?? []) if (!verdicts.has(r.category)) verdicts.set(r.category, r.reason);
    }
    const board = ISHIKAWA_CATEGORIES.map((category) => {
        const row = byCategory.get(category) ?? { category, source: 'proposed' };
        if (!str(row.finding)) {
            const verdict = str(verdicts.get(category));
            row.finding = verdict ? verdict.slice(0, D4_FINDING_MAX) : NOT_ASSESSED;
            row.source = 'proposed';
            usedFinding ||= Boolean(verdict);
        }
        const isRecordedRoot = recorded?.category === category;
        if (row.isRootCause === true && !isRecordedRoot) {
            repairs.push(`D4: bỏ cờ nguyên nhân gốc ở nhánh ${category}; chỉ người có thẩm quyền được xác nhận.`);
        }
        row.isRootCause = isRecordedRoot;
        return row;
    });
    root.ishikawaBoard = board;

    // ── Statement ──
    const written = str(root.statement);
    if (recorded) {
        if (!written) {
            root.statement = `Nguyên nhân gốc đã ghi trong hồ sơ (${recorded.category}): ${recorded.description}`.slice(0, D4_STATEMENT_MAX);
            repairs.push('D4: thiếu rootCause.statement; dựng lại từ nguyên nhân đã ghi.');
        }
    } else if (!evidenced) {
        if (!written.startsWith(INSUFFICIENT_PREFIX)) {
            repairs.push('D4: hồ sơ không có bằng chứng nguyên nhân; thay kết luận bằng "chưa đủ bằng chứng".');
            root.statement = `${INSUFFICIENT_PREFIX} để xác định nguyên nhân gốc. Cần số đo kiểm tra và nhật ký thiết bị.`;
        }
    } else {
        const statement = written || str(finding?.rootCauseStatement);
        usedFinding ||= !written && Boolean(statement);
        if (!statement) {
            root.statement = `${INSUFFICIENT_PREFIX} để xác định nguyên nhân gốc.`;
        } else if (statement.startsWith(INSUFFICIENT_PREFIX) || statement.startsWith(HYPOTHESIS_PREFIX)) {
            root.statement = statement;
        } else {
            root.statement = `${HYPOTHESIS_PREFIX} ${statement}`.slice(0, D4_STATEMENT_MAX);
            repairs.push('D4: nguyên nhân chưa được ghi nhận; đánh dấu kết luận là giả thuyết.');
        }
    }

    if (root.evidenceGaps === undefined) {
        const gaps = (finding?.evidenceGaps ?? []).map(str).filter(Boolean).slice(0, 10);
        if (gaps.length) { root.evidenceGaps = gaps; usedFinding = true; }
    }
    if (!evidenced && !dataRows(root.evidenceGaps).length && !(Array.isArray(root.evidenceGaps) && root.evidenceGaps.length)) {
        root.evidenceGaps = [...NEEDED_EVIDENCE];
    }

    if (usedFinding && !d.sources.includes('independent')) d.sources.push('independent');
}

type PrecedentTeam = { team?: Array<{ partnerName?: unknown }> };
const precedentNames = (precedents: unknown): string[] => (Array.isArray(precedents) ? precedents as PrecedentTeam[] : [])
    .flatMap((p) => (p?.team ?? []).map((t) => str(t?.partnerName)))
    .filter(Boolean);

const teamNames = (context: CaseContext): string[] => [context.team.leader, ...context.team.members]
    .map((t) => str(t?.partnerName))
    .filter(Boolean);

function groundTeam(d: DisciplineDraft, context: CaseContext, precedents: unknown, repairs: string[]): void {
    const team = branch((d.data ??= {}), 'team');
    const allowed = new Set([...teamNames(context), ...precedentNames(precedents)].map((n) => n.toLowerCase()));
    const roster = dataRows(team.roster);
    for (const row of roster) {
        const name = str(row.name);
        if (!name || name === 'Unassigned' || allowed.has(name.toLowerCase())) continue;
        repairs.push(`D1: bỏ tên "${name}" vì không có trong nhóm của sự cố hay tiền lệ.`);
        row.name = 'Unassigned';
        row.sourceType = 'unassigned';
    }

    const noPeople = !allowed.size;
    const onlyRoles = roster.length > 0 && roster.every((r) => r.sourceType === 'unassigned' || r.name === 'Unassigned');
    if (noPeople || onlyRoles) {
        team.selectionMethod = 'Roles only - assignment required';
        team.suggestionStatus = NO_TEAM_SUGGESTION;
        repairs.push('D1: chưa có người để gợi ý; cần phân công thủ công.');
    } else if (team.suggestionStatus) {
        delete team.suggestionStatus;
    }
}

function groundProblem(d: DisciplineDraft, context: CaseContext, repairs: string[]): void {
    const problem = branch((d.data ??= {}), 'problem');
    const { asset, header } = context;

    // Filled by people, never by the model.
    delete problem.statementOverride;
    delete problem.complaintReference;

    problem.when = describeTimeline(context);
    problem.where = [asset.departmentName || asset.departmentId, asset.equipmentId, asset.location].filter(Boolean).join(' · ')
        || 'Chưa ghi nhận khoa và thiết bị.';
    problem.extent = header.affectedCount === null
        ? 'Chưa ghi nhận số lượng bị ảnh hưởng.'
        : `${header.affectedCount} ${header.affectedUnit ?? ''}`.trim();
    if (!str(problem.how) && context.sources.length) {
        problem.how = `Ghi nhận từ: ${context.sources.map((s) => `${s.title || s.kind} (${s.sourceId})`).join('; ')}`;
    }
    problem.measuredEvidence = context.checks.map((c) => ({
        characteristic: c.checkItem,
        measured: c.uom && !c.reading.includes(c.uom) ? `${c.reading} ${c.uom}`.trim() : c.reading,
        specification: c.limitText,
        assessment: c.outOfLimit === null ? 'Chưa đủ cơ sở kết luận' : c.outOfLimit ? 'Không đạt' : 'Đạt',
    }));

    const checkItem = (context.checks.find((c) => c.outOfLimit) ?? context.checks[0])?.checkItem;
    const computed = context.historicalChecks?.length ? computeIsIsNot(context.historicalChecks, checkItem) : null;
    if (computed?.applicable) {
        problem.is = computed.is;
        problem.isNot = computed.isNot;
        if (!str(problem.isIsNotBasis)) problem.isIsNotBasis = computed.isIsNotBasis;
        delete problem.isIsNotStatus;
        repairs.push('D2: tính Is / Is-Not từ lịch sử kiểm tra thiết bị.');
    } else if (!computed && context.isIsNot) {
        problem.is = context.isIsNot.is ? [context.isIsNot.is] : [];
        problem.isNot = context.isIsNot.isNot ? [context.isIsNot.isNot] : [];
        if (context.isIsNot.notes) problem.isIsNotBasis = context.isIsNot.notes;
        delete problem.isIsNotStatus;
    } else {
        problem.is = [];
        problem.isNot = [];
        problem.isIsNotBasis = '';
        problem.isIsNotStatus = computed?.reason ?? 'Không so sánh được: chưa có lịch sử kiểm tra.';
    }
}

/** `preventive.fmea` is the equipment risk register entry. Only the linked one exists. */
function groundRiskLink(d: DisciplineDraft, context: CaseContext, repairs: string[]): void {
    const preventive = (d.data as Data | undefined)?.preventive;
    if (!isData(preventive) || !isData(preventive.fmea)) return;
    const fmea = preventive.fmea;
    const written = str(fmea.fmeaId);
    if (written && written !== context.risk?.riskId) repairs.push(`D7: bỏ mã rủi ro "${written}" không có trong hồ sơ.`);
    fmea.fmeaId = context.risk?.riskId ?? '';
    if (context.risk) fmea.description = context.risk.description;
}

const ACTION_LIST: Partial<Record<DisciplineCode, string>> = { D3: 'containment', D5: 'corrective', D7: 'preventive' };
// shortcut: a role prefix is trusted, so a name invented after it survives; needs a staff directory to close.
const ROLE = /^(kỹ sư|kỹ thuật viên|ktv|phòng|khoa|điều dưỡng|quản lý|nhân viên|nhà cung cấp|đơn vị|trưởng|người (được|có|phụ trách|vận hành|sử dụng|quản lý|trực))(?!\p{L})/iu;

/** An owner is a person on the team, a role, or nobody yet. The model never appoints a stranger. */
function groundOwners(
    disciplines: DisciplineDraft[],
    context: CaseContext,
    precedents: unknown,
    previousDisciplines: readonly DisciplineDraft[],
    repairs: string[],
): void {
    const people = new Map<string, string>();
    const add = (name: unknown, role: unknown) => {
        const clean = str(name);
        if (!clean || clean === 'Unassigned') return;
        const label = str(role) ? `${clean} (${str(role)})` : clean;
        if (!people.has(clean.toLowerCase())) people.set(clean.toLowerCase(), label);
    };
    for (const t of [context.team.leader, ...context.team.members]) add(t?.partnerName, t?.functionTitle);
    for (const d of [...disciplines, ...previousDisciplines]) {
        if (d.code !== 'D1' || !isData(d.data?.team)) continue;
        const team = d.data!.team as Data;
        for (const row of dataRows(team.assignedRoster ?? team.roster)) {
            add(row.name ?? row.partnerName, row.organizationalRole ?? row.functionTitle);
        }
    }
    for (const name of precedentNames(precedents)) add(name, '');

    for (const d of disciplines) {
        const key = ACTION_LIST[d.code];
        if (!key || !d.data) continue;
        const nested = d.data[key];
        const actions = dataRows(d.data[`${key}.actions`] ?? (isData(nested) ? nested.actions : undefined));
        let changed = 0;
        for (const action of actions) {
            const owner = str(action.owner);
            if (!owner) continue;
            const name = owner.replace(/\s*\(.*\)$/, '').toLowerCase();
            const next = people.get(name) ?? (ROLE.test(owner.normalize('NFC')) ? owner : UNASSIGNED);
            if (next !== owner) { action.owner = next; changed += 1; }
        }
        if (changed) repairs.push(`${d.code}: chuẩn hoá người thực hiện của ${changed} hành động.`);
    }
}

// ─────────────────────────────────────────────────────────────────────────────

export function postProcess(
    result: EightDResult,
    context: CaseContext,
    enrichment?: unknown,
    independent?: unknown,
    /** So that `precedents#N` citations can be resolved. */
    precedents?: unknown,
    constraintsJson?: string | Partial<Record<DisciplineCode, string>>,
    /**
     * Restrict to these steps (one-step generation). Without it a single draft
     * would come back as eight rows with seven placeholders.
     */
    only?: readonly DisciplineCode[],
    previousDisciplines: readonly DisciplineDraft[] = [],
): { result: EightDResult; repairs: string[] } {
    const repairs: string[] = [];
    const incoming = Array.isArray(result?.disciplines) ? result.disciplines : [];
    const vocab = buildSourceVocabulary(context, enrichment, independent, precedents);
    const grounding = buildGrounding(context, enrichment, precedents);
    // D4 copies from this, so it is guarded like any other model text.
    const checked = independent ? guardModelOutput(independent, context, repairs, precedents) : independent;

    const byCode = new Map<string, DisciplineDraft>();
    for (const d of incoming) {
        if (!d || typeof d !== 'object') continue;
        if (byCode.has(d.code)) {
            repairs.push(`Model trả trùng ${d.code}; giữ bản đầu tiên.`);
            continue;
        }
        byCode.set(d.code, d);
    }

    const unknown = [...byCode.keys()].filter((c) => !DISCIPLINE_CODES.includes(c as DisciplineCode));
    if (unknown.length) repairs.push(`Model trả mã lạ, đã bỏ: ${unknown.join(', ')}.`);

    // Canonical order, whatever order the caller asked in.
    const targetCodes = only?.length ? DISCIPLINE_CODES.filter((code) => only.includes(code)) : DISCIPLINE_CODES;

    const disciplines = targetCodes.map((code) => {
        const i = DISCIPLINE_CODES.indexOf(code);
        const found = byCode.get(code);
        if (!found) {
            repairs.push(`Thiếu ${code}; chèn placeholder.`);
            return placeholder(code, i);
        }

        const d: DisciplineDraft = {
            ...found,
            code,
            sequence: i + 1,
            title: str(found.title) || DISCIPLINE_TITLES[code],
            summary: str(found.summary),
            content: str(found.content),
            actionItems: Array.isArray(found.actionItems) ? found.actionItems : [],
            sources: Array.isArray(found.sources) ? found.sources : [],
            confidence: Number(found.confidence),
            dataBacked: Boolean(found.dataBacked),
            data: isData(found.data) ? found.data : {},
        };

        guardDiscipline(d, grounding, repairs);

        if (d.summary.length > 500) {
            repairs.push(`${code}: summary dài ${d.summary.length} ký tự; cắt còn 500.`);
            d.summary = `${d.summary.slice(0, 497)}...`;
        }

        if (!Number.isFinite(d.confidence)) {
            repairs.push(`${code}: confidence không phải số; đặt 0.`);
            d.confidence = 0;
        } else if (d.confidence < 0 || d.confidence > 1) {
            repairs.push(`${code}: confidence ${d.confidence} ngoài khoảng 0..1; kẹp lại.`);
            d.confidence = Math.min(1, Math.max(0, d.confidence));
        }

        // Unresolvable citations are removed, both on the step and in `data.sources`.
        const { known, unknown: missing } = checkSources(d.sources, vocab);
        if (missing.length) {
            repairs.push(`${code}: sources không tồn tại trong CaseContext: ${missing.join(', ')}.`);
            d.sources = known;
        }
        if (Array.isArray(d.data?.sources)) {
            const dataSources = (d.data!.sources as unknown[]).filter((s): s is string => typeof s === 'string');
            const checked = checkSources(dataSources, vocab);
            if (checked.unknown.length) {
                repairs.push(`${code}: data.sources không tồn tại trong CaseContext: ${checked.unknown.join(', ')}.`);
                d.data!.sources = checked.known;
            }
        }

        if (d.dataBacked && d.sources.length === 0) {
            repairs.push(`${code}: dataBacked=true nhưng không còn source hợp lệ nào; hạ xuống false.`);
            d.dataBacked = false;
        }

        return d;
    });

    for (const d of disciplines) {
        const data = d.data ?? {};
        if (d.code === 'D1') groundTeam(d, context, precedents, repairs);
        if (d.code === 'D2') groundProblem(d, context, repairs);
        if (d.code === 'D4') groundRootCause(d, context, checked, repairs);
        if (d.code === 'D7') groundRiskLink(d, context, repairs);
        if (d.code === 'D6' && isData(data.verification)) {
            // Effectiveness is recorded by a person through `recordEffectiveness` only.
            delete data.verification.effectiveness;
            if (data.verification.evidenceStatus) data.verification.evidenceStatus = 'No evidence yet';
        }
        if (d.code === 'D8' && isData(data.closure)) {
            // The closure gate is computed from review statuses.
            delete data.closure.gate;
            delete data.closure.costOfPoorQuality;
        }
    }

    groundOwners(disciplines, context, precedents, previousDisciplines, repairs);

    // A step with no recorded fact of its own is a proposal, whatever the model says.
    const unsupported: Partial<Record<DisciplineCode, boolean>> = {
        D2: !context.sources.length && !context.observations.length,
        D3: !context.actions.containment.length,
        D4: !context.rootCause && !hasCausalEvidence(context),
        D5: !context.actions.corrective.length,
        D6: true,
        D7: !context.actions.preventive.length && !context.risk,
        D8: !context.lessonsLearned,
    };
    for (const d of disciplines) {
        if (unsupported[d.code] && d.dataBacked) {
            repairs.push(`${d.code}: dataBacked=true nhưng CaseContext không có dữ liệu nguồn tương ứng; hạ xuống false.`);
            d.dataBacked = false;
        }
    }

    const constraints: Partial<Record<DisciplineCode, string>> =
        typeof constraintsJson === 'string' ? { D1: constraintsJson } : (constraintsJson ?? {});
    for (const discipline of disciplines) {
        const json = constraints[discipline.code];
        if (!json) continue;
        if (discipline.code === 'D1') {
            const grounded = discipline.sources.filter((source) => /^(team\.|precedents#)/.test(source));
            if (grounded.length !== discipline.sources.length) {
                repairs.push('D1: bỏ nguồn về nhóm không thuộc team.* hay precedents#N.');
                discipline.sources = grounded;
                if (!grounded.length) discipline.dataBacked = false;
            }
            if (!teamNames(context).length && !precedentNames(precedents).length && discipline.dataBacked) {
                repairs.push('D1: dataBacked=true nhưng không có nhóm của sự cố hay tiền lệ; hạ xuống false.');
                discipline.dataBacked = false;
            }
        }
        try {
            const config = JSON.parse(json) as { rules?: Array<{ type?: string; enabled?: boolean; pattern?: string; message?: string }> };
            for (const rule of config.rules ?? []) {
                if (rule.enabled === false || !rule.pattern) continue;
                if (rule.type === 'sourcePattern') {
                    const pattern = new RegExp(rule.pattern);
                    const grounded = discipline.sources.filter((source) => pattern.test(source));
                    if (grounded.length !== discipline.sources.length) {
                        repairs.push(`${discipline.code}: bỏ nguồn ngoài mẫu cấu hình ${rule.pattern}.`);
                        discipline.sources = grounded;
                        if (!grounded.length) discipline.dataBacked = false;
                    }
                    if (Array.isArray(discipline.data?.sources)) {
                        const dataSources = discipline.data!.sources as unknown[];
                        const kept = dataSources.filter((item): item is string => typeof item === 'string' && pattern.test(item));
                        if (kept.length !== dataSources.length) {
                            repairs.push(`${discipline.code}: lọc data.sources theo mẫu ${rule.pattern}.`);
                            discipline.data!.sources = kept;
                        }
                    }
                }
                if (rule.type === 'requiredDisclosure' && !new RegExp(rule.pattern, 'i').test(discipline.content)) {
                    repairs.push(`${discipline.code}: thiếu nội dung bắt buộc (${rule.message ?? rule.pattern}).`);
                }
            }
        } catch {
            repairs.push(`${discipline.code}: không đánh giá được ràng buộc cấu hình.`);
        }
    }

    const summaryNotes = new Set<string>();
    const internalSummary = guardText(str(result?.internalSummary), grounding, (kind) => summaryNotes.add(kind));
    if (summaryNotes.size) repairs.push(`internalSummary: đã sửa nội dung không có căn cứ: ${[...summaryNotes].join('; ')}.`);

    return { result: { internalSummary, disciplines }, repairs };
}
