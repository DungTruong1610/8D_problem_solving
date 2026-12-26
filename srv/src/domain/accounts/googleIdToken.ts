/**
 * Checks the ID token that Google's sign-in button gives the browser: signature,
 * issuer, audience, time and a verified address.
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */

import crypto from 'node:crypto';

export interface GoogleIdentity {
    /** Google's permanent account number; the address may change. */
    sub: string;
    email: string;
    name: string;
}

type Jwk = crypto.JsonWebKey & { kid?: string };
type FetchKeys = () => Promise<{ keys: Jwk[]; maxAgeMs: number }>;

const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const CLOCK_SKEW_S = 300;
/** An unknown key id may mean Google rotated its keys, but strangers must not make us fetch at will. */
const MIN_REFETCH_MS = 60_000;

const refuse = (reason: string) => Object.assign(new Error(`Không xác nhận được đăng nhập Google: ${reason}.`), { code: 403 });

async function fetchGoogleKeys() {
    const response = await fetch(KEYS_URL, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 3600);
    return { keys: ((await response.json()) as { keys: Jwk[] }).keys, maxAgeMs: maxAge * 1000 };
}

export function createGoogleVerifier(fetchKeys: FetchKeys = fetchGoogleKeys) {
    let cache: { keys: Jwk[]; fetchedAt: number; until: number } | undefined;

    async function keyFor(kid: string): Promise<Jwk | undefined> {
        const known = cache?.keys.find((k) => k.kid === kid);
        const now = Date.now();
        if (cache && now < cache.until && (known || now - cache.fetchedAt < MIN_REFETCH_MS)) return known;
        try {
            const { keys, maxAgeMs } = await fetchKeys();
            cache = { keys, fetchedAt: now, until: now + maxAgeMs };
        } catch {
            throw Object.assign(new Error('Không lấy được khóa xác thực của Google. Hãy thử lại sau ít phút.'), { code: 503 });
        }
        return cache.keys.find((k) => k.kid === kid);
    }

    return async function verify(token: string, clientId: string): Promise<GoogleIdentity> {
        const parts = String(token).split('.');
        let header: any;
        let claims: any;
        try {
            header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
            claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        } catch {
            throw refuse('dữ liệu không hợp lệ');
        }
        // The algorithm is fixed here; the one the token names is never trusted.
        if (parts.length !== 3 || header?.alg !== 'RS256') throw refuse('chữ ký không hợp lệ');
        const jwk = await keyFor(String(header.kid));
        const signed = jwk && crypto.verify(
            'RSA-SHA256',
            Buffer.from(`${parts[0]}.${parts[1]}`),
            crypto.createPublicKey({ key: jwk, format: 'jwk' }),
            Buffer.from(parts[2], 'base64url'),
        );
        if (!signed) throw refuse('chữ ký không hợp lệ');
        const now = Date.now() / 1000;
        if (!ISSUERS.includes(claims.iss) || claims.aud !== clientId) throw refuse('mã không dành cho trang này');
        if (!(Number(claims.exp) > now - CLOCK_SKEW_S) || !(Number(claims.iat) < now + CLOCK_SKEW_S)) throw refuse('phiên đã hết hạn');
        if (!claims.sub || !claims.email || claims.email_verified !== true) throw refuse('email chưa được Google xác minh');
        return { sub: String(claims.sub), email: String(claims.email).toLowerCase(), name: String(claims.name ?? '').trim() };
    };
}

export const verifyGoogleToken = createGoogleVerifier();
