/**
 * Bất biến của schema mặc định tám bước: group không trỏ tới field không tồn
 * tại, widget đặc trưng đúng loại, và bước nào cũng có ô trích dẫn nguồn.
 */

import { DEFAULT_STEP_PROMPTS } from '../precedent/defaults';

function widgetsInDefaults(): { step: string; key: string; widget: string }[] {
    const out: { step: string; key: string; widget: string }[] = [];
    for (const step of DEFAULT_STEP_PROMPTS) {
        if (!step.formSchemaJson) continue;
        const schema = JSON.parse(step.formSchemaJson) as { fields?: { key: string; widget: string }[] };
        for (const f of schema.fields ?? []) out.push({ step: step.stepCode, key: f.key, widget: f.widget });
    }
    return out;
}

describe('widget dùng trong schema mặc định', () => {
    const used = widgetsInDefaults();

    it('có field để kiểm — nếu rỗng thì test này vô nghĩa', () => {
        expect(used.length).toBeGreaterThan(20);
    });

    it('layout group không trỏ tới field không tồn tại', () => {
        // Group trỏ trượt thì cả cụm biến mất khỏi màn hình mà không báo gì.
        for (const step of DEFAULT_STEP_PROMPTS) {
            if (!step.formSchemaJson) continue;
            const schema = JSON.parse(step.formSchemaJson) as {
                fields?: { key: string }[];
                groups?: { id: string; fieldKeys?: string[] }[];
            };
            const keys = new Set((schema.fields ?? []).map((f) => f.key));
            for (const group of schema.groups ?? []) {
                const orphans = (group.fieldKeys ?? []).filter((k) => !keys.has(k));
                expect({ step: step.stepCode, group: group.id, orphans }).toEqual({
                    step: step.stepCode, group: group.id, orphans: [],
                });
            }
        }
    });
});

describe('widget đặc trưng của D2/D3/D4 phải đúng loại', () => {
    const byStepKey = new Map(widgetsInDefaults().map((u) => [`${u.step}:${u.key}`, u.widget]));

    it.each([
        ['D1:team.suggestionStatus', 'callout'],
        ['D2:problem.what', 'w2h-cell'],
        ['D2:problem.extent', 'w2h-cell'],
        ['D2:problem.is', 'is-box'],
        ['D2:problem.isNot', 'isnot-box'],
        ['D2:problem.isIsNotStatus', 'callout'],
        // `table` làm mọi dòng như nhau, đúng thứ hai bước này KHÔNG được phép.
        ['D3:containment.actions', 'action-cards'],
        ['D4:rootCause.fiveWhy', 'why-chain'],
        ['D4:rootCause.ishikawaBoard', 'ishikawa-grid'],
        ['D5:corrective.actions', 'action-cards'],
        ['D7:preventive.actions', 'action-cards'],
        ['D7:preventive.fmea', 'fmea-link'],
        ['D8:closure.gate', 'closure-gate'],
    ])('%s dùng %s', (stepKey, widget) => {
        expect(byStepKey.get(stepKey)).toBe(widget);
    });
});

describe('cả 8 bước đều có schema cấu hình được', () => {
    it('không bước nào còn thiếu formSchema', () => {
        // Bước thiếu formSchema roi ve bang card markdown, va Form Editor khong
        // co gi de cau hinh — dung tinh trang cua D5-D8 truoc thay doi nay.
        const missing = DEFAULT_STEP_PROMPTS
            .filter((s) => !s.formSchemaJson)
            .map((s) => s.stepCode);
        expect(missing).toEqual([]);
    });

    it('mỗi bước có ít nhất một nhóm layout và một field', () => {
        for (const step of DEFAULT_STEP_PROMPTS) {
            const schema = JSON.parse(step.formSchemaJson ?? '{}');
            expect({ step: step.stepCode, fields: (schema.fields ?? []).length > 0, groups: (schema.groups ?? []).length > 0 })
                .toEqual({ step: step.stepCode, fields: true, groups: true });
        }
    });

    it('mỗi bước đều trích dẫn được nguồn', () => {
        // `sources` la co che chong bia. Bo sot o mot buoc nghia la buoc do khong
        // phai chung minh gi ca.
        for (const step of DEFAULT_STEP_PROMPTS) {
            const schema = JSON.parse(step.formSchemaJson ?? '{}');
            const keys = (schema.fields ?? []).map((f: any) => f.key);
            expect({ step: step.stepCode, hasSources: keys.includes('sources') })
                .toEqual({ step: step.stepCode, hasSources: true });
        }
    });
});
