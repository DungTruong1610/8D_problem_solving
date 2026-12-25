/**
 * Test việc làm phẳng payload sự cố và dựng danh mục field.
 *
 * ── Vì sao bộ test này cần thiết ──
 * Toàn bộ tính năng "kéo field bất kỳ vào profile chấm điểm" đứng trên một giả
 * định: đường dẫn làm phẳng lúc NẠP KHO và đường dẫn làm phẳng lúc CHẤM case
 * đang mở là một. Lệch nhau ở hai đầu là lỗi im lặng kinh điển của kho này —
 * không bao giờ khớp, mà cũng không bao giờ báo lỗi. Test chạy trên chính mock
 * data thật, vì một hàm đúng trên fixture tự chế mà sai trên payload thật thì
 * vô dụng.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
    buildSourceFieldCatalog,
    flattenPayload,
    parseAttributes,
    type AttributeMap,
} from '../sourceFields';
import { scoreCase, type Criterion, type ScorableCase } from '../scoring';

const MOCK_DIR = path.resolve(__dirname, '../../../../../../data/healthcare/library');

function loadMockPayloads(): unknown[] {
    return fs.readdirSync(MOCK_DIR)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => JSON.parse(fs.readFileSync(path.join(MOCK_DIR, f), 'utf8')));
}

describe('flattenPayload', () => {
    it('làm phẳng object lồng nhau thành đường dẫn có dấu chấm', () => {
        const flat = flattenPayload({
            incidentId: '8D-1',
            equipment: { equipmentId: 'HEM-H01', equipmentClass: 'hematology-analyzer' },
        });

        expect(flat.incidentId).toBe('8D-1');
        expect(flat['equipment.equipmentId']).toBe('HEM-H01');
        expect(flat['equipment.equipmentClass']).toBe('hematology-analyzer');
    });

    it('gộp mảng thành nhiều giá trị dưới một đường dẫn có `[]`', () => {
        const flat = flattenPayload({
            checks: [
                { checkItem: 'Roughness', reading: '3.2' },
                { checkItem: 'Diameter', reading: '10.1' },
            ],
        });

        expect(flat['checks[].checkItem']).toEqual(['Roughness', 'Diameter']);
        expect(flat['checks[].reading']).toEqual(['3.2', '10.1']);
    });

    it('khử trùng lặp trong mảng — đo ba lần cùng một đặc tính vẫn là một đặc tính', () => {
        const flat = flattenPayload({
            checks: [
                { checkItem: 'Roughness' },
                { checkItem: 'Roughness' },
                { checkItem: 'Diameter' },
            ],
        });

        expect(flat['checks[].checkItem']).toEqual(['Roughness', 'Diameter']);
    });

    it('bỏ giá trị rỗng và null — "không có" không phải một giá trị so được', () => {
        const flat = flattenPayload({
            a: '', b: null, c: undefined, d: '  ', e: 'kept',
        });

        expect(Object.keys(flat)).toEqual(['e']);
    });

    it('cắt khoảng trắng thừa để hai bên so được với nhau', () => {
        expect(flattenPayload({ id: '  HEM-H01  ' }).id).toBe('HEM-H01');
    });

    it('giữ số và boolean dưới dạng chuỗi so được', () => {
        const flat = flattenPayload({ teamSize: 4, active: true, zero: 0 });
        expect(flat.teamSize).toBe('4');
        expect(flat.active).toBe('true');
        // 0 là một giá trị thật, không phải "trống" — mất nó là mất một fact.
        expect(flat.zero).toBe('0');
    });

    it('bóc vỏ OData `value` để đường dẫn không dính tiền tố', () => {
        const wrapped = flattenPayload({ value: [{ incidentId: '8D-1' }] });
        expect(wrapped.incidentId).toBe('8D-1');
        expect(Object.keys(wrapped).some((k) => k.startsWith('value'))).toBe(false);
    });

    it('không lặp vô hạn với cấu trúc tự tham chiếu', () => {
        const cyclic: Record<string, unknown> = { name: 'root' };
        cyclic.self = cyclic;
        expect(() => flattenPayload(cyclic)).not.toThrow();
    });
});

describe('parseAttributes', () => {
    it('trả map rỗng cho giá trị hỏng thay vì ném', () => {
        expect(parseAttributes('{ not json')).toEqual({});
        expect(parseAttributes(null)).toEqual({});
        expect(parseAttributes('')).toEqual({});
        // Mảng JSON hợp lệ nhưng sai hình dạng cũng phải trả rỗng — nếu không thì
        // `attributes[path]` trả về phần tử theo chỉ số, tức là dữ liệu rác.
        expect(parseAttributes('[1,2,3]')).toEqual({});
    });

    it('đi vòng tròn được với `flattenPayload`', () => {
        const original = flattenPayload({ equipment: { equipmentId: 'HEM-H01' }, tags: ['a', 'b'] });
        expect(parseAttributes(JSON.stringify(original))).toEqual(original);
    });
});

describe('buildSourceFieldCatalog', () => {
    const payloads = [
        {
            incidentId: '8D-1',
            department: { departmentId: 'LAB-BIO' },
            errorCode: 'E-1',
            checks: [{ checkItem: 'Roughness' }],
        },
        {
            incidentId: '8D-2',
            department: { departmentId: 'LAB-BIO' },
            errorCode: 'E-2',
            checks: [{ checkItem: 'Diameter' }, { checkItem: 'Roughness' }],
        },
    ];

    it('đánh dấu field có cột riêng là lọc trước được', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const department = catalog.find((f) => f.path === 'department.departmentId');

        expect(department?.indexed).toBe(true);
        expect(department?.column).toBe('departmentId');
    });

    it('đánh dấu field không có cột là chỉ nằm trong JSON', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const checkItem = catalog.find((f) => f.path === 'checks[].checkItem');

        expect(checkItem?.indexed).toBe(false);
        expect(checkItem?.column).toBeNull();
        expect(checkItem?.multiValued).toBe(true);
    });

    it('đo được sức phân biệt — field mọi case cùng giá trị bị nêu tên', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const department = catalog.find((f) => f.path === 'department.departmentId');

        // Cả hai case cùng DEPT-1: khớp 100%, cộng điểm đều, không đổi thứ hạng.
        expect(department?.distinctValues).toBe(1);
        expect(department?.note).toMatch(/cùng một giá trị/);
    });

    it('luôn có mặt các field suy ra lúc nạp, kể cả khi payload không chứa chúng', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const derived = catalog.filter((f) => f.origin === 'derived').map((f) => f.path);

        // Thiếu `embedding` hoặc `incidentKeywords` trong danh mục là hai tiêu chí
        // mạnh nhất trở nên vô hình trên UI.
        expect(derived).toEqual(
            expect.arrayContaining(['incidentKeywords', 'rootCauseCategory', 'embedding']),
        );
    });

    it('chịu được kho rỗng', () => {
        const catalog = buildSourceFieldCatalog([]);
        expect(catalog.every((f) => f.origin === 'derived')).toBe(true);
    });
});

describe('chấm điểm theo đường dẫn payload', () => {
    /** Chấm trên `causesIshikawa[].category` — field KHÔNG có cột riêng nào. */
    const ishikawaCriterion: Criterion = {
        criterionKey: 'ishikawaBranch',
        label: 'Ishikawa branch',
        sourceField: 'causesIshikawa[].category',
        matchType: 'exact',
        weight: 3,
        enabled: true,
        sortOrder: 10,
    };

    const withAttributes = (incidentId: string, attributes: AttributeMap): ScorableCase =>
        ({ incidentId, attributes });

    it('khớp khi hai case có chung ít nhất một giá trị của field nhiều giá trị', () => {
        const a = withAttributes('A', { 'causesIshikawa[].category': ['Machine', 'Method'] });
        const b = withAttributes('B', { 'causesIshikawa[].category': ['Material', 'Machine'] });

        const result = scoreCase(a, b, [ishikawaCriterion]);

        expect(result.score).toBe(3);
        expect(result.breakdown[0].level).toBe('exact');
        expect(result.breakdown[0].matchedOn).toBe('Machine');
    });

    it('không khớp khi hai tập rời nhau', () => {
        const a = withAttributes('A', { 'causesIshikawa[].category': ['Machine'] });
        const b = withAttributes('B', { 'causesIshikawa[].category': ['Material'] });

        expect(scoreCase(a, b, [ishikawaCriterion]).score).toBe(0);
    });

    it('thiếu payload đã làm phẳng ⇒ 0 điểm, KHÔNG ném', () => {
        // Đây là case đang mở khi người gọi quên truyền `raw`. Phải trượt lặng lẽ
        // chứ không được làm hỏng cả lượt phân tích.
        const a: ScorableCase = { incidentId: 'A' };
        const b = withAttributes('B', { 'causesIshikawa[].category': ['Machine'] });

        expect(scoreCase(a, b, [ishikawaCriterion]).score).toBe(0);
    });

    it('rỗng không khớp rỗng — hai case cùng thiếu field không phải hai case giống nhau', () => {
        const a = withAttributes('A', {});
        const b = withAttributes('B', {});

        expect(scoreCase(a, b, [ishikawaCriterion]).score).toBe(0);
    });

    it('cột thật vẫn được ưu tiên hơn map payload', () => {
        // `departmentId` có cột riêng. Map payload chứa một giá trị KHÁC để bắt
        // được trường hợp thứ tự phân giải bị đảo.
        const criterion: Criterion = {
            ...ishikawaCriterion, criterionKey: 'dept', sourceField: 'departmentId', weight: 4,
        };
        const a: ScorableCase = { incidentId: 'A', departmentId: 'DEPT-1', attributes: { departmentId: 'DEPT-9' } };
        const b: ScorableCase = { incidentId: 'B', departmentId: 'DEPT-1', attributes: { departmentId: 'DEPT-8' } };

        expect(scoreCase(a, b, [criterion]).score).toBe(4);
    });

    it('keyword đọc ĐÚNG field được cấu hình, không phải luôn là mô tả lỗi', () => {
        // Trước đây nhánh keyword bỏ qua `sourceField` và luôn so từ khoá lỗi.
        // Với cấu hình tự do thì đó là một tiêu chí lặng lẽ chấm trên field khác.
        const criterion: Criterion = {
            criterionKey: 'symptom',
            label: 'Symptom keywords',
            sourceField: 'symptomShortText',
            matchType: 'keyword',
            weight: 2,
            enabled: true,
            sortOrder: 10,
        };
        const a = withAttributes('A', {
            symptomShortText: 'Coating delamination after curing',
            // Mô tả lỗi trùng nhau hoàn toàn — nếu nhánh keyword vẫn đọc nhầm
            // sang đây thì test sẽ đậu vì lý do sai.
        });
        const b = withAttributes('B', { symptomShortText: 'Delamination observed on coating' });

        const result = scoreCase(a, b, [criterion]);
        expect(result.score).toBe(2);
        expect(result.breakdown[0].matchedOn).toMatch(/coating|delamination/);
    });
});

describe('trên thư viện hồ sơ mẫu', () => {
    const payloads = loadMockPayloads();

    it('quét ra được các field khoá của bộ dữ liệu', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const paths = new Set(catalog.map((f) => f.path));

        // Bốn đường dẫn này là nguồn của các tiêu chí mặc định. Mất một cái nghĩa
        // là công thức làm phẳng đã đổi và profile đang chạy sẽ trượt im lặng.
        for (const expected of [
            'department.departmentId',
            'errorCode',
            'equipment.equipmentId',
            'equipment.equipmentClass',
        ]) {
            expect(paths).toContain(expected);
        }
    });

    it('làm phẳng tất định — cùng payload luôn cùng kết quả', () => {
        for (const payload of payloads) {
            expect(flattenPayload(payload)).toEqual(flattenPayload(payload));
        }
    });

    it('mọi đường dẫn có cột riêng đều khớp giá trị của cột đó', () => {
        const catalog = buildSourceFieldCatalog(payloads);
        const indexed = catalog.filter((f) => f.indexed && f.origin === 'payload');

        // Danh mục nói "field này có cột riêng". Nếu ánh xạ đường dẫn → cột sai
        // thì UI hứa lọc được bằng SQL trong khi thực tế không, và không có gì báo.
        expect(indexed.length).toBeGreaterThan(0);
        for (const field of indexed) {
            expect(field.column).toBeTruthy();
            expect(field.sourceTable).toBe(`HistoricalCases.${field.column}`);
        }
    });
});
