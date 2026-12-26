/** The last safety net: what a model says is held to what the record says. */

import { mapCase } from '../caseMapper';
import { normalizeFinding } from '../independentAnalysis';
import { postProcess, REMOVED_CLAIM, UNASSIGNED } from '../postProcess';
import { DEFAULT_STEP_PROMPTS } from '../precedent/defaults';
import { NO_TEAM_SUGGESTION, NOT_ASSESSED } from '../prompts';
import { DISCIPLINE_CODES, type CaseContext, type DisciplineCode, type DisciplineDraft } from '../types';
import { conflictIncident, investigatedIncident, openIncident, sparseIncident } from './healthcareFixtures';

const open = mapCase(openIncident());
const closed = mapCase(investigatedIncident());
const sparse = mapCase(sparseIncident());

const draft = (code: DisciplineCode, extra: Partial<DisciplineDraft> = {}): DisciplineDraft => ({
    code, sequence: Number(code.slice(1)), title: `Bước ${code}`, summary: 'Tóm tắt.', content: '- Nội dung.',
    actionItems: [], sources: ['header.symptomShortText'], confidence: 0.6, dataBacked: true, data: {}, ...extra,
});

const run = (
    disciplines: DisciplineDraft[],
    context: CaseContext = open,
    extra: { independent?: unknown; constraints?: string | Partial<Record<DisciplineCode, string>>; only?: DisciplineCode[]; summary?: string } = {},
) => postProcess(
    { internalSummary: extra.summary ?? '', disciplines },
    context, undefined, extra.independent, undefined, extra.constraints,
    extra.only ?? disciplines.map((d) => d.code),
);

const one = (d: DisciplineDraft, context: CaseContext = open, extra: Parameters<typeof run>[2] = {}) => {
    const out = run([d], context, extra);
    return { step: out.result.disciplines[0], data: out.result.disciplines[0].data as Record<string, any>, repairs: out.repairs.join('\n') };
};

describe('khung tám bước', () => {
    const all = DISCIPLINE_CODES.map((code) => draft(code, { dataBacked: false }));
    const full = (disciplines: DisciplineDraft[]) => postProcess({ internalSummary: '', disciplines }, open);

    it('đánh số và sắp lại theo thứ tự chuẩn', () => {
        const shuffled = [...all].reverse().map((d) => ({ ...d, sequence: 99 }));
        const { result } = full(shuffled);
        expect(result.disciplines.map((d) => [d.code, d.sequence])).toEqual(DISCIPLINE_CODES.map((c, i) => [c, i + 1]));
    });

    it('chèn placeholder, bỏ bản trùng và mã lạ', () => {
        const { result, repairs } = full([draft('D1', { summary: 'đầu' }), draft('D1', { summary: 'sau' }), draft('D9' as DisciplineCode)]);
        expect(result.disciplines).toHaveLength(8);
        expect(result.disciplines[0].summary).toBe('đầu');
        expect(result.disciplines[1]).toMatchObject({ code: 'D2', confidence: 0, dataBacked: false });
        expect(repairs.join('\n')).toContain('mã lạ, đã bỏ: D9');
        expect(repairs.join('\n')).toContain('Thiếu D2');
    });

    it('mảng rỗng cho ra đủ tám placeholder', () => {
        expect(full([]).result.disciplines.map((d) => d.dataBacked)).toEqual(Array(8).fill(false));
    });

    it('only giới hạn đúng bước được hỏi và giữ số thứ tự chuẩn', () => {
        const { result, repairs } = run([draft('D5')]);
        expect(result.disciplines.map((d) => [d.code, d.sequence])).toEqual([['D5', 5]]);
        expect(repairs.join('\n')).not.toContain('Thiếu D1');
    });
});

describe('làm sạch giá trị', () => {
    it('cắt summary quá dài', () => {
        expect(one(draft('D2', { summary: 'a'.repeat(800) })).step.summary).toHaveLength(500);
    });

    it.each([[7, 1], [-1, 0], ['cao' as unknown as number, 0]])('confidence %s thành %s', (given, expected) => {
        expect(one(draft('D2', { confidence: given })).step.confidence).toBe(expected);
    });

    it('điền tiêu đề khi model để trống', () => {
        expect(one(draft('D2', { title: '' })).step.title).toBe('Mô tả sự cố');
    });
});

describe('nguồn trích dẫn', () => {
    it('bỏ và nêu nguồn không tồn tại, cả trong data.sources', () => {
        const { step, data, repairs } = one(draft('D3', {
            sources: ['sources.S2', 'sources.S9', 'precedents#1'],
            data: { sources: ['observations.O1', 'observations.O77'] },
        }));
        expect(step.sources).toEqual(['sources.S2']);
        expect(data.sources).toEqual(['observations.O1']);
        expect(repairs).toContain('sources.S9');
        expect(repairs).toContain('precedents#1');
        expect(repairs).toContain('observations.O77');
    });

    it('không còn nguồn thì không còn được coi là có dữ liệu', () => {
        expect(one(draft('D2', { sources: ['bịa.ra'] })).step.dataBacked).toBe(false);
    });

    it('mẫu nguồn trong cấu hình áp cho cả hai danh sách', () => {
        const constraints = { D3: JSON.stringify({ rules: [{ type: 'sourcePattern', enabled: true, pattern: '^sources\\.' }] }) };
        const { step, data } = one(draft('D3', { sources: ['sources.S1', 'header'], data: { sources: ['header', 'sources.S2'] } }), open, { constraints });
        expect(step.sources).toEqual(['sources.S1']);
        expect(data.sources).toEqual(['sources.S2']);
    });

    it('D1 chỉ bỏ nguồn ngoài mẫu đã cấu hình, không theo một mẫu khác trong mã', () => {
        const d1 = DEFAULT_STEP_PROMPTS.find((prompt) => prompt.stepCode === 'D1')!;
        const { step } = one(draft('D1', { sources: ['team.leader', 'asset.departmentName', 'timeline'] }), closed, { constraints: { D1: d1.constraintsJson } });
        expect(step.sources).toEqual(['team.leader', 'asset.departmentName']);
    });
});

describe('dataBacked phải có dữ kiện ghi nhận', () => {
    it.each(['D3', 'D5', 'D7', 'D8'] as const)('%s trên case chưa ghi gì bị hạ', (code) => {
        expect(one(draft(code)).step.dataBacked).toBe(false);
    });

    it.each(['D3', 'D5', 'D7', 'D8'] as const)('%s trên case đã ghi được giữ', (code) => {
        expect(one(draft(code), closed).step.dataBacked).toBe(true);
    });

    it('D6 không bao giờ có dữ liệu, và kết quả xác minh do người ghi', () => {
        const { step, data } = one(draft('D6', {
            data: { verification: { effectiveness: { result: 'Effective' }, evidenceStatus: 'Verified' } },
        }), closed);
        expect(step.dataBacked).toBe(false);
        expect(data.verification).toEqual({ evidenceStatus: 'No evidence yet' });
    });

    it('D8 không mang điều kiện đóng do model tự đặt', () => {
        const { data } = one(draft('D8', { data: { closure: { gate: { open: true }, lessonsWhatWorked: 'x' } } }), closed);
        expect(data.closure).toEqual({ lessonsWhatWorked: 'x' });
    });
});

describe('model không được bịa', () => {
    const content = (text: string, context: CaseContext = open) => one(draft('D3', { content: text }), context).step.content;

    it('mã không có trong hồ sơ bị thay, mã có thật được giữ', () => {
        expect(content('Chuyển sang máy XN-SH-09, kiểm tra XN-SH-01.'))
            .toBe('Chuyển sang máy [mã không có trong hồ sơ], kiểm tra XN-SH-01.');
    });

    it('thời điểm không có trong hồ sơ bị thay', () => {
        expect(content('Máy dừng lúc 08:05 và lỗi lại lúc 13:30.'))
            .toBe('Máy dừng lúc 08:05 và lỗi lại lúc [thời điểm không có trong hồ sơ].');
    });

    it('thời gian ngừng chỉ lấy từ timeline', () => {
        expect(content('Thời gian ngừng khoảng 90 phút.')).toContain('42 phút');
        expect(content('Thời gian ngừng 42 phút.')).toBe('Thời gian ngừng 42 phút.');
        expect(content('Thời gian ngừng 45 phút.', mapCase(conflictIncident()))).toContain('chưa xác định');
    });

    it.each([
        'Thiết bị đủ điều kiện vận hành lại.',
        'Máy đã an toàn.',
        'Hành động đã được phê duyệt.',
        'Đã đóng hồ sơ.',
        'Cần kê đơn cho trường hợp này.',
        'Nguyên nhân gốc đã được xác nhận là bơm hỏng.',
    ])('lược câu vượt thẩm quyền: %s', (sentence) => {
        expect(content(sentence)).toBe(REMOVED_CLAIM);
    });

    it.each([
        'Thiết bị chưa được phép vận hành lại.',
        'Không đưa máy trở lại sử dụng trước khi người có thẩm quyền đánh giá.',
    ])('giữ câu phủ định: %s', (sentence) => {
        expect(content(sentence)).toBe(sentence);
    });

    it('các bộ lọc áp cả cho data, actionItems và tóm tắt', () => {
        const out = run([draft('D3', { actionItems: ['Đổi sang XN-SH-09'], data: { containment: { gaps: ['Máy đã an toàn.'] } } })], open, {
            summary: 'Thiết bị có thể sử dụng lại.',
        });
        const step = out.result.disciplines[0];
        expect(step.actionItems[0]).toContain('[mã không có trong hồ sơ]');
        expect((step.data as any).containment.gaps[0]).toBe(REMOVED_CLAIM);
        expect(out.result.internalSummary).toBe(REMOVED_CLAIM);
        expect(out.repairs.join('\n')).toContain('internalSummary');
    });
});

describe('D1 - người trong nhóm', () => {
    const roster = [{ name: 'Người Lạ', sourceType: 'current_case' }, { name: 'KTV Hóa sinh 1', sourceType: 'current_case' }];

    it('tên không có trong hồ sơ lẫn tiền lệ thành Unassigned', () => {
        const { data } = one(draft('D1', { data: { team: { roster: structuredClone(roster) } } }), closed);
        expect(data.team.roster.map((r: any) => r.name)).toEqual(['Unassigned', 'KTV Hóa sinh 1']);
    });

    it('không có ai để gợi ý thì nói rõ cần phân công', () => {
        const { data } = one(draft('D1', { data: { team: { roster: structuredClone(roster) } } }));
        expect(data.team.suggestionStatus).toBe(NO_TEAM_SUGGESTION);
        expect(data.team.selectionMethod).toBe('Roles only - assignment required');
    });
});

describe('D2 - mô tả lấy từ hồ sơ', () => {
    const invented = { problem: { when: 'lúc nửa đêm', where: 'kho', extent: '900 mẫu', statementOverride: 'x', measuredEvidence: [] } };

    it('ghi đè khi nào, ở đâu, bao nhiêu và số đo', () => {
        const { data } = one(draft('D2', { data: structuredClone(invented) }));
        expect(data.problem.when).toContain('Thời gian ngừng: 42 phút');
        expect(data.problem.where).toContain('XN-SH-01');
        expect(data.problem.extent).toBe('37 mẫu');
        expect(data.problem.measuredEvidence).toEqual([
            { characteristic: 'Áp suất kim hút', measured: '0.8 bar', specification: '1.2 – 1.6 bar', assessment: 'Không đạt' },
        ]);
        expect(data.problem).not.toHaveProperty('statementOverride');
    });

    it('mâu thuẫn thì nêu từng nguồn, không chọn', () => {
        const { data } = one(draft('D2', { data: structuredClone(invented) }), mapCase(conflictIncident()));
        expect(data.problem.when).toContain('các nguồn mâu thuẫn');
        expect(data.problem.when).toContain('Thời gian ngừng: chưa xác định');
    });
});

describe('D4 - cấu trúc do code dựng', () => {
    const board = (data: any) => data.rootCause.ishikawaBoard as any[];

    it('case đã điều tra: chép lại chuỗi đã ghi và chỉ đánh cờ nhánh đã ghi', () => {
        const { data } = one(draft('D4'), closed);
        expect(data.rootCause.fiveWhy).toHaveLength(2);
        expect(board(data)).toHaveLength(6);
        expect(board(data).filter((r) => r.isRootCause).map((r) => r.category)).toEqual(['Machine']);
        expect(data.rootCause.statement).toContain('đã ghi trong hồ sơ (Machine)');
    });

    it('bước thiếu câu trả lời được điền lại từ bản ghi, phần model viết được giữ', () => {
        const { data } = one(draft('D4', { data: { rootCause: { fiveWhy: [{ step: 1, why: 'Vì sao dừng?' }] } } }), closed);
        expect(data.rootCause.fiveWhy[0]).toMatchObject({ why: 'Vì sao dừng?', answer: 'Áp suất kim hút xuống dưới giới hạn' });
    });

    it('case chưa điều tra: model không được đánh dấu nguyên nhân gốc, kết luận là giả thuyết', () => {
        const { data, repairs } = one(draft('D4', {
            data: { rootCause: { statement: 'Bơm hút yếu.', ishikawaBoard: [{ category: 'Machine', finding: 'Bơm yếu', isRootCause: true }] } },
        }));
        expect(board(data).some((r) => r.isRootCause)).toBe(false);
        expect(board(data).filter((r) => r.finding === NOT_ASSESSED)).toHaveLength(5);
        expect(data.rootCause.statement).toBe('Giả thuyết (chưa xác minh): Bơm hút yếu.');
        expect(repairs).toContain('bỏ cờ nguyên nhân gốc');
    });

    it('không có bằng chứng: không ép 5-Why, không nhận kết luận của model', () => {
        const { data, step } = one(draft('D4', {
            data: { rootCause: { statement: 'Do phần mềm lỗi.', fiveWhy: [{ step: 1, why: 'Vì sao?', answer: 'Do phần mềm' }] } },
        }), sparse);
        expect(data.rootCause.fiveWhy).toEqual([]);
        expect(data.rootCause.statement.startsWith('Chưa đủ bằng chứng')).toBe(true);
        expect(data.rootCause.evidenceGaps.length).toBeGreaterThan(0);
        expect(step.dataBacked).toBe(false);
    });

    it('kiểm tra độc lập chỉ lấp chỗ trống, dưới dạng đề xuất, và cũng bị lọc', () => {
        const finding = normalizeFinding({
            rootCauseCategory: 'Machine',
            rootCauseStatement: 'Giả thuyết (chưa xác minh): đường hút tắc ở XN-SH-09.',
            derivedFiveWhy: [{ stepNo: 1, question: 'Vì sao áp suất thấp?', answer: 'Có thể do tắc', evidence: 'checks#1' }],
            evidenceGaps: ['Kiểm tra màng lọc'],
        });
        const { data, step } = one(draft('D4'), open, { independent: { finding } });
        expect(data.rootCause.fiveWhy).toHaveLength(1);
        expect(data.rootCause.evidenceGaps).toEqual(['Kiểm tra màng lọc']);
        expect(data.rootCause.statement).toContain('[mã không có trong hồ sơ]');
        expect(board(data).find((r) => r.category === 'Machine')).toMatchObject({ source: 'proposed', isRootCause: false });
        expect(step.sources).toContain('independent');
    });
});

describe('D3, D5, D7 - người thực hiện và mục rủi ro', () => {
    it('người lạ thành chưa phân công, thành viên được ghi kèm vai trò, vai trò được giữ', () => {
        const owners = ['Người Lạ', 'KTV Hóa sinh 1', 'Kỹ sư thiết bị', ''];
        const { data } = one(draft('D5', { data: { corrective: { actions: owners.map((owner) => ({ action: 'Kiểm tra', owner })) } } }), closed);
        expect(data.corrective.actions.map((a: any) => a.owner))
            .toEqual([UNASSIGNED, 'KTV Hóa sinh 1 (Kỹ thuật viên xét nghiệm)', 'Kỹ sư thiết bị', '']);
    });

    it('chỉ giữ mã rủi ro của hồ sơ', () => {
        const data = () => ({ preventive: { fmea: { fmeaId: 'RR-XN-999', description: 'tự đặt' } } });
        expect(one(draft('D7', { data: data() }), closed).data.preventive.fmea).toMatchObject({ fmeaId: 'RR-XN-007' });
        expect(one(draft('D7', { data: data() })).data.preventive.fmea.fmeaId).toBe('');
    });
});
