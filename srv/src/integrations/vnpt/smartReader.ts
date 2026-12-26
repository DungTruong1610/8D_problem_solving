/** SmartReader: printed text out of a PDF or image (upload, then scan). */

import { assertFileSize, serviceMode, vnptRequest } from './client';
import { VnptError } from './errors';
import { MOCK_DOCUMENT_TEXT, MOCK_MESSAGE } from './mock';
import type { DocumentText } from './types';

const FILE_TYPES: Record<string, string> = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic',
};
const PROVIDER = 'vnpt-smartreader';

export async function readDocument(
    fileName: string,
    mediaType: string,
    bytes: Uint8Array,
    options: { env?: Record<string, string | undefined>; timeoutMs?: number } = {},
): Promise<DocumentText> {
    const fileType = FILE_TYPES[mediaType];
    if (!fileType) throw new VnptError('Chỉ nhận tệp PDF, JPG, PNG hoặc HEIC.', 400);
    assertFileSize(bytes);

    const mode = serviceMode('smartreader', options.env);
    if (mode === 'mock') return { mode, provider: PROVIDER, text: MOCK_DOCUMENT_TEXT, message: MOCK_MESSAGE };
    if (mode === 'unavailable') {
        return { mode, provider: PROVIDER, text: '', message: 'Dịch vụ đọc tài liệu chưa được cấu hình. Hãy nhập tay.' };
    }

    const form = new FormData();
    form.append('file', new Blob([Buffer.from(bytes)], { type: mediaType }), fileName || `document.${fileType}`);
    form.append('title', fileName || 'document');
    form.append('description', '8D incident intake');
    const uploaded = await vnptRequest('smartreader', '/file-service/v1/addFile', { body: form }, options);
    const hash = uploaded.object.hash;
    if (!hash) throw new VnptError('VNPT SmartReader không trả về mã tệp.', 502);

    const scanned = await vnptRequest('smartreader', '/rpa-service/aidigdoc/v1/ocr/scan', {
        body: JSON.stringify({ file_hash: hash, file_type: fileType, details: false }),
        contentType: 'application/json',
    }, options);
    const lines = scanned.object.lines;
    if (!Array.isArray(lines)) throw new VnptError('VNPT SmartReader không trả về dòng văn bản.', 502);
    // The live service returns one list of lines per page.
    const text = lines.flat().filter((l) => typeof l === 'string').join('\n');
    return { mode, provider: PROVIDER, text, message: text ? null : 'Không đọc được chữ nào trong tệp.' };
}
