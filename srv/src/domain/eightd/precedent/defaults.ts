/**
 * Default retrieval and step-prompt configuration.
 *
 * Seeded by code at start-up, only where rows are missing, so what an admin
 * edits on screen survives a redeploy (a CSV in `db/data/` would overwrite it).
 */

import type { Criterion } from './scoring';
import { DEFAULT_COMBINED_PROMPT, DEFAULT_DISCIPLINE_GUIDE } from '../prompts';

type DefaultCriterion = Criterion & { description: string; sourceTable: string };

const exact = (
    criterionKey: string,
    label: string,
    sourceField: string,
    weight: number,
    sortOrder: number,
    description: string,
): DefaultCriterion =>
    Object.freeze({
        criterionKey, label, description, sourceTable: `HistoricalCases.${sourceField}`, sourceField,
        matchType: 'exact', weight, fallbackField: null, fallbackMatch: null, fallbackWeight: null,
        enabled: true, sortOrder,
    });

/**
 * With the threshold of 6 below, equipment class plus department is never
 * enough: a precedent needs the same error code, or the same kind of equipment
 * together with the same incident type, model or symptom.
 */
export const DEFAULT_CRITERIA: readonly DefaultCriterion[] = Object.freeze([
    exact('errorCode', 'Trùng mã lỗi', 'errorCode', 4, 10,
        'Cùng mã lỗi do thiết bị báo.'),
    exact('equipmentClass', 'Cùng loại thiết bị', 'equipmentClass', 2, 20,
        'Cùng loại thiết bị, ví dụ máy sinh hóa hoặc tủ lạnh bảo quản.'),
    exact('equipmentModel', 'Cùng model thiết bị', 'equipmentModel', 2, 30,
        'Cùng model thiết bị.'),
    exact('incidentType', 'Cùng loại sự cố', 'incidentTypeCode', 2, 40,
        'Cùng loại sự cố trong danh mục.'),
    Object.freeze({
        ...exact('symptom', 'Triệu chứng tương tự', 'symptomShortText', 3, 50,
            'Mô tả hiện tượng có ít nhất hai từ khóa chung.'),
        matchType: 'keyword',
    }),
    exact('department', 'Cùng khoa/phòng', 'departmentId', 1, 60,
        'Cùng khoa hoặc phòng.'),
    Object.freeze({
        criterionKey: 'semantic',
        label: 'Mô tả gần nghĩa',
        description:
            'Độ gần nghĩa giữa hai bản mô tả sự cố (embedding). Chỉ tham gia khi đã cấu hình nhà cung cấp embedding.',
        sourceTable: 'HistoricalCases.searchText (embedding)',
        sourceField: 'embedding',
        matchType: 'cosine',
        weight: 5,
        fallbackField: null,
        fallbackMatch: null,
        fallbackWeight: null,
        // shortcut: floor measured on the previous corpus, re-measure with scripts/measure-similarity.mjs once a real embedding model is chosen.
        minSimilarity: 0.7,
        enabled: true,
        sortOrder: 70,
    }),
]);

export const DEFAULT_RETRIEVAL_SETTINGS = Object.freeze({
    ID: 'GLOBAL',
    minScore: 6,
    topN: 3,
    closedOnly: true,
});

const rerank = (label: string, description: string): DefaultCriterion =>
    Object.freeze({
        criterionKey: 'rerank',
        label,
        description,
        sourceTable: 'LLM re-rank (stage 2)',
        sourceField: '',
        matchType: 'rerank',
        weight: 3,
        fallbackField: null,
        fallbackMatch: null,
        fallbackWeight: null,
        minSimilarity: 0.5,
        // Off until evaluated on real data: it costs one model call per search.
        enabled: false,
        sortOrder: 80,
    });

/** Separate profiles for D4 and D5 so each can ask its own re-rank question. */
export const RERANK_PROFILE_SPECS: readonly {
    profileKey: string;
    label: string;
    profileDescription: string;
    stepCode: 'D4' | 'D5';
    minScore?: number;
    criterion: DefaultCriterion;
}[] = Object.freeze([
    Object.freeze({
        profileKey: 'diagnosis',
        label: 'Chẩn đoán (D4)',
        profileDescription: 'Bản sao của Default cho D4, có thêm tiêu chí xếp hạng lại theo cơ chế hỏng (đang tắt).',
        stepCode: 'D4' as const,
        criterion: rerank(
            'Xếp hạng theo cơ chế hỏng',
            'Xếp hạng theo cùng cơ chế hỏng: hai sự cố có hỏng theo cùng một cách vì cùng một lý do kỹ thuật hay không. '
            + 'Bỏ qua sự trùng hợp bề ngoài về mã hay tên khoa.',
        ),
    }),
    Object.freeze({
        profileKey: 'corrective',
        label: 'Khắc phục (D5)',
        profileDescription: 'Bản sao của Default cho D5, có thêm tiêu chí xếp hạng lại theo hành động khắc phục (đang tắt).',
        stepCode: 'D5' as const,
        criterion: rerank(
            'Xếp hạng theo hành động',
            'Xếp hạng theo mức độ hành động khắc phục của sự cố cũ có thể gỡ được nguyên nhân tương tự ở sự cố đang mở.',
        ),
    }),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Form schemas
// ─────────────────────────────────────────────────────────────────────────────

const structuredField = (key: string, label: string, widget: string, dataType: string, colSpan: number, constraints: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ key, label, widget, dataType, colSpan, constraints, ...extra });
const group = (id: string, label: string, fieldKeys: string[]) => ({ id, label, fieldKeys, width: '100', columns: 12, order: 10 });
const stringList = { items: { type: 'string' } };
const text = (maxLength: number, description: string) => ({ type: 'string', maxLength, description });
const sourcesField = (constraints: Record<string, unknown> = {}) =>
    structuredField('sources', 'Nguồn và truy vết', 'evidence-list', 'array', 12, constraints, stringList);

/** Rows of D3, D5 and D7. `origin` keeps recorded work apart from proposals. */
const actionItems = (protection: boolean) => ({
    items: {
        type: 'object',
        properties: {
            action: text(240, 'Hành động, mở đầu bằng động từ chỉ việc chính. Không ghi người làm, trạng thái hay lý do.'),
            owner: text(120, 'Thành viên nhóm D1 hoặc một vai trò; chưa có thì "Chưa phân công".'),
            status: { type: 'string', enum: ['Planned', 'In Process', 'Done', 'Verified'] },
            origin: text(60, 'recorded, proposed hoặc precedents#N.'),
            ...(protection ? { protection: text(200, 'Một dòng: hành động này bảo vệ điều gì.') } : {}),
        },
    },
});

const D1_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('team.objective', 'Mục tiêu nhóm', 'callout', 'string', 12, { required: true, minLength: 20, maxLength: 260 }),
    structuredField('team.selectionMethod', 'Cách chọn nhóm', 'status', 'string', 4, { required: true, enum: ['Current case team', 'Precedent recommendation', 'Hybrid', 'Roles only - assignment required'] }),
    structuredField('team.problemCapabilities', 'Chức năng cần cho sự cố', 'tag-selector', 'array', 8, { required: true, minItems: 1 }, stringList),
    structuredField('team.selectionRationale', 'Căn cứ lập nhóm', 'markdown', 'string', 12, { required: true, minLength: 60, maxLength: 1600 }),
    structuredField('team.roster', 'Đề xuất của AI', 'ai-suggest', 'array', 12, { required: true, minItems: 1 }, { items: { type: 'object', properties: {
        name: text(120, 'Chỉ tên người, hoặc "Unassigned".'),
        organizationalRole: text(120, 'Chức danh trong tổ chức.'),
        assigned8DRole: text(60, 'Vai trò trong hồ sơ 8D này.'),
        caseResponsibility: text(200, 'Trách nhiệm trong sự cố này.'),
        selectionReason: text(220, 'Một câu vì sao chọn.'),
        servedOnCount: { type: 'integer', description: 'Số tiền lệ đạt ngưỡng mà người này từng tham gia.' },
        sourceType: { type: 'string', enum: ['current_case', 'precedent', 'unassigned'] },
        sourcePath: text(80, 'team.leader, team.members#N, precedents#N.team#M hoặc gaps#N.'),
        sourceCase: text(60, 'Mã sự cố tiền lệ, nếu lấy từ tiền lệ.'),
    }, required: ['name', 'organizationalRole', 'assigned8DRole', 'caseResponsibility', 'selectionReason', 'sourceType', 'sourcePath'] } }),
    // Filled by a person; declared here because Data Schema and form must match.
    structuredField('team.assignedRoster', 'Nhóm đã chốt', 'decision-table', 'array', 12, {}, { xSource: 'manual_input', description: 'Do người dùng điền trên màn hình báo cáo. AI không ghi ô này.', items: { type: 'object', properties: { partnerId: { type: 'string' }, partnerName: { type: 'string' }, functionTitle: { type: 'string' }, partnerRole: { type: 'string', enum: ['8D Team Leader', '8D Team Member'] } } } }),
    structuredField('team.readinessStatus', 'Mức sẵn sàng', 'status', 'string', 3, { required: true, enum: ['Ready', 'Partial', 'Needs assignment'] }),
    structuredField('team.readinessRationale', 'Đánh giá mức sẵn sàng', 'markdown', 'string', 9, { required: true, minLength: 30, maxLength: 500 }),
    structuredField('team.uncoveredCapabilities', 'Chức năng còn thiếu', 'warning-list', 'array', 6, {}, stringList),
    structuredField('team.sourceSummary', 'Đề xuất nhóm dựa trên đâu', 'markdown', 'string', 6, { required: true, minLength: 30, maxLength: 500 }),
    structuredField('team.suggestionStatus', 'Trạng thái đề xuất', 'callout', 'string', 12, {}),
    sourcesField({ pattern: '^(team\\.|precedents#)' }),
], groups: [group('d1-decision-table', 'Nhóm 8D', ['team.assignedRoster', 'team.suggestionStatus'])] }, null, 2);

const D2_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('problem.statement', 'Phát biểu vấn đề', 'problem-statement', 'string', 12, { required: true, minLength: 30, maxLength: 600 }),
    // Kept apart from the AI draft so both remain comparable.
    structuredField('problem.statementOverride', 'Phát biểu vấn đề (đã sửa)', 'text', 'string', 12, {}, { xSource: 'manual_input', description: 'Do người dùng sửa trên màn hình. AI không ghi ô này.' }),
    ...[['what', 'Cái gì'], ['where', 'Ở đâu'], ['when', 'Khi nào'], ['who', 'Ai'], ['how', 'Bằng cách nào'], ['extent', 'Bao nhiêu']].map(([key, label]) => structuredField(`problem.${key}`, label, 'w2h-cell', 'string', 4, ['what', 'where', 'extent'].includes(key) ? { required: true } : {})),
    structuredField('problem.impact', 'Ảnh hưởng vận hành', 'text', 'string', 12, {}),
    structuredField('problem.is', 'Là (Is)', 'is-box', 'array', 6, {}, stringList),
    structuredField('problem.isNot', 'Không là (Is not)', 'isnot-box', 'array', 6, {}, stringList),
    structuredField('problem.isIsNotStatus', 'Trạng thái Is / Is-Not', 'callout', 'string', 12, {}),
    structuredField('problem.isIsNotBasis', 'Căn cứ Is / Is-Not', 'markdown', 'string', 12, {}),
    structuredField('problem.measuredEvidence', 'Số đo làm bằng chứng', 'table', 'array', 12, {}, { items: { type: 'object', properties: {
        characteristic: text(120, 'Chỉ tên mục kiểm tra.'),
        measured: text(60, 'Chỉ giá trị đo kèm đơn vị.'),
        specification: text(60, 'Chỉ giới hạn đã ghi kèm đơn vị.'),
        assessment: text(120, 'Chỉ kết luận đạt, không đạt hoặc chưa kết luận được.'),
    } } }),
    structuredField('problem.gaps', 'Dữ kiện còn thiếu', 'warning-list', 'array', 12, {}, stringList),
    sourcesField(),
], groups: [group('d2-ai-result', 'Mô tả sự cố', ['problem.statement', 'problem.what', 'problem.where', 'problem.when', 'problem.who', 'problem.how', 'problem.extent', 'problem.is', 'problem.isNot', 'problem.isIsNotStatus', 'problem.isIsNotBasis'])] }, null, 2);

const D3_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('containment.actions', 'Biện pháp tạm thời', 'action-cards', 'array', 12, { required: true, minItems: 1 }, actionItems(false)),
    structuredField('containment.gaps', 'Điểm chưa được che chắn', 'warning-list', 'array', 12, {}, stringList),
    sourcesField(),
], groups: [group('d3-ai-result', 'Kế hoạch ngăn chặn tạm thời', ['containment.actions', 'containment.gaps', 'sources'])] }, null, 2);

const D4_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('rootCause.statement', 'Nguyên nhân gốc', 'ai-draft', 'string', 12, { required: true, minLength: 10, maxLength: 320 }),
    // Item-level `required` stops the model from returning half-filled rows.
    structuredField('rootCause.ishikawaBoard', 'Ishikawa', 'ishikawa-grid', 'array', 12, { required: true, minItems: 6 }, { description: 'Mỗi nhánh 6M một dòng kết luận ngắn; nhánh chưa kiểm tra ghi "Chưa đánh giá".', items: { type: 'object', properties: {
        category: { type: 'string', enum: ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'] },
        finding: text(220, 'Kết luận ngắn cho nhánh này, không phải danh sách việc cần thu thập.'),
        isRootCause: { type: 'boolean', description: 'True cho nhiều nhất một nhánh, chỉ khi hồ sơ đã đánh dấu.' },
        source: { type: 'string', enum: ['recorded', 'proposed'] },
    }, required: ['category', 'finding', 'isRootCause', 'source'] } }),
    structuredField('rootCause.fiveWhy', 'Chuỗi 5 Why', 'why-chain', 'array', 12, { required: true, minItems: 1 }, { items: { type: 'object', properties: {
        step: { type: 'integer', description: 'Thứ tự, bắt đầu từ 1.' },
        why: text(140, 'Chỉ câu hỏi, kết thúc bằng dấu hỏi.'),
        answer: text(200, 'Chỉ câu trả lời, một câu.'),
        evidence: text(200, 'Đường dẫn dữ kiện chứng minh câu trả lời.'),
    }, required: ['step', 'why', 'answer', 'evidence'] } }),
    structuredField('rootCause.evidenceGaps', 'Bằng chứng còn thiếu', 'warning-list', 'array', 12, {}, stringList),
    sourcesField(),
], groups: [group('d4-ai-result', 'Phân tích nguyên nhân gốc', ['rootCause.statement', 'rootCause.ishikawaBoard', 'rootCause.fiveWhy', 'rootCause.evidenceGaps', 'sources'])] }, null, 2);

const D5_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('corrective.actions', 'Hành động khắc phục', 'action-cards', 'array', 12, { required: true, minItems: 1 }, actionItems(true)),
    sourcesField(),
], groups: [group('d5-ai-result', 'Kế hoạch khắc phục', ['corrective.actions'])] }, null, 2);

const D6_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('verification.objective', 'Mục tiêu xác minh', 'callout', 'string', 12, { required: true, maxLength: 260 }),
    structuredField('verification.plan', 'Kế hoạch xác minh', 'table', 'array', 12, { required: true, minItems: 1 }, { items: { type: 'object', properties: {
        measure: text(200, 'Một dòng.'),
        sampleSize: text(80, 'Chỉ cỡ mẫu.'),
        period: text(60, 'Chỉ thời gian theo dõi.'),
        acceptanceCriterion: text(220, 'Tiêu chí chấp nhận bám vào giới hạn đã ghi.'),
        signOff: text(120, 'Chỉ vai trò ký xác nhận.'),
    } } }),
    structuredField('verification.evidenceStatus', 'Tình trạng bằng chứng', 'status', 'string', 4, { required: true, enum: ['No evidence yet', 'Partially verified', 'Verified'] }),
    sourcesField(),
], groups: [group('d6-ai-result', 'Kế hoạch xác minh hiệu quả', ['verification.objective', 'verification.plan'])] }, null, 2);

const D7_FORM_SCHEMA = JSON.stringify({ fields: [
    structuredField('preventive.actions', 'Hành động phòng ngừa', 'action-cards', 'array', 12, { required: true, minItems: 1 }, actionItems(true)),
    structuredField('preventive.fmea', 'Mục sổ rủi ro thiết bị cần cập nhật', 'fmea-link', 'object', 12, {}, { properties: { fmeaId: { type: 'string' }, description: { type: 'string' }, change: { type: 'string' }, currentRating: { type: 'string' }, proposedRating: { type: 'string' } } }),
    sourcesField(),
], groups: [group('d7-ai-result', 'Kế hoạch phòng ngừa', ['preventive.actions', 'preventive.fmea'])] }, null, 2);

const D8_FORM_SCHEMA = JSON.stringify({ fields: [
    // Computed from the review status of D1-D7: a model must never decide closure.
    structuredField('closure.gate', 'Điều kiện đóng hồ sơ', 'closure-gate', 'object', 12, {}, { xSource: 'manual_input', description: 'Tính từ trạng thái duyệt D1-D7. AI không ghi ô này.', properties: {} }),
    structuredField('closure.lessonsWhatWorked', 'Điều đã làm tốt', 'markdown', 'string', 6, { required: true, minLength: 20 }),
    structuredField('closure.lessonsWhatDidNot', 'Điều chưa tốt', 'markdown', 'string', 6, { required: true, minLength: 20 }),
    structuredField('closure.teamRecognition', 'Ghi nhận nhóm', 'markdown', 'string', 12, {}),
    structuredField('closure.openItems', 'Việc còn mở khi đóng', 'warning-list', 'array', 12, {}, stringList),
    sourcesField(),
], groups: [group('d8-ai-result', 'Tổng kết hồ sơ', ['closure.gate', 'closure.lessonsWhatWorked', 'closure.lessonsWhatDidNot', 'closure.teamRecognition'])] }, null, 2);

function outputDataSchemaFromForm(formSchemaJson: string): string {
    const form = JSON.parse(formSchemaJson) as { fields: Array<{ key: string; label?: string; dataType?: string; items?: unknown; properties?: unknown; xSource?: string; description?: string; constraints?: { required?: boolean; enum?: unknown[] } }> };
    const schema: { type: 'object'; properties: Record<string, Record<string, unknown>>; required: string[]; additionalProperties: false } = { type: 'object', properties: {}, required: [], additionalProperties: false };
    for (const field of form.fields) {
        // A field without `xSource` is written by the AI.
        schema.properties[field.key] = { type: field.dataType ?? 'string', title: field.label, description: field.description ?? 'AI sinh từ dữ kiện của hồ sơ.', 'x-source': field.xSource ?? 'ai_enrichment', items: field.items, properties: field.properties, enum: field.constraints?.enum };
        if (field.constraints?.required) schema.required.push(field.key);
    }
    return JSON.stringify(schema, null, 2);
}

// ─────────────────────────────────────────────────────────────────────────────
// Step prompts
// ─────────────────────────────────────────────────────────────────────────────

/** D3, D5 and D7 produce actions: the task code comes from rules, never from the model. */
const TASK_CODE_MECHANICS = [
    'Mệnh đề đầu của mỗi hành động phải nói việc chính; việc phụ để sau dấu phẩy hoặc "sau đó".',
    'Không tự xuất mã tác vụ, nhóm mã hay ngày hạn.',
].join('\n');

type Rule = Record<string, unknown>;
const sourceRule = (step: string, severity: 'error' | 'warning', paths: string, message: string): Rule =>
    ({ id: `${step}_SOURCES`, type: 'sourcePattern', severity, enabled: true, pattern: `^(${paths})`, message });
const dataBackedRule = (step: string, inputFields: string[], message: string): Rule =>
    ({ id: `${step}_DATA_BACKED`, type: 'dataBackedWhenInputPresent', severity: 'warning', enabled: true, inputFields, message });

const STEPS: ReadonlyArray<{
    stepCode: keyof typeof DEFAULT_DISCIPLINE_GUIDE;
    label: string;
    description: string;
    form: string;
    actions?: boolean;
    rules: Rule[];
}> = [
    {
        stepCode: 'D1', label: 'Lập nhóm', description: 'Đề xuất vai trò và người từ hồ sơ và tiền lệ.', form: D1_FORM_SCHEMA,
        rules: [
            { id: 'D1_GROUNDING', type: 'sourcePattern', severity: 'error', enabled: true, pattern: '^(team\\.|precedents#|directory#|header|asset|sources|gaps)', message: 'Người trong nhóm phải lấy từ hồ sơ, tiền lệ được trích dẫn hoặc danh bạ.' },
            dataBackedRule('D1', ['teamMembers', 'precedentTeams'], 'Không có dữ liệu nhóm trong hồ sơ lẫn tiền lệ.'),
        ],
    },
    {
        stepCode: 'D2', label: 'Mô tả sự cố', description: 'Phát biểu vấn đề, 5W2H, Is/Is-Not và số đo.', form: D2_FORM_SCHEMA,
        rules: [
            { id: 'D2_CITATIONS', type: 'citationRequired', severity: 'error', enabled: true, message: 'D2 phải có nguồn truy vết được.' },
            sourceRule('D2', 'warning', 'header|asset|sources|observations|timeline|checks|enrichment|gaps', 'Nguồn của D2 nằm ngoài dữ kiện mô tả sự cố.'),
        ],
    },
    {
        stepCode: 'D3', label: 'Ngăn chặn tạm thời', description: 'Biện pháp bảo vệ hoạt động khi nguyên nhân chưa rõ.', form: D3_FORM_SCHEMA, actions: true,
        rules: [
            sourceRule('D3', 'error', 'actions\\.containment|header|asset|sources|observations|timeline|checks|gaps|precedents#', 'Biện pháp phải dựa trên hành động đã ghi, dữ kiện của sự cố hoặc tiền lệ được trích dẫn.'),
            dataBackedRule('D3', ['actions', 'precedents'], 'Chưa có dữ liệu biện pháp trong hồ sơ lẫn tiền lệ.'),
        ],
    },
    {
        stepCode: 'D4', label: 'Nguyên nhân gốc', description: 'Chuỗi nhân quả, kiểm tra độc lập và bằng chứng còn thiếu.', form: D4_FORM_SCHEMA,
        rules: [
            sourceRule('D4', 'error', 'fiveWhy|ishikawa|rootCause|independent|precedents#|checks|sources|observations|timeline|gaps', 'Kết luận nguyên nhân phải có bằng chứng truy vết được.'),
        ],
    },
    {
        stepCode: 'D5', label: 'Khắc phục', description: 'Gắn từng hành động với bước nguyên nhân mà nó gỡ.', form: D5_FORM_SCHEMA, actions: true,
        rules: [
            sourceRule('D5', 'error', 'actions\\.corrective|rootCause|fiveWhy|ishikawa|independent|checks|sources|gaps|precedents#', 'Hành động khắc phục phải dẫn tới hành động đã ghi hoặc chuỗi nguyên nhân.'),
            dataBackedRule('D5', ['actions', 'precedents'], 'Chưa có dữ liệu khắc phục trong hồ sơ lẫn tiền lệ.'),
        ],
    },
    {
        stepCode: 'D6', label: 'Xác minh hiệu quả', description: 'Kế hoạch xác minh đo được; kết quả do người ghi.', form: D6_FORM_SCHEMA,
        rules: [
            sourceRule('D6', 'warning', 'actions|checks|rootCause|fiveWhy|timeline|sources|precedents#', 'Tiêu chí xác minh nên dẫn tới hành động và số đo.'),
        ],
    },
    {
        stepCode: 'D7', label: 'Phòng ngừa tái diễn', description: 'Hành động phòng ngừa và mục sổ rủi ro cần cập nhật.', form: D7_FORM_SCHEMA, actions: true,
        rules: [
            sourceRule('D7', 'error', 'actions\\.preventive|risk|rootCause|fiveWhy|ishikawa|gaps|precedents#', 'Hành động phòng ngừa phải dẫn tới hành động đã ghi, sổ rủi ro hoặc tiền lệ.'),
            dataBackedRule('D7', ['actions', 'risk', 'precedents'], 'Chưa có dữ liệu phòng ngừa để dựa vào.'),
        ],
    },
    {
        stepCode: 'D8', label: 'Đóng hồ sơ', description: 'Bài học và việc còn mở; điều kiện đóng do hệ thống tính.', form: D8_FORM_SCHEMA,
        rules: [
            sourceRule('D8', 'warning', 'lessonsLearned|actions|team|gaps|timeline', 'Kết luận nên dẫn tới bài học hoặc hành động đã ghi.'),
        ],
    },
];

export const DEFAULT_STEP_PROMPTS: readonly {
    stepCode: string;
    label: string;
    description: string;
    systemPrompt: string;
    inputSchemaJson?: string;
    combinedPrompt?: string;
    formSchemaJson?: string;
    constraintsJson?: string;
}[] = Object.freeze(STEPS.map((s) => Object.freeze({
    stepCode: s.stepCode,
    label: s.label,
    description: s.description,
    systemPrompt: DEFAULT_DISCIPLINE_GUIDE[s.stepCode],
    combinedPrompt: s.actions
        ? `${DEFAULT_COMBINED_PROMPT[s.stepCode]}\n${TASK_CODE_MECHANICS}`
        : DEFAULT_COMBINED_PROMPT[s.stepCode],
    inputSchemaJson: outputDataSchemaFromForm(s.form),
    formSchemaJson: s.form,
    constraintsJson: JSON.stringify({ enabled: true, rules: s.rules }, null, 2),
})));
