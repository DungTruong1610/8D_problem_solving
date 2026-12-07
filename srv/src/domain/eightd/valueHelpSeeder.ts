/**
 * Định nghĩa F4 cho form ghi nhận lỗi.
 *
 * ── Vì sao đi qua `ValueHelpList` chứ không đọc thẳng bảng ──
 * Ba mã `materialId`, `workCenterId`, `defectCode` sẽ được đồng bộ từ S/4 khi hệ
 * thống được nối. Nếu form gọi thẳng vào `HistoricalCases`, ngày đó tới là phải
 * sửa form, sửa service, sửa cả kiểu dữ liệu ở giữa. Đi qua `ValueHelpList` thì
 * chuyển sang S/4 là đổi `sourceType` của một DÒNG DỮ LIỆU từ 'reference' sang
 * 'external' và điền `externalEndpoint` — không có dòng code nào phải đổi.
 *
 * `returnMapping` là phần trả lời cho "chọn xong thì tự điền các ô liên quan":
 * chọn một mã vật tư thì mô tả và nhóm vật tư được dán vào, không ai gõ tay.
 *
 * ── Vì sao seed bằng code chứ không bằng CSV trong `db/data/` ──
 * HDI ghi đè CSV ở MỖI lần deploy, nên danh sách plant mà admin sửa trên hệ
 * thống sẽ bị xoá mà không ai được báo. Hàm này idempotent: chỉ thêm dòng còn
 * thiếu, không bao giờ đè lên dòng đã có.
 */

import cds from '@sap/cds';
import retailCases from '../../../../retail/cases.json';

import { TASK_CODES, TASK_CODE_GROUPS } from '../../../../shared/task-catalogue';
import { ADDITIONAL_Q_DEFECTS } from './sampleDefects';

const LOG = cds.log('valuehelp-seed');

const VALUE_HELPS = 'cnma.valuehelp.ValueHelpList';

/** Mọi F4 của form ghi nhận lỗi dùng chung một `objectType`. */
export const DEFECT_OBJECT_TYPE = 'QualityNotification';

export const VALUE_HELP_IDS = {
    plant: 'PLANT',
    material: 'MATERIAL',
    workCenter: 'WORK_CENTER',
    defectCode: 'DEFECT_CODE',
    uom: 'UOM',
    partner: 'PARTNER',
    defectCodeGroup: 'DEFECT_CODE_GROUP',
    /** Đường A: lỗi phát hiện TRONG kiểm tra, nên có một lô thật đứng sau. */
    inspectionLot: 'INSPECTION_LOT',
    /** Catalog type 2 — mã hoá HÀNH ĐỘNG của D3/D5/D7, song song với type 9 mã hoá lỗi. */
    taskCode: 'TASK_CODE',
    taskCodeGroup: 'TASK_CODE_GROUP',
    /** Quản lý lô hàng (SAP MCHA/MCH1). Con của Material. */
    batch: 'BATCH',
    /** Danh mục phòng ban chịu trách nhiệm (SAP QMEL-ABTEI). */
    department: 'DEPARTMENT',
    /** Điều phối viên thông báo lỗi (SAP QMEL-PARNR). */
    coordinator: 'COORDINATOR',
    /** Đặc tính đo kiểm chuẩn (SAP QPMK Master Inspection Characteristics). Con của Material. */
    characteristic: 'INSPECTION_CHARACTERISTIC',
} as const;

const PLACEHOLDER_PLANTS = [
    {
        "key": "1000",
        "text": "Chuỗi cửa hàng Trung thu"
    }
];

export const DEFECT_CODE_GROUPS = [
    {
        "key": "RT",
        "text": "Sự cố bán lẻ"
    }
];

export const DEFECT_CODES = retailCases.map(c => ({
    key: 'RT-' + c.id.slice(3), text: c.title, codeGroup: 'RT', defectClass: c.risk === 'Cao' ? 'Critical' : 'Major',
}));

/** Đơn vị đo — cố định theo chuẩn, không đổi theo nhà máy nên để static. */
const UNITS_OF_MEASURE = [
    { key: 'PC', text: 'Piece' },
    { key: 'EA', text: 'Each' },
    { key: 'KG', text: 'Kilogram' },
    { key: 'G', text: 'Gram' },
    { key: 'M', text: 'Metre' },
    { key: 'MM', text: 'Millimetre' },
    { key: 'L', text: 'Litre' },
    { key: 'ML', text: 'Millilitre' },
    { key: 'M2', text: 'Square metre' },
    { key: 'M3', text: 'Cubic metre' },
    { key: 'BOX', text: 'Box' },
    { key: 'PAL', text: 'Pallet' },
];

/**
 * Danh sách lô sản xuất/vật tư mẫu gắn với từng Material — phục vụ F4 có cascading theo materialId.
 */
export const BATCHES = retailCases.map(c => ({
    key: c.lot, text: c.lot + ' · ' + c.product, materialId: c.sku, materialDesc: c.product,
    plant: '1000', status: 'Demo', batchDate: '2026-09-18',
}));

export const DEPARTMENTS = [
    {
        "key": "OPS",
        "text": "Vận hành chuỗi",
        "plant": "1000",
        "lead": "Quản lý vận hành"
    }
];

export const COORDINATORS = retailCases.map((c, i) => ({
    key: 'BP-' + (210000 + i), text: c.owner, department: 'Vận hành chuỗi', functionTitle: c.owner, email: '', phone: '',
}));

export const INSPECTION_CHARACTERISTICS = [
    {
        "key": "RH-DC",
        "text": "Độ ẩm khu lưu trữ",
        "materialId": "BTN-150",
        "materialDesc": "Bánh nướng thập cẩm 150 g",
        "specLowerLimit": "",
        "specUpperLimit": "65",
        "specUom": "% RH",
        "defaultEquipment": "DC-BD/B",
        "charType": "Quantitative"
    }
];

interface ValueHelpSeed {
    valueHelpID: string;
    description: string;
    sourceType: 'static' | 'reference';
    staticEntries?: string;
    referenceTable?: string;
    keyColumn?: string;
    textColumn?: string;
    returnMapping?: string;
    dependsOn?: string;
    displayFormat?: string;
    sortBy?: string;
}

const SEEDS: ValueHelpSeed[] = [
    {
        valueHelpID: VALUE_HELP_IDS.plant,
        description: 'Plants available for quality notifications. Placeholder list - replace staticEntries, or switch sourceType to external once S/4 is connected.',
        sourceType: 'static',
        staticEntries: JSON.stringify(PLACEHOLDER_PLANTS),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.uom,
        description: 'Units of measure for the affected quantity.',
        sourceType: 'static',
        staticEntries: JSON.stringify(UNITS_OF_MEASURE),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.material,
        description: 'Materials seen on closed 8D cases. Selecting one fills the description and the material group.',
        sourceType: 'reference',
        referenceTable: 'Defects',
        keyColumn: 'materialId',
        textColumn: 'materialDesc',
        // Mô tả và nhóm vật tư được DÁN vào, không gõ tay — đúng cách một F4 của
        // SAP hoạt động, và cũng là cách duy nhất để nhóm vật tư đúng với mã.
        returnMapping: JSON.stringify([
            { sourceColumn: 'materialDesc', targetField: 'materialDesc' },
            { sourceColumn: 'materialGroup', targetField: 'materialGroup' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.workCenter,
        description: 'Work centres seen on closed 8D cases. Selecting one fills the description.',
        sourceType: 'reference',
        referenceTable: 'Defects',
        keyColumn: 'workCenterId',
        textColumn: 'workCenterDesc',
        returnMapping: JSON.stringify([
            { sourceColumn: 'workCenterDesc', targetField: 'workCenterDesc' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        /**
         * Danh bạ Business Partner cho D1 và cho hai ô người ở form ghi nhận lỗi.
         *
         * ── Vì sao email và điện thoại hiện đang trống ──
         * `HistoricalTeamMembers` CÓ hai cột đó, nhưng `librarySeeder` ghi null vì
         * dữ liệu mock không hề mang chúng. Tôi KHÔNG sinh địa chỉ email giả: một
         * địa chỉ bịa trong bản 8D gửi khách hàng tệ hơn hẳn một ô trống.
         *
         * Nên dòng này tạo ra CHỖ để duy trì, không tạo ra dữ liệu. Điền email và
         * điện thoại vào `HistoricalTeamMembers` thì chúng tự chảy qua
         * `returnMapping` vào bảng nhóm của D1 — không phải sửa dòng code nào.
         * Khi S/4 được nối, đổi `sourceType` sang 'external' là xong.
         */
        valueHelpID: VALUE_HELP_IDS.partner,
        description: 'Business partners seen on closed 8D cases. Email and phone come from HistoricalTeamMembers - maintain them there, or switch sourceType to external once S/4 is connected.',
        sourceType: 'reference',
        referenceTable: 'HistoricalTeamMembers',
        keyColumn: 'partnerId',
        textColumn: 'partnerName',
        returnMapping: JSON.stringify([
            { sourceColumn: 'partnerName', targetField: 'partnerName' },
            { sourceColumn: 'functionTitle', targetField: 'functionTitle' },
            { sourceColumn: 'email', targetField: 'email' },
            { sourceColumn: 'phone', targetField: 'phone' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'text',
    },
    {
        valueHelpID: VALUE_HELP_IDS.defectCodeGroup,
        description: 'Defect code groups (catalog type 9). Picking a group narrows the defect codes below it.',
        sourceType: 'static',
        staticEntries: JSON.stringify(DEFECT_CODE_GROUPS),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        /**
         * ── Vì sao `static` chứ không `reference` như vật tư và work center ──
         * Mã lỗi phải mang theo `defectClass` và `codeGroup`. `HistoricalCases`
         * không có hai cột đó, và thêm cột thì phải deploy lại HDI container dùng
         * chung. Nhưng `staticEntries` là một cột LargeString ĐÃ TỒN TẠI, và
         * handler trả nguyên các trường phụ ra cho `returnMapping` — nên hợp đồng
         * F4 giống hệt, chỉ khác chỗ lấy dữ liệu.
         *
         * Cái giá: danh sách không còn tự bám theo kho case. Một mã lỗi mới xuất
         * hiện trong kho sẽ không tự hiện trong ô chọn cho tới khi ai đó thêm vào
         * đây. Chấp nhận được, vì catalogue mã lỗi vốn là master data được duy
         * trì có chủ đích, không phải thứ mọc lên từ dữ liệu giao dịch — và đích
         * đến thật là `sourceType: 'external'` trỏ vào S/4.
         */
        valueHelpID: VALUE_HELP_IDS.defectCode,
        description: 'Defect catalogue codes with their code group and defect class. Selecting one fills the description and the severity - derived from catalog type 9.',
        sourceType: 'static',
        staticEntries: JSON.stringify(DEFECT_CODES),
        dependsOn: 'codeGroup',
        returnMapping: JSON.stringify([
            { sourceColumn: 'text', targetField: 'defectText' },
            { sourceColumn: 'defectClass', targetField: 'defectClass' },
            { sourceColumn: 'codeGroup', targetField: 'defectCodeGroup' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        /**
         * Lô kiểm tra — mắt xích ② của chuỗi, và là thứ biến "Found during
         * inspection" từ một giá trị dropdown thành một liên kết thật.
         *
         * ── Đây là toàn bộ Đường A ──
         * Chọn một lô thì vật tư, nhà máy, work center, thiết bị VÀ dòng kết quả
         * của lô được dán sang form. Không có mapping này thì người vận hành gõ
         * lại đúng những gì hệ thống đã giữ — và gõ lại là chỗ sai lệch sinh ra.
         *
         * ── Vì sao `dependsOn: 'materialId'` chứ không lọc cả nhà máy ──
         * Handler chỉ nhận MỘT cột phụ thuộc. Chọn vật tư vì nó thu hẹp mạnh hơn
         * hẳn: một nhà máy có hàng nghìn lô, một vật tư trong kho này có sáu. Nhà
         * máy vẫn được DÁN VỀ từ lô, nên chuỗi vẫn khép — chỉ là không lọc theo nó.
         *
         * ── Giới hạn đã biết (Q8) ──
         * Một dòng ở đây là MỘT đặc tính, không phải một lô nhiều kết quả. Lô
         * trượt nhiều đặc tính thì một cú chọn chỉ mang về được một dòng; những
         * dòng còn lại vẫn phải nhập tay. Đã ghi trong S2 của kế hoạch.
         */
        valueHelpID: VALUE_HELP_IDS.inspectionLot,
        description: 'Inspection lots (Path A). Selecting one fills material, plant, work centre, equipment and the lot\'s characteristic result row.',
        sourceType: 'reference',
        referenceTable: 'InspectionLots',
        keyColumn: 'lotId',
        textColumn: 'characteristic',
        dependsOn: 'materialId',
        returnMapping: JSON.stringify([
            { sourceColumn: 'materialId', targetField: 'materialId' },
            { sourceColumn: 'plant', targetField: 'plant' },
            { sourceColumn: 'workCenterId', targetField: 'workCenterId' },
            { sourceColumn: 'equipment', targetField: 'lotEquipment' },
            { sourceColumn: 'characteristic', targetField: 'lotCharacteristic' },
            { sourceColumn: 'measuredValue', targetField: 'lotMeasuredValue' },
            { sourceColumn: 'unit', targetField: 'lotUom' },
            // `conforming` là boolean; phía form dịch sang Accepted / Rejected.
            // Dịch ở đây thì phải bịa một cột không có trong bảng.
            { sourceColumn: 'conforming', targetField: 'lotConforming' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.taskCodeGroup,
        description: 'Task code groups (catalog type 2). Picking a group narrows the task codes below it.',
        sourceType: 'static',
        staticEntries: JSON.stringify(TASK_CODE_GROUPS),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        /**
         * Mã nhiệm vụ — catalog type 2, cặp song sinh của `DEFECT_CODE`.
         *
         * ── Vì sao `returnMapping` KHÔNG có `actionType` ──
         * `DEFECT_CODE` dán về `defectClass` vì mức nghiêm trọng là thuộc tính
         * CỦA mã lỗi. Mã nhiệm vụ không có thuộc tính tương đương: dữ liệu thật
         * ghi `Rework 48 bridged boards` là Containment còn `Rework 212 affected
         * shafts` là Corrective. Cùng một việc, hai vai trò. Dán một
         * `actionType` về từ đây là ép sai một trong hai — discipline thuộc về
         * case, không thuộc về mã. Lý do đầy đủ nằm ở `taskCatalogue.ts`.
         */
        valueHelpID: VALUE_HELP_IDS.taskCode,
        description: 'Quality task catalogue codes with their code group (catalog type 2). Selecting one fills the standard task text; the discipline stays a property of the case, not of the code.',
        sourceType: 'static',
        staticEntries: JSON.stringify(TASK_CODES),
        dependsOn: 'codeGroup',
        returnMapping: JSON.stringify([
            { sourceColumn: 'text', targetField: 'taskText' },
            { sourceColumn: 'codeGroup', targetField: 'taskCodeGroup' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.batch,
        description: 'Batches of materials (MCHA/MCH1). Filtered by materialId.',
        sourceType: 'static',
        staticEntries: JSON.stringify(BATCHES),
        dependsOn: 'materialId',
        returnMapping: JSON.stringify([
            { sourceColumn: 'key', targetField: 'batchId' },
            { sourceColumn: 'materialId', targetField: 'materialId' },
            { sourceColumn: 'plant', targetField: 'plant' },
        ]),
        displayFormat: 'keyAndText',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.department,
        description: 'Responsible departments for defect handling and quality assurance (QMEL-ABTEI).',
        sourceType: 'static',
        staticEntries: JSON.stringify(DEPARTMENTS),
        returnMapping: JSON.stringify([
            { sourceColumn: 'text', targetField: 'department' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'key',
    },
    {
        valueHelpID: VALUE_HELP_IDS.coordinator,
        description: 'Quality notification coordinators and lead engineers (QMEL-PARNR).',
        sourceType: 'static',
        staticEntries: JSON.stringify(COORDINATORS),
        returnMapping: JSON.stringify([
            { sourceColumn: 'text', targetField: 'coordinator' },
            { sourceColumn: 'department', targetField: 'department' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'text',
    },
    {
        valueHelpID: VALUE_HELP_IDS.characteristic,
        description: 'Master inspection characteristics (QPMK) with default tolerance limits and equipment. Filtered by materialId.',
        sourceType: 'static',
        staticEntries: JSON.stringify(INSPECTION_CHARACTERISTICS),
        dependsOn: 'materialId',
        returnMapping: JSON.stringify([
            { sourceColumn: 'text', targetField: 'characteristic' },
            { sourceColumn: 'specLowerLimit', targetField: 'specLowerLimit' },
            { sourceColumn: 'specUpperLimit', targetField: 'specUpperLimit' },
            { sourceColumn: 'specUom', targetField: 'specUom' },
            { sourceColumn: 'defaultEquipment', targetField: 'equipment' },
        ]),
        displayFormat: 'textOnly',
        sortBy: 'text',
    },
];

/**
 * Thêm những định nghĩa F4 còn thiếu. Không đụng tới dòng đã có.
 *
 * Hỏng thì ghi log và đi tiếp: thiếu F4 làm form phải gõ tay, còn ném lỗi ở đây
 * thì cả chuỗi seed phía sau không chạy.
 */
export async function seedValueHelps(): Promise<void> {
    try {
        const db = await cds.connect.to('db');
        const existing = await db.run(
            SELECT.from(VALUE_HELPS).columns('valueHelpID').where({ objectType: DEFECT_OBJECT_TYPE }),
        );
        const have = new Set((existing as any[]).map((r) => r.valueHelpID));
        const missing = SEEDS.filter((s) => !have.has(s.valueHelpID));
        if (!missing.length) {
            await upgradeDefectCodeToStatic(db);
            await reconcileStaticCatalogues(db);
            await seedStandardTeamDirectory(db);
            await seedSampleDefects(db);
            return;
        }

        await db.run(
            INSERT.into(VALUE_HELPS).entries(
                missing.map((seed) => ({
                    valueHelpID: seed.valueHelpID,
                    objectType: DEFECT_OBJECT_TYPE,
                    description: seed.description,
                    sourceType: seed.sourceType,
                    staticEntries: seed.staticEntries ?? null,
                    referenceTable: seed.referenceTable ?? null,
                    keyColumn: seed.keyColumn ?? null,
                    textColumn: seed.textColumn ?? null,
                    returnMapping: seed.returnMapping ?? null,
                    dependsOn: seed.dependsOn ?? null,
                    displayFormat: seed.displayFormat ?? 'keyAndText',
                    sortBy: seed.sortBy ?? 'text',
                    isActive: true,
                })),
            ),
        );
        LOG.info(`Đã seed ${missing.length} định nghĩa F4: ${missing.map((s) => s.valueHelpID).join(', ')}`);
        await upgradeDefectCodeToStatic(db);
        await reconcileStaticCatalogues(db);
        await seedStandardTeamDirectory(db);
        await seedSampleDefects(db);
        return;
    } catch (e: any) {
        LOG.error(`Seed value help thất bại (form sẽ phải gõ tay): ${e.message}`);
    }
}

/**
 * Bù các mục catalogue còn thiếu vào những F4 static đã tồn tại.
 *
 * ── Vì sao cần hàm này ──
 * `seedValueHelps` idempotent ở mức DÒNG: đã có dòng `DEFECT_CODE` thì không đụng
 * vào nữa. Đúng cho cấu hình, sai cho NỘI DUNG catalogue — thêm 12 mã vào
 * `DEFECT_CODES` sẽ không bao giờ tới được một database đã chạy, và ô chọn vẫn
 * cứ 13 mã như cũ mà không ai biết vì sao.
 *
 * Nên tính idempotent được hạ xuống một tầng: mức MỤC, không phải mức dòng. Mục
 * nào đã có thì giữ nguyên y hệt — admin sửa mô tả hay mức nghiêm trọng trên hệ
 * thống thì bản sửa đó thắng seed. Chỉ những `key` chưa từng có mới được thêm.
 *
 * Hệ quả có chủ ý: hàm này KHÔNG BAO GIỜ XOÁ. Gỡ một mã khỏi `DEFECT_CODES` sẽ
 * không gỡ nó khỏi database — và đó là điều đúng, vì các case đã ghi nhận mã đó
 * vẫn cần nó hiển thị được.
 */
async function reconcileStaticCatalogues(db: any): Promise<void> {
    for (const seed of SEEDS) {
        if (seed.sourceType !== 'static' || !seed.staticEntries) continue;

        const row = await db.run(
            SELECT.one.from(VALUE_HELPS)
                .columns('ID', 'staticEntries')
                .where({ valueHelpID: seed.valueHelpID, objectType: DEFECT_OBJECT_TYPE }),
        );
        if (!row) continue;

        // Đồng bộ displayFormat nếu cấu hình trong code có thay đổi
        if (seed.displayFormat) {
            await db.run(
                UPDATE(VALUE_HELPS)
                    .set({ displayFormat: seed.displayFormat })
                    .where({ ID: row.ID }),
            );
        }

        let stored: Array<{ key?: string }>;
        try {
            const parsed = JSON.parse(row.staticEntries || '[]');
            if (!Array.isArray(parsed)) throw new Error('không phải mảng');
            stored = parsed;
        } catch (e: any) {
            // Nội dung hỏng thì bỏ qua chứ không ghi đè: đè lên là xoá mất bản
            // admin đã sửa, và mất im lặng. Báo to để có người đi sửa tay.
            LOG.error(`staticEntries của ${seed.valueHelpID} không đọc được (${e.message}) - bỏ qua reconcile, cần sửa tay.`);
            continue;
        }

        if (stored.length === 0) {
            await db.run(
                UPDATE(VALUE_HELPS)
                    .set({ staticEntries: seed.staticEntries })
                    .where({ ID: row.ID }),
            );
            LOG.info(`Đã nạp toàn bộ staticEntries cho ${seed.valueHelpID}`);
            continue;
        }

        const have = new Set(stored.map((entry) => entry.key));
        const additions = (JSON.parse(seed.staticEntries) as Array<{ key: string }>)
            .filter((entry) => !have.has(entry.key));
        if (!additions.length) continue;

        await db.run(
            UPDATE(VALUE_HELPS)
                .set({ staticEntries: JSON.stringify([...stored, ...additions]) })
                .where({ ID: row.ID }),
        );
        LOG.info(
            `Đã bù ${additions.length} mục vào ${seed.valueHelpID}: ${additions.map((a) => a.key).join(', ')}`,
        );
    }
}

/**
 * Kiểm tra mọi `defectCode` trong kho case đều chọn được trong ô F4.
 *
 * ── Vì sao đây là lỗi chặn chứ không phải cảnh báo cho vui ──
 * F4 nay là CỨNG: giá trị ngoài catalogue không lưu được. Một mã có thật trong
 * kho mà không có trong catalogue nghĩa là người vận hành gặp đúng lỗi đó sẽ
 * không ghi nhận được, và không có đường vòng nào trên form.
 *
 * Chỉ ĐỌC và BÁO, không tự sửa: tự thêm mã thiếu vào catalogue là bịa ra nhóm mã
 * và mức nghiêm trọng cho nó — hai thứ không suy được từ dữ liệu case. Chỗ sửa
 * đúng là `DEFECT_CODES` ở trên, do người quyết định.
 *
 * @returns các mã có trong kho nhưng không có trong catalogue
 */
export async function verifyDefectCatalogueCoverage(): Promise<string[]> {
    try {
        const db = await cds.connect.to('db');

        const row = await db.run(
            SELECT.one.from(VALUE_HELPS)
                .columns('staticEntries')
                .where({ valueHelpID: VALUE_HELP_IDS.defectCode, objectType: DEFECT_OBJECT_TYPE }),
        );
        if (!row) {
            LOG.error('Chưa có định nghĩa F4 DEFECT_CODE - không kiểm tra được độ phủ catalogue.');
            return [];
        }

        // Đọc catalogue từ DATABASE chứ không từ hằng số ở trên: sau reconcile,
        // database mới là bản đang thực sự phục vụ ô chọn.
        const catalogue = new Set(
            (JSON.parse(row.staticEntries || '[]') as Array<{ key: string }>).map((e) => e.key),
        );

        const cases = await db.run(
            SELECT.from('cnma.proresolve.HistoricalCases').columns('defectCode'),
        );
        const used = new Set(
            (cases as Array<{ defectCode?: string | null }>)
                .map((c) => c.defectCode?.trim())
                .filter((c): c is string => !!c),
        );

        const orphans = [...used].filter((code) => !catalogue.has(code)).sort();
        if (orphans.length) {
            LOG.error(
                `${orphans.length}/${used.size} mã lỗi trong kho case KHÔNG chọn được trên form ` +
                `(F4 cứng sẽ chặn lưu): ${orphans.join(', ')}. ` +
                'Thêm chúng vào DEFECT_CODES trong valueHelpSeeder.ts, kèm codeGroup và defectClass.',
            );
        } else {
            LOG.info(`Catalogue phủ đủ ${used.size} mã lỗi đang có trong kho case.`);
        }
        return orphans;
    } catch (e: any) {
        LOG.error(`Không kiểm tra được độ phủ catalogue mã lỗi: ${e.message}`);
        return [];
    }
}

/**
 * Kiểm tra danh mục nhiệm vụ so với những mã ĐANG NẰM trong kho hành động.
 *
 * ── Vì sao phép kiểm này khác phép kiểm mã lỗi ──
 * Mã lỗi do NGƯỜI gõ vào một ô F4 cứng, nên mã mồ côi nghĩa là "có người sẽ
 * không ghi nhận được lỗi này". Mã nhiệm vụ do LUẬT sinh ra
 * (`classifyTaskCode`), nên mã mồ côi nghĩa là một chuyện khác hẳn: bộ luật và
 * danh mục đã lệch nhau — một luật còn phát ra mã mà `TASK_CODES` đã bỏ đi. Ô
 * chọn vẫn dùng được, nhưng cột mã trong kho chứa một giá trị không tra ngược
 * được sang tên. Đó là lỗi của lập trình viên, không phải của người vận hành.
 *
 * ── Vì sao đếm cả hành động CHƯA có mã ──
 * Đó là con số nói cho biết bộ luật còn hụt ở đâu. Nó KHÔNG phải lỗi: câu văn
 * không mã hoá được thì để trống là câu trả lời đúng (xem `task-catalogue.ts`).
 * Nhưng tỉ lệ trống tăng dần qua các lần nạp dữ liệu mới là dấu hiệu cần thêm
 * luật, và không ai nhìn thấy nó nếu không có ai đếm.
 *
 * Chỉ ĐỌC và BÁO, cùng thái độ với `verifyDefectCatalogueCoverage`.
 *
 * @returns các mã có trong kho hành động nhưng không có trong danh mục
 */
export async function verifyTaskCatalogueCoverage(): Promise<string[]> {
    try {
        const db = await cds.connect.to('db');

        const row = await db.run(
            SELECT.one.from(VALUE_HELPS)
                .columns('staticEntries')
                .where({ valueHelpID: VALUE_HELP_IDS.taskCode, objectType: DEFECT_OBJECT_TYPE }),
        );
        if (!row) {
            LOG.error('Chưa có định nghĩa F4 TASK_CODE - không kiểm tra được độ phủ danh mục nhiệm vụ.');
            return [];
        }

        const catalogue = new Set(
            (JSON.parse(row.staticEntries || '[]') as Array<{ key: string }>).map((e) => e.key),
        );

        const actions = await db.run(
            SELECT.from('cnma.proresolve.HistoricalActions').columns('taskCode'),
        );
        const rows = actions as Array<{ taskCode?: string | null }>;
        const used = new Set(
            rows.map((a) => a.taskCode?.trim()).filter((c): c is string => !!c),
        );
        const uncoded = rows.filter((a) => !a.taskCode?.trim()).length;

        const orphans = [...used].filter((code) => !catalogue.has(code)).sort();
        if (orphans.length) {
            LOG.error(
                `${orphans.length} mã nhiệm vụ trong kho hành động KHÔNG có trong danh mục ` +
                `(luật và danh mục đã lệch nhau): ${orphans.join(', ')}. ` +
                'Thêm chúng vào TASK_CODES trong shared/task-catalogue.ts, hoặc sửa luật phát ra chúng.',
            );
        } else {
            LOG.info(
                `Danh mục nhiệm vụ phủ đủ ${used.size}/${catalogue.size} mã đang dùng trong kho hành động.`,
            );
        }
        if (uncoded) {
            LOG.warn(
                `${uncoded}/${rows.length} hành động trong kho chưa mã hoá được. ` +
                'Không phải lỗi - nhưng nếu con số này tăng thì bộ luật trong shared/task-catalogue.ts cần bổ sung.',
            );
        }
        return orphans;
    } catch (e: any) {
        LOG.error(`Không kiểm tra được độ phủ danh mục nhiệm vụ: ${e.message}`);
        return [];
    }
}

/**
 * Nâng `DEFECT_CODE` từ `reference` lên `static`.
 *
 * Bản đầu trỏ vào `HistoricalCases`, và chỉ mang được mã với mô tả. Mức nghiêm
 * trọng và nhóm mã không có cột nào để chứa. Bản static mang cả bốn trường mà
 * không cần thêm cột nào vào HDI container dùng chung.
 *
 * Chỉ chạm dòng còn ở `reference` — ai đã sửa tay sang static rồi thì giữ nguyên,
 * đúng nguyên tắc idempotent của cả file này.
 */
async function upgradeDefectCodeToStatic(db: any): Promise<void> {
    const row = await db.run(
        SELECT.one.from(VALUE_HELPS)
            .columns('ID', 'sourceType')
            .where({ valueHelpID: VALUE_HELP_IDS.defectCode, objectType: DEFECT_OBJECT_TYPE }),
    );
    if (!row || row.sourceType !== 'reference') return;

    const seed = SEEDS.find((s) => s.valueHelpID === VALUE_HELP_IDS.defectCode)!;
    await db.run(
        UPDATE(VALUE_HELPS).set({
            sourceType: 'static',
            staticEntries: seed.staticEntries,
            returnMapping: seed.returnMapping,
            dependsOn: seed.dependsOn,
            description: seed.description,
            // Không còn đọc bảng nào nữa — xoá hẳn để không ai đọc nhầm cấu hình.
            referenceTable: null,
            keyColumn: null,
            textColumn: null,
        }).where({ ID: row.ID }),
    );
    LOG.info('Đã nâng DEFECT_CODE từ reference lên static (kèm defectClass và codeGroup)');
}

export const STANDARD_TEAM_DIRECTORY = retailCases.map((c, i) => ({
    partnerId: String(210000 + i), partnerName: c.owner, functionTitle: c.owner, partnerRole: '8D Team Leader', email: '', phone: '',
}));

export async function seedStandardTeamDirectory(db: any): Promise<void> {
    try {
        const existing = await db.run(
            SELECT.from('cnma.proresolve.HistoricalTeamMembers').columns('partnerId'),
        );
        const have = new Set((existing as any[]).map((r) => String(r.partnerId ?? '').replace(/^BP-/i, '')));

        for (const member of STANDARD_TEAM_DIRECTORY) {
            if (!have.has(member.partnerId)) {
                await db.run(
                    INSERT.into('cnma.proresolve.HistoricalTeamMembers').entries({
                        ID: cds.utils.uuid(),
                        partnerId: member.partnerId,
                        partnerName: member.partnerName,
                        functionTitle: member.functionTitle,
                        partnerRole: member.partnerRole,
                        email: member.email,
                        phone: member.phone,
                    }),
                );
                have.add(member.partnerId);
            } else {
                await db.run(
                    UPDATE('cnma.proresolve.HistoricalTeamMembers').set({
                        partnerName: member.partnerName,
                        functionTitle: member.functionTitle,
                        email: member.email,
                        phone: member.phone,
                    }).where({ partnerId: member.partnerId }),
                );
            }
        }
        LOG.info(`Đã seed/cập nhật danh mục nhân sự chuẩn (${STANDARD_TEAM_DIRECTORY.length} hồ sơ chuyên môn)`);
    } catch (e: any) {
        LOG.warn(`Không seed được danh mục nhân sự chuẩn: ${e.message}`);
    }
}

/**
 * Tự động đảm bảo danh sách lỗi mẫu Q1, Q2, Q3 luôn sẵn sàng trong hệ thống
 * để kiểm thử tính năng tạo và phân tích 8D Report (Analyze Dialog).
 */
export async function seedSampleDefects(db: any): Promise<void> {
    try {
        const existing = await db.run(
            SELECT.from('cnma.proresolve.Defects').columns('defectId'),
        );
        const have = new Set((existing as any[]).map((r) => r.defectId));

        let addedCount = 0;
        for (const item of ADDITIONAL_Q_DEFECTS) {
            if (!have.has(item.defectId)) {
                await db.run(
                    INSERT.into('cnma.proresolve.Defects').entries({
                        ID: item.id,
                        defectId: item.defectId,
                        origin: item.origin,
                        status: item.status,
                        symptomShortText: item.symptomShortText,
                        foundDate: item.foundDate,
                        defectQuantity: item.defectQuantity,
                        defectQuantityUom: item.defectQuantityUom,
                        referenceNumber: item.referenceNumber,
                        plant: item.plant,
                        materialId: item.materialId,
                        materialDesc: item.materialDesc,
                        materialGroup: item.materialGroup,
                        batchId: item.batchId,
                        workCenterId: item.workCenterId,
                        workCenterDesc: item.workCenterDesc,
                        defectCodeGroup: item.defectCodeGroup,
                        defectCode: item.defectCode,
                        defectText: item.defectText,
                        defectClass: item.defectClass,
                        entryMode: item.entryMode,
                        inspectionLotId: item.inspectionLotId,
                        reportedBy: item.reportedBy,
                        coordinator: item.coordinator,
                        department: item.department,
                        complaintReference: item.complaintReference,
                        customerPlantContact: item.customerPlantContact,
                        slaResponseDue: item.slaResponseDue,
                    }),
                );

                for (const char of item.characteristics) {
                    await db.run(
                        INSERT.into('cnma.proresolve.DefectCharacteristics').entries({
                            ID: cds.utils.uuid(),
                            defect_ID: item.id,
                            lineNo: char.lineNo,
                            characteristic: char.characteristic,
                            measuredValue: char.measuredValue,
                            specLowerLimit: char.specLowerLimit ?? null,
                            specUpperLimit: char.specUpperLimit ?? null,
                            specUom: char.specUom ?? null,
                            valuation: char.valuation,
                            equipment: char.equipment ?? null,
                        }),
                    );
                }
                have.add(item.defectId);
                addedCount++;
            }
        }
        if (addedCount > 0) {
            LOG.info(`Đã seed ${addedCount} lỗi kiểm thử mẫu mới vào cnma.proresolve.Defects`);
        }
    } catch (e: any) {
        LOG.warn(`Không seed được danh mục lỗi kiểm thử mẫu: ${e.message}`);
    }
}

