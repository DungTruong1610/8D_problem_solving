/**
 * F4 (value help) definitions of the incident forms.
 *
 * Seeded by code, not by CSV: HDI overwrites CSVs on every deploy, which would
 * silently undo an admin's edits. This only adds what is missing, at the level
 * of single catalogue entries, and never deletes (stored records may use them).
 */

import cds from '@sap/cds';

import { TASK_CODES, TASK_CODE_GROUPS } from '../../../../shared/task-catalogue';

const LOG = cds.log('valuehelp-seed');
const VALUE_HELPS = 'cnma.valuehelp.ValueHelpList';

export const VALUE_HELP_OBJECT_TYPE = 'Incident';

const entries = (pairs: [string, string][]) => pairs.map(([key, text]) => ({ key, text }));

export const INCIDENT_TYPES = entries([
    ['EQ-DOWNTIME', 'Ngừng hoạt động ngoài kế hoạch'],
    ['EQ-ERROR', 'Báo lỗi lặp lại'],
    ['EQ-QC-FAIL', 'Nội kiểm không đạt'],
    ['EQ-DAMAGE', 'Hư hỏng vật lý'],
    ['EQ-CONSUMABLE', 'Gián đoạn do vật tư/hóa chất'],
    ['IT-INTERFACE', 'Gián đoạn kết nối dữ liệu'],
    ['SERVICE-EXT', 'Sự cố dịch vụ bên ngoài'],
]);

export const EQUIPMENT_CLASSES = entries([
    ['chemistry-analyzer', 'Máy sinh hóa'],
    ['immunoassay-analyzer', 'Máy miễn dịch'],
    ['hematology-analyzer', 'Máy huyết học'],
    ['coagulation-analyzer', 'Máy đông máu'],
    ['urine-analyzer', 'Máy phân tích nước tiểu'],
    ['centrifuge', 'Máy ly tâm'],
    ['refrigerator', 'Tủ lạnh bảo quản'],
    ['incubator', 'Tủ ấm'],
    ['water-system', 'Hệ thống nước tinh khiết'],
    ['microbiology-system', 'Hệ thống vi sinh'],
]);

/** Operational severity, not a clinical grade. */
export const SEVERITY_LEVELS = entries([
    ['Low', 'Thấp'], ['Medium', 'Trung bình'], ['High', 'Cao'], ['Critical', 'Nghiêm trọng'],
]);

export const SOURCE_KIND_LABELS = entries([
    ['incident-slip', 'Phiếu báo sự cố'],
    ['device-log', 'Nhật ký thiết bị'],
    ['handover-note', 'Biên bản bàn giao'],
    ['maintenance-record', 'Hồ sơ bảo trì'],
    ['inspection-report', 'Biên bản kiểm tra'],
    ['other', 'Khác'],
]);

const UNITS = entries([['mẫu', 'Mẫu'], ['xét nghiệm', 'Xét nghiệm'], ['đơn vị', 'Đơn vị'], ['ca', 'Ca làm việc']]);

interface ValueHelpSeed {
    valueHelpID: string;
    description: string;
    staticEntries?: { key: string }[];
    referenceTable?: string;
    keyColumn?: string;
    textColumn?: string;
    returnMapping?: [sourceColumn: string, targetField: string][];
    dependsOn?: string;
}

const catalogue = (valueHelpID: string, description: string, staticEntries: { key: string }[],
    extra: Partial<ValueHelpSeed> = {}): ValueHelpSeed => ({ valueHelpID, description, staticEntries, ...extra });

export const VALUE_HELP_SEEDS: ValueHelpSeed[] = [
    catalogue('INCIDENT_TYPE', 'Loại sự cố', INCIDENT_TYPES, { returnMapping: [['text', 'incidentTypeText']] }),
    catalogue('EQUIPMENT_CLASS', 'Loại thiết bị', EQUIPMENT_CLASSES),
    catalogue('SEVERITY', 'Mức độ ảnh hưởng vận hành', SEVERITY_LEVELS),
    catalogue('SOURCE_KIND', 'Loại tài liệu nguồn', SOURCE_KIND_LABELS),
    catalogue('UOM', 'Đơn vị của số lượng bị ảnh hưởng', UNITS),
    catalogue('TASK_CODE_GROUP', 'Nhóm mã công việc', TASK_CODE_GROUPS),
    catalogue('TASK_CODE', 'Mã công việc', TASK_CODES, {
        dependsOn: 'codeGroup',
        returnMapping: [['text', 'taskText'], ['codeGroup', 'taskCodeGroup']],
    }),
    {
        valueHelpID: 'EQUIPMENT',
        description: 'Thiết bị y tế trong danh mục',
        referenceTable: 'MedicalEquipment',
        keyColumn: 'equipmentId',
        textColumn: 'name',
        dependsOn: 'departmentId',
        returnMapping: [
            ['name', 'equipmentName'], ['equipmentClass', 'equipmentClass'], ['model', 'equipmentModel'],
            ['departmentId', 'departmentId'], ['location', 'location'],
        ],
    },
    {
        valueHelpID: 'DEPARTMENT',
        description: 'Khoa/phòng',
        referenceTable: 'Departments',
        keyColumn: 'departmentId',
        textColumn: 'name',
        returnMapping: [['name', 'departmentName'], ['hospitalId', 'hospitalId']],
    },
    {
        valueHelpID: 'HOSPITAL',
        description: 'Bệnh viện',
        referenceTable: 'Hospitals',
        keyColumn: 'hospitalId',
        textColumn: 'name',
    },
    {
        valueHelpID: 'PARTNER',
        description: 'Người từng tham gia nhóm 8D ở hồ sơ đã đóng',
        referenceTable: 'HistoricalTeamMembers',
        keyColumn: 'partnerId',
        textColumn: 'partnerName',
        returnMapping: [['partnerName', 'partnerName'], ['functionTitle', 'functionTitle']],
    },
];

/** Never throws: a missing F4 means typing by hand, not a broken boot. */
export async function seedValueHelps(): Promise<void> {
    try {
        const db = await cds.connect.to('db');
        for (const seed of VALUE_HELP_SEEDS) {
            const row = await db.run(SELECT.one.from(VALUE_HELPS).columns('ID', 'staticEntries')
                .where({ valueHelpID: seed.valueHelpID, objectType: VALUE_HELP_OBJECT_TYPE }));
            if (!row) {
                await db.run(INSERT.into(VALUE_HELPS).entries({
                    valueHelpID: seed.valueHelpID,
                    objectType: VALUE_HELP_OBJECT_TYPE,
                    description: seed.description,
                    sourceType: seed.staticEntries ? 'static' : 'reference',
                    staticEntries: seed.staticEntries ? JSON.stringify(seed.staticEntries) : null,
                    referenceTable: seed.referenceTable ?? null,
                    keyColumn: seed.keyColumn ?? null,
                    textColumn: seed.textColumn ?? null,
                    returnMapping: seed.returnMapping
                        ? JSON.stringify(seed.returnMapping.map(([sourceColumn, targetField]) => ({ sourceColumn, targetField })))
                        : null,
                    dependsOn: seed.dependsOn ?? null,
                    displayFormat: 'textOnly',
                    sortBy: 'text',
                    isActive: true,
                }));
                continue;
            }
            if (!seed.staticEntries) continue;
            // Append new entries only: an edited label wins over the code.
            let stored: { key?: string }[];
            try {
                stored = JSON.parse(row.staticEntries || '[]');
                if (!Array.isArray(stored)) throw new Error('không phải mảng');
            } catch (e: any) {
                LOG.error(`staticEntries của ${seed.valueHelpID} không đọc được (${e.message}); cần sửa tay.`);
                continue;
            }
            const have = new Set(stored.map((entry) => entry.key));
            const added = seed.staticEntries.filter((entry) => !have.has(entry.key));
            if (added.length) {
                await db.run(UPDATE(VALUE_HELPS)
                    .set({ staticEntries: JSON.stringify([...stored, ...added]) }).where({ ID: row.ID }));
            }
        }
    } catch (e: any) {
        LOG.error(`Seed value help thất bại (form sẽ phải gõ tay): ${e.message}`);
    }
}

/** Reports task codes used in the library that the catalogue does not contain. */
export async function verifyTaskCatalogueCoverage(): Promise<string[]> {
    try {
        const db = await cds.connect.to('db');
        const actions = await db.run(SELECT.from('cnma.proresolve.HistoricalActions').columns('taskCode')) as
            { taskCode?: string | null }[];
        const known = new Set(TASK_CODES.map((t) => t.key));
        const orphans = [...new Set(actions.map((a) => a.taskCode?.trim()).filter((c): c is string => !!c && !known.has(c)))].sort();
        if (orphans.length) LOG.error(`Mã công việc không có trong danh mục: ${orphans.join(', ')}.`);
        return orphans;
    } catch (e: any) {
        LOG.error(`Không kiểm tra được danh mục công việc: ${e.message}`);
        return [];
    }
}
