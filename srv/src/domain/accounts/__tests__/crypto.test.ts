import crypto from 'node:crypto';
import { createGoogleVerifier } from '../googleIdToken';
import { hashPassword, passwordProblem, verifyPassword } from '../password';
import { rateLimiter } from '../rateLimit';
import { decryptSecret, encryptSecret, encryptionReady } from '../secretBox';

// Password hashing is slow on purpose, and slower still on a busy machine.
jest.setTimeout(60_000);

describe('passwords', () => {
    it('is stored salted and slow, and only the right one passes', async () => {
        const stored = await hashPassword('một mật khẩu dài');
        expect(stored).not.toContain('mật khẩu');
        expect(stored).not.toBe(await hashPassword('một mật khẩu dài'));
        expect(await verifyPassword('một mật khẩu dài', stored)).toBe(true);
        expect(await verifyPassword('một mật khẩu dàj', stored)).toBe(false);
    });

    it('an account without a password (Google only) accepts none', async () => {
        for (const stored of [null, '', 'rubbish', 'scrypt$x$y$z']) expect(await verifyPassword('', stored)).toBe(false);
    });

    it('refuses short, common and huge passwords with a reason', () => {
        expect(passwordProblem('1234567')).toMatch(/ít nhất 8/);
        expect(passwordProblem('password')).toMatch(/phổ biến/);
        expect(passwordProblem('aaaaaaaaaa')).toMatch(/phổ biến/);
        expect(passwordProblem('x1y2'.repeat(51))).toMatch(/200/);
        expect(passwordProblem('ten@example.com', 'ten@example.com')).toMatch(/email/);
        expect(passwordProblem('may-tho-so-7')).toBeUndefined();
    });
});

describe('API keys at rest', () => {
    const saved = process.env.APP_ENCRYPTION_KEY;
    beforeEach(() => { process.env.APP_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64'); });
    afterEach(() => { if (saved === undefined) delete process.env.APP_ENCRYPTION_KEY; else process.env.APP_ENCRYPTION_KEY = saved; });

    it('can be read back only for the same row', () => {
        const box = encryptSecret('sk-bí-mật', 'user-1/key-1');
        expect(box).not.toContain('bí-mật');
        expect(encryptSecret('sk-bí-mật', 'user-1/key-1')).not.toBe(box);
        expect(decryptSecret(box, 'user-1/key-1')).toBe('sk-bí-mật');
        // A row copied to another account does not open there.
        expect(() => decryptSecret(box, 'user-2/key-1')).toThrow('gắn lại khóa');
    });

    it('is refused after a small change, or with another server key', () => {
        const box = encryptSecret('sk', 'a');
        const middle = Math.floor(box.length / 2);
        const changed = box.slice(0, middle) + (box[middle] === 'A' ? 'B' : 'A') + box.slice(middle + 1);
        expect(() => decryptSecret(changed, 'a')).toThrow('gắn lại khóa');
        process.env.APP_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');
        expect(() => decryptSecret(box, 'a')).toThrow('gắn lại khóa');
    });

    it('nothing is stored when the server has no proper encryption key', () => {
        for (const weak of ['', 'short']) {
            process.env.APP_ENCRYPTION_KEY = weak;
            expect(encryptionReady()).toBe(false);
            expect(() => encryptSecret('sk', 'a')).toThrow('APP_ENCRYPTION_KEY');
        }
    });
});

describe('Google sign-in token', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
    const now = Math.floor(Date.now() / 1000);
    const good = {
        iss: 'https://accounts.google.com', aud: 'client-1', sub: '42', email: 'Ten.Toi@Gmail.com', email_verified: true,
        name: 'Tên Tôi', iat: now - 5, exp: now + 3000,
    };
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const sign = (claims: object, key = privateKey, header: object = { alg: 'RS256', kid: 'k1' }) => {
        const body = `${b64(header)}.${b64(claims)}`;
        return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
    };
    const fetchKeys = jest.fn(async () => ({ keys: [jwk], maxAgeMs: 60_000 }));
    const verify = createGoogleVerifier(fetchKeys);
    beforeEach(() => fetchKeys.mockClear());

    it('gives the verified address in lower case and the stable account number', async () => {
        expect(await verify(sign(good), 'client-1')).toEqual({ sub: '42', email: 'ten.toi@gmail.com', name: 'Tên Tôi' });
    });

    it.each<[string, () => string]>([
        ['signed by someone else', () => sign(good, other.privateKey)],
        ['meant for another website', () => sign({ ...good, aud: 'client-2' })],
        ['expired', () => sign({ ...good, exp: now - 400 })],
        ['from another issuer', () => sign({ ...good, iss: 'https://evil.example.com' })],
        ['with an unverified address', () => sign({ ...good, email_verified: false })],
        ['without a signature', () => `${b64({ alg: 'none' })}.${b64(good)}.`],
        ['with a symmetric algorithm', () => sign(good, privateKey, { alg: 'HS256', kid: 'k1' })],
        ['with changed content', () => { const [h, , s] = sign(good).split('.'); return `${h}.${b64({ ...good, email: 'admin@gmail.com' })}.${s}`; }],
        ['that is not a token', () => 'abc'],
    ])('refuses a token %s', async (_name, token) => {
        await expect(verify(token(), 'client-1')).rejects.toThrow('Google');
    });

    it('fetches Google keys again for an unknown key id, but not for every attempt', async () => {
        const fresh = createGoogleVerifier(fetchKeys);
        await fresh(sign(good), 'client-1');
        await fresh(sign(good), 'client-1');
        expect(fetchKeys).toHaveBeenCalledTimes(1);
        for (let i = 0; i < 3; i++) await expect(fresh(sign(good, privateKey, { alg: 'RS256', kid: 'other' }), 'client-1')).rejects.toThrow('Google');
        expect(fetchKeys.mock.calls.length).toBeLessThanOrEqual(2);
    });
});

describe('attempt limit', () => {
    it('blocks after the limit and opens again when the window has passed', () => {
        let now = 0;
        const limit = rateLimiter(3, 60_000, () => now);
        for (let i = 0; i < 3; i++) limit.hit('a');
        expect(limit.blockedSeconds('a')).toBe(60);
        expect(limit.blockedSeconds('b')).toBe(0);
        now = 61_000;
        expect(limit.blockedSeconds('a')).toBe(0);
    });

    it('a success clears the count', () => {
        const limit = rateLimiter(2, 60_000);
        limit.hit('a'); limit.hit('a'); limit.clear('a');
        expect(limit.blockedSeconds('a')).toBe(0);
    });
});
