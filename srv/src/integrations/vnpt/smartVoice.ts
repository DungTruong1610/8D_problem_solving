/** SmartVoice: speech to text, the basic synchronous API (file up to 10 MB). */

import { assertFileSize, serviceMode, vnptRequest } from './client';
import { VnptError } from './errors';
import { MOCK_MESSAGE, MOCK_TRANSCRIPT } from './mock';
import type { Transcription } from './types';

const AUDIO_TYPES = ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg'];
const PROVIDER = 'vnpt-smartvoice';

export async function transcribe(
    mediaType: string,
    bytes: Uint8Array,
    options: { env?: Record<string, string | undefined>; timeoutMs?: number } = {},
): Promise<Transcription> {
    if (!AUDIO_TYPES.includes(mediaType)) throw new VnptError('Chỉ nhận âm thanh WAV hoặc MP3.', 400);
    assertFileSize(bytes);

    const mode = serviceMode('smartvoice', options.env);
    if (mode === 'mock') return { mode, provider: PROVIDER, transcript: MOCK_TRANSCRIPT, message: MOCK_MESSAGE };
    if (mode === 'unavailable') {
        return { mode, provider: PROVIDER, transcript: '', message: 'Dịch vụ chuyển giọng nói chưa được cấu hình. Hãy nhập tay.' };
    }

    const response = await vnptRequest('smartvoice', '/stt-service/v3/standard', { body: bytes, contentType: mediaType }, options);
    const transcript = response.object.transcript;
    if (typeof transcript !== 'string') throw new VnptError('VNPT SmartVoice không trả về nội dung.', 502);
    return { mode, provider: PROVIDER, transcript, message: transcript ? null : 'Không nhận được lời nói nào.' };
}
