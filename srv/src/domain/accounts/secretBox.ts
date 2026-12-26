/**
 * API keys at rest: AES-256-GCM with a key that lives in the server's environment,
 * not in the database. `context` ties a value to its row, so a copied row is useless.
 */

import crypto from 'node:crypto';

const MIN_KEY_LENGTH = 32;
const fail = (message: string, code: number) => Object.assign(new Error(message), { code });

export const encryptionReady = () => (process.env.APP_ENCRYPTION_KEY ?? '').trim().length >= MIN_KEY_LENGTH;

function serverKey(): Buffer {
    if (!encryptionReady()) {
        throw fail(`Máy chủ chưa đặt APP_ENCRYPTION_KEY (ít nhất ${MIN_KEY_LENGTH} ký tự) nên chưa lưu được khóa API.`, 503);
    }
    return Buffer.from(crypto.hkdfSync('sha256', process.env.APP_ENCRYPTION_KEY!.trim(), '', '8d-healthcare/api-keys', 32));
}

export function encryptSecret(plain: string, context: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', serverKey(), iv).setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')}`;
}

export function decryptSecret(box: string, context: string): string {
    const key = serverKey();
    try {
        const raw = Buffer.from(box.replace(/^v1\./, ''), 'base64url');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(context));
        decipher.setAuthTag(raw.subarray(12, 28));
        return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
        throw fail('Không đọc được khóa API đã lưu (khóa mã hóa của máy chủ đã đổi). Hãy gắn lại khóa ở trang Tài khoản.', 409);
    }
}
