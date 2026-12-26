import { extractFields } from '../extractFields';

const codes = (text: string) => extractFields(text).filter((f) => f.field === 'errorCode').map((f) => f.value);

describe('extractFields: mã lỗi', () => {
    it('nhận mã bị OCR chèn dấu cách sau gạch nối (SmartReader trả "MB- DR- 07")', () => {
        expect(codes('Mã lỗi MB- DR- 07')).toEqual(['MB-DR-07']);
        expect(codes('Mã lỗi: E-PMP-12')).toEqual(['E-PMP-12']);
    });

    it('không coi chữ ngăn bằng gạch nối và một giờ là mã lỗi', () => {
        expect(codes('KTV - LAB - 08:20 báo kỹ sư')).toEqual([]);
    });
});
