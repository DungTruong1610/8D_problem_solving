/**
 * The value-help catalogues must cover every code the shipped data uses: a code
 * missing from them cannot be picked on the incident form.
 */

import fs from 'node:fs';
import path from 'node:path';
import { EQUIPMENT_CLASSES, INCIDENT_TYPES, SEVERITY_LEVELS, SOURCE_KIND_LABELS } from '../valueHelpSeeder';

const ROOT = path.resolve(__dirname, '../../../../..');

interface Payload {
    severity?: string;
    incidentType?: { code?: string };
    equipment?: { equipmentClass?: string };
    sources?: { kind?: string }[];
}

const payloads: Payload[] = ['library', 'demo'].flatMap((dir) => {
    const folder = path.join(ROOT, 'data/healthcare', dir);
    return fs.readdirSync(folder)
        .filter((f) => f.endsWith('.json'))
        .map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')) as Payload);
});

const unknown = (used: (string | undefined)[], catalogue: { key: string }[]): string[] => {
    const known = new Set(catalogue.map((c) => c.key));
    return [...new Set(used.filter((code): code is string => !!code && !known.has(code)))];
};

describe('danh mục của biểu mẫu sự cố', () => {
    it('dữ liệu mẫu đọc được và không rỗng', () => {
        expect(payloads.length).toBeGreaterThan(30);
    });

    it('phủ mọi loại sự cố, loại thiết bị, mức độ và loại nguồn đang dùng', () => {
        expect(unknown(payloads.map((p) => p.incidentType?.code), INCIDENT_TYPES)).toEqual([]);
        expect(unknown(payloads.map((p) => p.equipment?.equipmentClass), EQUIPMENT_CLASSES)).toEqual([]);
        expect(unknown(payloads.map((p) => p.severity), SEVERITY_LEVELS)).toEqual([]);
        expect(unknown(payloads.flatMap((p) => (p.sources ?? []).map((s) => s.kind)), SOURCE_KIND_LABELS)).toEqual([]);
    });
});
