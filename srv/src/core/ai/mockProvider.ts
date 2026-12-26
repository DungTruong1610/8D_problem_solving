/**
 * The provider used when no model is configured, or with `MOCK_LLM=true`.
 *
 * It reasons about nothing: it re-arranges the case found in the prompt into the
 * requested shape, marks its own suggestions as proposed, and says "not enough
 * evidence" where a model would have to infer. Its name is `mock`, which is what
 * the report records and the UI labels.
 */

import type { LlmProvider } from '@cnma/sap-aicore-integrate/types';
import { ISHIKAWA_CATEGORIES, type CaseContext, type DisciplineCode } from '../../domain/eightd/types';
import { readJsonBlock, SECTION } from './promptSections';

export const MOCK_PROVIDER_NAME = 'mock';

const NOTICE = '[MOCK] Văn bản mô phỏng tạo bằng quy tắc từ dữ liệu hồ sơ, không phải kết quả của mô hình AI.';
const UNKNOWN_BY = 'Do người có thẩm quyền xác định';
const HYPOTHESIS = 'Giả thuyết (chưa xác minh):';
const INSUFFICIENT = 'Chưa đủ bằng chứng';
const CATEGORIES = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'];

/** The case as the prompt carries it: document text is outside the JSON. */
type PromptCase = Omit<CaseContext, 'sources'> & {
    sources: Array<{ sourceId: string; kind: string; title: string; hasText: boolean }>;
};

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const bullets = (lines: string[]) => lines.filter(Boolean).map((l) => `- ${l}`).join('\n');
const failing = (c: PromptCase) => c.checks.filter((check) => check.outOfLimit);
const checkFact = (check: PromptCase['checks'][number]) =>
    `"${check.checkItem}": ${[check.reading, check.uom].filter(Boolean).join(' ') || 'chưa có số đo'}`
    + `${check.limitText ? ` (giới hạn ${check.limitText})` : ''}, ${check.outOfLimit ? 'không đạt' : check.outOfLimit === false ? 'đạt' : 'chưa kết luận'}`;
const evidenced = (c: PromptCase) =>
    c.checks.some((x) => x.reading) || c.sources.some((s) => s.kind === 'device-log' && s.hasText);
const sourcePaths = (c: PromptCase) => c.sources.map((s) => `sources.${s.sourceId}`);

function downtimeLine(c: PromptCase): string {
    return c.timeline.downtimeMinutes === null
        ? 'Thời gian ngừng: chưa xác định.'
        : `Thời gian ngừng theo timeline: ${c.timeline.downtimeMinutes} phút.`;
}

const ACTION_STATUS: Record<string, string> = { completed: 'Done', done: 'Done', 'in process': 'In Process', verified: 'Verified' };

function actionRows(recorded: PromptCase['actions']['containment'], proposals: Array<{ action: string; owner: string }>) {
    return recorded.length
        ? recorded.map((a) => ({
            action: a.actionText,
            owner: a.taskProcessor || 'Chưa phân công',
            status: ACTION_STATUS[a.status.toLowerCase()] ?? 'Planned',
            origin: 'recorded',
            protection: '',
        }))
        : proposals.map((p) => ({ ...p, status: 'Planned', origin: 'proposed', protection: '' }));
}

interface Body {
    summary: string;
    lines: string[];
    sources: string[];
    backed: boolean;
    data: Record<string, unknown>;
    actionItems?: string[];
}

const STEPS: Record<DisciplineCode, (c: PromptCase) => Body> = {
    D1: (c) => {
        const people = [c.team.leader, ...c.team.members].filter((t): t is NonNullable<typeof t> => Boolean(t));
        const roles = ['Kỹ sư thiết bị y tế', 'Cán bộ quản lý chất lượng', `Đại diện ${c.asset.departmentName || 'khoa sử dụng'}`];
        const roster = people.length
            ? people.map((t) => ({
                name: t.partnerName,
                organizationalRole: t.functionTitle || 'Chưa ghi',
                assigned8DRole: t === c.team.leader ? 'Team Leader' : 'Team Member',
                caseResponsibility: 'Theo vai trò đã ghi trong hồ sơ',
                selectionReason: 'Đã có trong nhóm của sự cố',
                sourceType: 'current_case',
                sourcePath: t === c.team.leader ? 'team.leader' : `team.members#${c.team.members.indexOf(t) + 1}`,
            }))
            : roles.map((role, i) => ({
                name: 'Unassigned',
                organizationalRole: role,
                assigned8DRole: i === 0 ? 'Team Leader' : 'Team Member',
                caseResponsibility: 'Cần người có thẩm quyền phân công',
                selectionReason: 'Vai trò cần cho điều tra sự cố thiết bị',
                sourceType: 'unassigned',
                sourcePath: 'team.members',
            }));
        const sources = people.length ? [...(c.team.leader ? ['team.leader'] : []), ...c.team.members.map((_, i) => `team.members#${i + 1}`)] : [];
        return {
            summary: people.length ? `Nhóm điều tra theo hồ sơ gồm ${people.length} người.` : 'Chưa có nhóm điều tra; đề xuất theo vai trò.',
            lines: roster.map((r) => `${r.organizationalRole}: ${r.name === 'Unassigned' ? 'chưa phân công' : r.name}`),
            sources,
            backed: people.length > 0,
            data: {
                team: {
                    objective: clip(`Điều tra sự cố ${c.incidentId}: ${c.header.symptomShortText || 'chưa mô tả'}.`, 260),
                    selectionMethod: people.length ? 'Current case team' : 'Roles only - assignment required',
                    problemCapabilities: ['Đọc nhật ký và kiểm tra thiết bị', 'Quản lý chất lượng', 'Vận hành tại khoa'],
                    selectionRationale: 'Cần người đọc được nhật ký thiết bị, người nắm quy trình của khoa và người kiểm soát hồ sơ chất lượng.',
                    roster,
                    readinessStatus: people.length ? 'Ready' : 'Needs assignment',
                    readinessRationale: people.length ? 'Đã có nhóm được ghi trong hồ sơ sự cố.' : 'Chưa có người nào được phân công cho hồ sơ này.',
                    uncoveredCapabilities: people.length ? [] : roles,
                    sourceSummary: people.length ? 'Lấy từ nhóm đã ghi trong hồ sơ sự cố.' : 'Chỉ nêu vai trò; hồ sơ chưa ghi người tham gia.',
                },
                sources,
            },
        };
    },
    D2: (c) => {
        const where = [c.asset.equipmentId || 'chưa ghi mã', c.asset.departmentName].filter(Boolean).join(', ');
        const statement = clip(
            `${c.header.symptomShortText || 'Chưa mô tả hiện tượng'}. Thiết bị: ${where}.`
            + `${c.asset.errorCode ? ` Mã lỗi: ${c.asset.errorCode}.` : ''} ${downtimeLine(c)}`,
            600,
        );
        const sources = ['header.symptomShortText', 'asset.equipmentId', ...sourcePaths(c), ...c.observations.map((o) => `observations.${o.observationId}`)];
        return {
            summary: clip(`${c.header.symptomShortText || 'Sự cố chưa mô tả'} (${c.asset.equipmentId || 'chưa ghi mã thiết bị'}).`, 320),
            lines: [`Dữ kiện: ${statement}`, ...failing(c).map((x) => `Dữ kiện: ${checkFact(x)}`), ...c.timeline.conflicts.map(() => 'Chưa xác minh: các nguồn mâu thuẫn, cần người xác nhận.')],
            sources,
            backed: c.sources.length > 0 || c.observations.length > 0,
            data: {
                problem: {
                    statement,
                    what: [c.header.symptomShortText, c.asset.errorCode].filter(Boolean).join(' · ') || 'Chưa ghi nhận',
                    // Required by the form, so filled here; postProcess rewrites both from the record.
                    where,
                    extent: c.header.affectedCount === null
                        ? 'Chưa ghi nhận số lượng bị ảnh hưởng.'
                        : `${c.header.affectedCount} ${c.header.affectedUnit ?? ''}`.trim(),
                    who: c.responsibility.reportedBy || 'Chưa ghi người báo',
                    impact: c.header.operationalImpact || 'Chưa ghi nhận ảnh hưởng',
                    gaps: c.gaps,
                },
                sources,
            },
        };
    },
    D3: (c) => {
        const actions = actionRows(c.actions.containment, [
            { action: `Treo nhãn tạm ngừng cho ${c.asset.equipmentId || 'thiết bị liên quan'} và chờ người có thẩm quyền đánh giá.`, owner: 'Kỹ sư thiết bị' },
            { action: 'Chuyển công việc bị ảnh hưởng sang phương án dự phòng theo quy trình của khoa.', owner: 'Trưởng khoa hoặc người được phân công' },
        ]);
        const sources = c.actions.containment.map((_, i) => `actions.containment#${i + 1}`);
        return {
            summary: c.actions.containment.length ? 'Biện pháp tạm thời theo hồ sơ.' : 'Đề xuất biện pháp tạm thời, chờ người duyệt.',
            lines: actions.map((a) => `${a.origin === 'recorded' ? 'Đã ghi' : 'Đề xuất'}: ${a.action}`),
            actionItems: actions.map((a) => a.action),
            sources,
            backed: c.actions.containment.length > 0,
            data: { containment: { actions, gaps: c.actions.containment.length ? [] : ['Hồ sơ chưa ghi biện pháp tạm thời nào.'] }, sources },
        };
    },
    D4: (c) => {
        const bad = failing(c);
        const statement = c.rootCause
            ? clip(`Nguyên nhân gốc đã ghi trong hồ sơ (${c.rootCause.category}): ${c.rootCause.description}`, 320)
            : evidenced(c) && bad.length
                ? clip(`${HYPOTHESIS} bất thường ở mục "${bad[0].checkItem}" có thể liên quan đến sự cố; cần kiểm chứng.`, 320)
                : `${INSUFFICIENT} để xác định nguyên nhân gốc.`;
        const fiveWhy = c.fiveWhy.map((r) => ({ step: r.stepNo, why: r.question, answer: r.answer, evidence: r.evidenceCitation }));
        const board = CATEGORIES.map((category) => {
            const recorded = c.ishikawa.find((r) => r.category === category);
            const measured = !recorded && category === 'Machine' && bad.length ? bad.map(checkFact).join('; ') : '';
            return {
                category,
                finding: recorded?.description || clip(measured, 220) || 'Chưa đánh giá',
                isRootCause: c.rootCause?.category === category,
                source: recorded ? 'recorded' : 'proposed',
            };
        });
        const sources = [
            ...(c.rootCause ? ['rootCause'] : []),
            ...c.ishikawa.map((r) => `ishikawa.${r.category}`),
            ...c.fiveWhy.map((_, i) => `fiveWhy#${i + 1}`),
            ...c.checks.map((_, i) => `checks#${i + 1}`),
            ...c.sources.filter((s) => s.kind === 'device-log').map((s) => `sources.${s.sourceId}`),
        ];
        return {
            summary: clip(statement, 320),
            lines: [
                statement,
                ...bad.map((x) => `Bằng chứng: ${checkFact(x)}`),
                c.asset.errorCode ? `Bằng chứng: thiết bị báo mã ${c.asset.errorCode}.` : '',
                `Kiểm tra độc lập: chế độ MOCK không suy luận nguyên nhân.`,
            ],
            sources,
            backed: Boolean(c.rootCause),
            data: {
                rootCause: {
                    statement,
                    fiveWhy,
                    ishikawaBoard: board,
                    evidenceGaps: c.rootCause ? [] : ['Kiểm chứng nguyên nhân bằng số đo và nhật ký thiết bị.', ...(evidenced(c) ? [] : ['Số đo kiểm tra thiết bị', 'Nhật ký thiết bị'])],
                },
                sources,
            },
        };
    },
    D5: (c) => {
        const actions = actionRows(c.actions.corrective, [{
            action: c.rootCause
                ? `Lập hành động khắc phục cho nguyên nhân đã ghi ở nhánh ${c.rootCause.category}.`
                : 'Kiểm chứng nguyên nhân trước khi chọn hành động khắc phục.',
            owner: 'Kỹ sư thiết bị',
        }]);
        const sources = c.actions.corrective.map((_, i) => `actions.corrective#${i + 1}`);
        return {
            summary: c.actions.corrective.length ? 'Hành động khắc phục theo hồ sơ.' : 'Đề xuất bước tiếp theo, chưa thực hiện.',
            lines: actions.map((a) => `${a.origin === 'recorded' ? 'Đã ghi' : 'Đề xuất'}: ${a.action}`),
            actionItems: actions.map((a) => a.action),
            sources,
            backed: c.actions.corrective.length > 0,
            data: { corrective: { actions }, sources },
        };
    },
    D6: (c) => {
        const plan = (c.checks.length ? c.checks : [{ checkItem: 'Số lần sự cố lặp lại trên thiết bị', limitText: '' }]).map((x) => ({
            measure: x.checkItem,
            sampleSize: UNKNOWN_BY,
            period: UNKNOWN_BY,
            acceptanceCriterion: x.limitText || UNKNOWN_BY,
            signOff: 'Phòng Quản lý chất lượng',
        }));
        const sources = c.checks.map((_, i) => `checks#${i + 1}`);
        return {
            summary: 'Kế hoạch xác minh; chưa có kết quả xác minh.',
            lines: plan.map((p) => `Đo: ${p.measure}. Tiêu chí: ${p.acceptanceCriterion}.`),
            sources,
            backed: false,
            data: {
                verification: {
                    objective: 'Xác minh hành động khắc phục có ngăn sự cố tái diễn hay không; kết quả do người phụ trách ghi.',
                    plan,
                    evidenceStatus: 'No evidence yet',
                },
                sources,
            },
        };
    },
    D7: (c) => {
        const actions = actionRows(c.actions.preventive, [{
            action: 'Rà soát lịch bảo trì và điểm kiểm tra hằng ngày của thiết bị khi có kết luận điều tra.',
            owner: 'Phòng Vật tư – Thiết bị y tế',
        }]);
        const sources = [...c.actions.preventive.map((_, i) => `actions.preventive#${i + 1}`), ...(c.risk ? ['risk.riskId'] : [])];
        return {
            summary: c.actions.preventive.length ? 'Phòng ngừa theo hồ sơ.' : 'Đề xuất phòng ngừa, chờ người duyệt.',
            lines: actions.map((a) => `${a.origin === 'recorded' ? 'Đã ghi' : 'Đề xuất'}: ${a.action}`),
            actionItems: actions.map((a) => a.action),
            sources,
            backed: c.actions.preventive.length > 0 || Boolean(c.risk),
            data: {
                preventive: {
                    actions,
                    fmea: { fmeaId: c.risk?.riskId ?? '', description: c.risk?.description ?? 'Chưa liên kết mục sổ rủi ro.', change: 'Người phụ trách xem xét sau điều tra.' },
                },
                sources,
            },
        };
    },
    D8: (c) => {
        const openItems = [...c.gaps, 'Đóng hồ sơ 8D không đồng nghĩa với cho phép đưa thiết bị vào sử dụng.'];
        const sources = c.lessonsLearned ? ['lessonsLearned'] : ['gaps'];
        return {
            summary: 'Tổng kết việc còn mở; chưa quyết định đóng hồ sơ.',
            lines: openItems,
            sources,
            backed: Boolean(c.lessonsLearned),
            data: {
                closure: {
                    lessonsWhatWorked: c.lessonsLearned?.whatWorked || 'Chưa ghi nhận; nhóm điều tra cần bổ sung.',
                    lessonsWhatDidNot: c.lessonsLearned?.whatDidnt || 'Chưa ghi nhận; nhóm điều tra cần bổ sung.',
                    openItems,
                },
                sources,
            },
        };
    },
};

function disciplineAnswer(prompt: string): unknown {
    const code = prompt.match(new RegExp(`${SECTION.targetDiscipline} (D[1-8])`))?.[1] as DisciplineCode | undefined;
    const context = readJsonBlock<PromptCase>(prompt, SECTION.caseContext);
    if (!code || !context) return { mock: true };
    const body = STEPS[code](context);
    return {
        code,
        sequence: Number(code.slice(1)),
        summary: body.summary,
        content: clip(bullets(body.lines), 1600),
        actionItems: body.actionItems ?? [],
        sources: body.sources.slice(0, 15),
        confidence: body.backed ? 0.5 : 0.3,
        dataBacked: body.backed,
        data: body.data,
    };
}

function independentAnswer(prompt: string): unknown {
    const evidence = readJsonBlock<Pick<PromptCase, 'checks' | 'sources'>>(prompt, SECTION.blindEvidence);
    const facts = (evidence?.checks ?? []).filter((x) => x.outOfLimit).map(checkFact);
    return {
        rootCauseCategory: null,
        rootCauseStatement: `${INSUFFICIENT}: chế độ MOCK không suy luận nguyên nhân.`,
        supportingEvidence: facts,
        contradictingEvidence: [],
        derivedFiveWhy: [],
        branchReview: ISHIKAWA_CATEGORIES.map((category) => ({ category, verdict: 'untested', fact: '' })),
        contradictionCheck: '',
        runnerUpCategory: null,
        runnerUpReason: null,
        confidence: 0,
        evidenceGaps: ['Cần mô hình AI thật hoặc kỹ sư phân tích bằng chứng.'],
    };
}

function summaryAnswer(prompt: string): unknown {
    const c = readJsonBlock<PromptCase>(prompt, SECTION.caseContext);
    if (!c) return { internalSummary: NOTICE };
    return {
        internalSummary: [
            NOTICE,
            `Sự cố ${c.incidentId}: ${c.header.symptomShortText || 'chưa mô tả'} (${c.asset.equipmentId || 'chưa ghi mã thiết bị'}).`,
            downtimeLine(c),
            c.rootCause ? `Nguyên nhân gốc đã ghi ở nhánh ${c.rootCause.category}.` : 'Nguyên nhân gốc chưa được ghi nhận.',
        ].join(' '),
    };
}

function answer(messages: Array<{ role: string; content: unknown }>, config?: { responseSchema?: unknown }): unknown {
    const prompt = String(messages.find((m) => m.role === 'user')?.content ?? '');
    const shape = (config?.responseSchema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
    if (shape.rootCauseCategory) return independentAnswer(prompt);
    // No ranking is offered: judging relevance needs a model.
    if (shape.rankings) return { queryAnalysis: 'MOCK: không xếp hạng lại.', rankings: [] };
    if (shape.fields) return { fields: [] };
    if (shape.internalSummary) return summaryAnswer(prompt);
    if (shape.dataBacked) return disciplineAnswer(prompt);
    return { mock: true };
}

export function createMockProvider(): LlmProvider {
    return {
        name: MOCK_PROVIDER_NAME,
        async complete(messages: Array<{ role: string; content: unknown }>, config?: { responseSchema?: unknown }) {
            return { content: JSON.stringify(answer(messages, config)), finishReason: 'stop', usage: { totalTokens: 0 } };
        },
        async completeWithTools() {
            return { content: JSON.stringify({ mock: true }), finishReason: 'stop' };
        },
        // No vector rather than a zero vector, so callers can tell "none" from "junk".
        async embed() {
            return [];
        },
        async batchEmbed(texts: string[]) {
            return texts.map(() => []);
        },
    } as unknown as LlmProvider;
}
