import crypto from 'node:crypto';

/** 32 MB and roughly 0.1 s for each guess. */
const N = 32_768;
const OPTIONS = { r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LENGTH = 32;

const COMMON = new Set([
    'password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', 'matkhau123', 'admin123', 'abc12345',
]);

const scrypt = (password: string, salt: Buffer, cost: number) => new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password.normalize('NFC'), salt, LENGTH, { N: cost, ...OPTIONS }, (error, key) => (error ? reject(error) : resolve(key)));
});

/** Why a new password is not accepted, or undefined. */
export function passwordProblem(password: string, email = ''): string | undefined {
    if (password.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
    if (password.length > 200) return 'Mật khẩu tối đa 200 ký tự.';
    if (COMMON.has(password.toLowerCase()) || new Set(password).size < 4) return 'Mật khẩu này quá phổ biến. Hãy chọn mật khẩu khác.';
    if (email && password.toLowerCase() === email.toLowerCase()) return 'Mật khẩu không được trùng email.';
    return undefined;
}

export async function hashPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(16);
    return `scrypt$${N}$${salt.toString('base64')}$${(await scrypt(password, salt, N)).toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
    const [kind, cost, salt, hash] = String(stored ?? '').split('$');
    const expected = Buffer.from(hash ?? '', 'base64');
    if (kind !== 'scrypt' || Number(cost) !== N || expected.length !== LENGTH) return false;
    return crypto.timingSafeEqual(await scrypt(password, Buffer.from(salt, 'base64'), N), expected);
}
