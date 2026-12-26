/**
 * The VNPT adapters are never exercised against the real service here: `fetch`
 * is replaced. What is pinned down is what must hold without keys or when the
 * service misbehaves: mock is labelled, a failed live call fails, nothing leaks.
 */

import { MAX_FILE_BYTES, serviceMode, vnptMode, vnptRequest } from '../client';
import { askSop } from '../smartBot';
import { readDocument } from '../smartReader';

const KEYS = {
    VNPT_MODE: 'live',
    VNPT_SMARTREADER_TOKEN_ID: 'token-id-value',
    VNPT_SMARTREADER_TOKEN_KEY: 'token-key-value',
    VNPT_SMARTREADER_ACCESS_TOKEN: 'access-token-value',
};
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

let fetchMock: jest.SpyInstance;
beforeEach(() => { fetchMock = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('unexpected call')); });
afterEach(() => fetchMock.mockRestore());

describe('chế độ dịch vụ', () => {
    it('không đặt gì là mock, giá trị lạ là tắt, live thiếu khóa là chưa sẵn sàng', () => {
        expect(vnptMode({})).toBe('mock');
        expect(vnptMode({ VNPT_MODE: 'prod' })).toBe('off');
        expect(serviceMode('smartreader', { VNPT_MODE: 'live' })).toBe('unavailable');
        expect(serviceMode('smartreader', KEYS)).toBe('live');
    });

    it('mock trả kết quả có nhãn mock và không gọi mạng', async () => {
        const result = await readDocument('a.pdf', 'application/pdf', PDF, { env: {} });
        expect(result.mode).toBe('mock');
        expect(result.message).toBeTruthy();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('thiếu khóa thì báo chưa sẵn sàng, không trả văn bản giả', async () => {
        const result = await readDocument('a.pdf', 'application/pdf', PDF, { env: { VNPT_MODE: 'live' } });
        expect(result).toEqual(expect.objectContaining({ mode: 'unavailable', text: '' }));
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('tra cứu quy trình (SmartBot chưa có đường gọi thật)', () => {
    it.each(['mock', 'live'])('VNPT_MODE=%s: vẫn tìm trong tài liệu quy trình, luôn ghi nhãn mock', (mode) => {
        const result = askSop('xử lý khi máy sinh hóa báo lỗi bơm', { env: { ...KEYS, VNPT_MODE: mode } });
        expect(result.mode).toBe('mock');
        expect(result.answer).toMatch(/^MOCK/);
        expect(result.citations.length).toBeGreaterThan(0);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('VNPT_MODE=off thì tắt', () => {
        expect(askSop('xử lý khi máy sinh hóa báo lỗi bơm', { env: { VNPT_MODE: 'off' } }))
            .toEqual(expect.objectContaining({ mode: 'unavailable', citations: [] }));
    });
});

describe('giới hạn đầu vào', () => {
    it.each([
        ['loại tệp lạ', 'text/plain', PDF],
        ['tệp rỗng', 'application/pdf', new Uint8Array()],
        ['tệp quá 10 MB', 'application/pdf', new Uint8Array(MAX_FILE_BYTES + 1)],
    ])('từ chối %s trước khi gửi', async (_name, type, bytes) => {
        await expect(readDocument('a', type, bytes, { env: KEYS })).rejects.toMatchObject({ code: 400 });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('gọi thật', () => {
    it('tải tệp rồi đọc chữ, khóa đi trong header', async () => {
        fetchMock
            .mockResolvedValueOnce(answer(200, { object: { hash: 'h1' } }))
            .mockResolvedValueOnce(answer(200, { object: { lines: ['Dòng 1', 'Dòng 2'] } }));

        const result = await readDocument('a.pdf', 'application/pdf', PDF, { env: KEYS });

        expect(result).toEqual(expect.objectContaining({ mode: 'live', text: 'Dòng 1\nDòng 2' }));
        expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'Token-id': 'token-id-value' });
    });

    it('dịch vụ thật trả dòng theo từng trang: đọc đủ mọi trang', async () => {
        fetchMock
            .mockResolvedValueOnce(answer(200, { object: { hash: 'h1' } }))
            .mockResolvedValueOnce(answer(200, { object: { num_of_pages: 2, lines: [['Mã lỗi: E-PMP-12', 'Dòng 2'], ['Trang hai']] } }));

        const result = await readDocument('a.pdf', 'application/pdf', PDF, { env: KEYS });

        expect(result).toEqual(expect.objectContaining({ mode: 'live', message: null, text: 'Mã lỗi: E-PMP-12\nDòng 2\nTrang hai' }));
    });

    it('lỗi 401 là lỗi, không thử lại, không rơi về mock, không lộ khóa', async () => {
        fetchMock.mockResolvedValue(answer(401, { message: 'token-key-value rejected' }));

        const failure = await readDocument('a.pdf', 'application/pdf', PDF, { env: KEYS }).catch((e: Error) => e);

        expect(failure).toMatchObject({ code: 502 });
        expect((failure as Error).message).not.toMatch(/token-|access-/);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('lỗi 500 chỉ thử lại đúng một lần', async () => {
        fetchMock.mockImplementation(async () => answer(500));
        await expect(vnptRequest('smartreader', '/x', { body: '{}' }, { env: KEYS })).rejects.toMatchObject({ code: 502 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('hết thời gian chờ trả 504', async () => {
        fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
            init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
        }));
        await expect(vnptRequest('smartreader', '/x', { body: '{}' }, { env: KEYS, timeoutMs: 20 }))
            .rejects.toMatchObject({ code: 504 });
    });

    it('phản hồi không đúng dạng là lỗi', async () => {
        fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
        await expect(vnptRequest('smartreader', '/x', { body: '{}' }, { env: KEYS })).rejects.toMatchObject({ code: 502 });
    });
});
