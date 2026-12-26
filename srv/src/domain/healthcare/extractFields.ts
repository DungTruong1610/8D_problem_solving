/**
 * Proposes form fields from document text with fixed patterns. No model: what is
 * not written in the text is not proposed, and a person confirms every value.
 */

import { FIELD_LABEL, parseInstant, type ObservedField } from '../../../../shared/incident-timeline';

export interface ExtractedField {
    field: string;
    value: string;
    /** 'dòng N' */
    locator: string;
    label: string;
}

const TIME_WORDS: [ObservedField, RegExp][] = [
    ['restoredAt', /khôi phục|hoạt động (trở )?lại|trở lại|sẵn sàng/],
    ['reportedAt', /báo cáo|đã báo|gửi phiếu|thời điểm báo/],
    ['detectedAt', /phát hiện/],
    ['stoppedAt', /ngừng|dừng/],
];
/** E-PMP-12, CT-IMB-04, PWR-UPS-01; OCR may put a space after a hyphen. Equipment codes (LAB-A01) do not have this shape. */
const ERROR_CODE = /\b[A-Z]{1,3}-\s?[A-Z]{2,4}-\s?\d{2}\b/gi;
const CLOCK = /\b([01]?\d|2[0-3])\s*(?::|h|giờ)\s*([0-5]\d)\b/i;
const SYMPTOM = /^\s*(?:hiện tượng|mô tả sự cố)\s*[:\-]\s*(.+)$/i;

const pad = (n: string | number) => String(n).padStart(2, '0');

/** First dd/mm/yyyy, dd-mm-yyyy or yyyy-mm-dd in the line, as ISO. */
function dateIn(line: string): string | null {
    const iso = line.match(/\b(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const local = line.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
    return local ? `${local[3]}-${pad(local[2])}-${pad(local[1])}` : null;
}

export function extractFields(text: string, equipmentIds: readonly string[] = []): ExtractedField[] {
    const lines = String(text ?? '').normalize('NFC').split(/\r?\n/);
    const documentDate = lines.map(dateIn).find(Boolean) ?? null;
    const found = new Map<string, ExtractedField>();
    const add = (field: string, value: string, index: number, label: string) => {
        const key = `${field}|${value}`;
        if (!found.has(key)) found.set(key, { field, value, locator: `dòng ${index + 1}`, label });
    };

    lines.forEach((line, index) => {
        for (const id of equipmentIds) {
            const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            if (new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'i').test(line)) {
                add('equipment.equipmentId', id, index, FIELD_LABEL.equipmentId);
            }
        }
        for (const [code] of line.matchAll(ERROR_CODE)) add('errorCode', code.replace(/\s/g, '').toUpperCase(), index, 'Mã lỗi');

        const symptom = line.match(SYMPTOM);
        if (symptom) add('symptomShortText', symptom[1].trim().slice(0, 255), index, 'Hiện tượng');

        const clock = line.match(CLOCK);
        const lower = line.toLowerCase();
        const field = TIME_WORDS.find(([, words]) => words.test(lower))?.[0];
        // A clock time without a date is not a moment; nothing is assumed to be "today".
        const date = dateIn(line) ?? documentDate;
        if (!clock || !field || !date) return;
        // shortcut: paper documents are read as Vietnam time (+07:00); take the zone from the hospital record when there are several.
        const value = `${date}T${pad(clock[1])}:${clock[2]}:00+07:00`;
        if (parseInstant(value) !== null) add(`observations.${field}`, value, index, FIELD_LABEL[field]);
    });
    return [...found.values()];
}
