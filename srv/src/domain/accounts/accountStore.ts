/**
 * Accounts, sessions and attached API keys.
 *
 * The owner is whoever proves an address listed in ADMIN_EMAILS, by Google sign-in
 * or by ADMIN_PASSWORD; both live in the server's .env. Only the owner may use the
 * paid keys in that file. A password registration proves nothing about an address,
 * so it can never lead to the owner's rights.
 */

import crypto from 'node:crypto';
import cds from '@sap/cds';
import { mockAiAccess, serverAiAccess, userAiAccess, type AiAccess } from '../../core/ai/access';
import { assertAllowedBaseUrl } from '../../core/ai/outboundGuard';
import { providerPreset, testCredentials } from '../../core/ai/providerRegistry';
import type { GoogleIdentity } from './googleIdToken';
import { hashPassword, passwordProblem, verifyPassword } from './password';
import { decryptSecret, encryptSecret, encryptionReady } from './secretBox';

const { SELECT, INSERT, UPDATE, DELETE } = cds.ql;
const USERS = 'cnma.accounts.Users';
const SESSIONS = 'cnma.accounts.Sessions';
const KEYS = 'cnma.accounts.ApiKeys';

const SESSION_HOURS = 12;
const MAX_KEYS = 10;
export const ACCOUNT_ROLES = ['Reporter', 'Engineer', 'Quality', 'Manager'] as const;
/** Approving is granted by the owner, not taken by registering. */
const NEW_ACCOUNT_ROLES = 'Reporter,Engineer';

export interface Account {
    ID: string;
    email: string;
    displayName: string;
    passwordHash: string | null;
    googleSub: string | null;
    roles: string;
    active: boolean;
    createdAt: string;
    lastLoginAt: string | null;
    owner: boolean;
}

interface StoredKey {
    ID: string;
    userID: string;
    provider: string;
    model: string;
    baseUrl: string | null;
    secret: string;
    last4: string;
    active: boolean;
    createdAt: string;
}

export const fail = (message: string, code = 400) => Object.assign(new Error(message), { code });

// ── Owner ───────────────────────────────────────────────────────────────────

export function isOwnerEmail(email: string): boolean {
    return (process.env.ADMIN_EMAILS ?? '').toLowerCase().split(/[,;\s]+/).filter(Boolean).includes(email.toLowerCase());
}

const sha256 = (text: string) => crypto.createHash('sha256').update(text).digest();

function isOwnerPassword(password: string): boolean {
    const expected = process.env.ADMIN_PASSWORD ?? '';
    // A short one would be guessable, and an empty one would open the door.
    return expected.length >= 12 && crypto.timingSafeEqual(sha256(password), sha256(expected));
}

// ── What the rest of the app sees ───────────────────────────────────────────

/** Recorded in the audit trail and shown to colleagues, so it never holds the address. */
export const publicId = (account: Pick<Account, 'ID' | 'displayName'>) =>
    `${account.displayName} #${account.ID.replace(/-/g, '').slice(-6)}`;

export const rolesFor = (account: Pick<Account, 'roles' | 'owner'>): string[] =>
    (account.owner ? ['owner', 'admin', 'Admin', ...ACCOUNT_ROLES] : account.roles.split(',').filter(Boolean));

// ── Registration and sign-in ────────────────────────────────────────────────

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

function cleanEmail(value: unknown): string {
    const email = String(value ?? '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL.test(email)) throw fail('Email không đúng dạng ten@mien.vn.');
    return email;
}

/** One line of ordinary text. '#' is kept for the number that `publicId` adds. */
function cleanName(value: unknown): string {
    return String(value ?? '').normalize('NFC').replace(/[\p{C}#<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
}

const byEmail = async (email: string): Promise<Account | undefined> => await SELECT.one.from(USERS).where({ email }) as Account | undefined;

async function createUser(fields: { email: string; displayName: string; passwordHash?: string; googleSub?: string }): Promise<Account> {
    const row = {
        ID: crypto.randomUUID(), passwordHash: null, googleSub: null, roles: NEW_ACCOUNT_ROLES, active: true,
        createdAt: new Date().toISOString(), lastLoginAt: null, ...fields,
    };
    await INSERT.into(USERS).entries(row);
    return { ...row, owner: false };
}

async function openSession(account: Account, proven: boolean): Promise<string> {
    if (!account.active) throw fail('Tài khoản đã bị khóa. Hãy liên hệ quản trị hệ thống.');
    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    await DELETE.from(SESSIONS).where({ expiresAt: { '<': now.toISOString() } });
    await INSERT.into(SESSIONS).entries({
        tokenHash: sha256(token).toString('hex'),
        userID: account.ID,
        proven,
        expiresAt: new Date(now.getTime() + SESSION_HOURS * 3_600_000).toISOString(),
    });
    await UPDATE.entity(USERS).set({ lastLoginAt: now.toISOString() }).where({ ID: account.ID });
    return token;
}

/** Returns the session token. */
export async function register(input: { email: unknown; password: unknown; displayName: unknown }): Promise<string> {
    const email = cleanEmail(input.email);
    const password = String(input.password ?? '');
    const displayName = cleanName(input.displayName);
    if (displayName.length < 2) throw fail('Họ tên hiển thị cần ít nhất 2 ký tự.');
    const problem = passwordProblem(password, email);
    if (problem) throw fail(problem);
    if (isOwnerEmail(email)) throw fail('Email này là tài khoản quản trị. Hãy đăng nhập bằng Google hoặc bằng mật khẩu quản trị của máy chủ.');
    const passwordHash = await hashPassword(password);
    if (await byEmail(email)) throw fail('Email này đã có tài khoản. Hãy đăng nhập.', 409);
    return openSession(await createUser({ email, displayName, passwordHash }), false);
}

const WRONG = 'Email hoặc mật khẩu không đúng.';
/** Compared when there is no account, so the answer takes as long as for a real one. */
let decoy: Promise<string> | undefined;

export async function login(emailInput: unknown, passwordInput: unknown): Promise<string> {
    const email = String(emailInput ?? '').trim().toLowerCase();
    const password = String(passwordInput ?? '').slice(0, 200);
    if (isOwnerEmail(email)) {
        if (!isOwnerPassword(password)) throw fail(WRONG);
        const existing = await byEmail(email);
        // Registered by someone before the address was listed in ADMIN_EMAILS.
        if (existing?.passwordHash) await closeUnprovenAccess(existing);
        return openSession(existing ?? await createUser({ email, displayName: 'Quản trị hệ thống' }), true);
    }
    const account = await byEmail(email);
    decoy ??= hashPassword(crypto.randomUUID());
    const matches = await verifyPassword(password, account?.passwordHash || await decoy);
    if (!account?.passwordHash || !matches) throw fail(WRONG);
    return openSession(account, false);
}

export async function loginWithGoogle(identity: GoogleIdentity): Promise<string> {
    let account = await SELECT.one.from(USERS).where({ googleSub: identity.sub }) as Account | undefined;
    if (account) {
        if (account.email !== identity.email && !(await byEmail(identity.email))) {
            await UPDATE.entity(USERS).set({ email: identity.email }).where({ ID: account.ID });
        }
        return openSession(account, true);
    }
    account = await byEmail(identity.email);
    if (!account) {
        const displayName = cleanName(identity.name).length >= 2 ? cleanName(identity.name) : 'Người dùng';
        return openSession(await createUser({ email: identity.email, displayName, googleSub: identity.sub }), true);
    }
    if (account.googleSub) throw fail('Email này đã gắn với một tài khoản Google khác. Hãy liên hệ quản trị hệ thống.', 409);
    await closeUnprovenAccess(account);
    await UPDATE.entity(USERS).set({ googleSub: identity.sub }).where({ ID: account.ID });
    return openSession(account, true);
}

/**
 * Whoever registered this address with a password never proved it was theirs, and the
 * person signing in now just did. The other sign-in, its sessions and its API key
 * (which would receive this person's data) all go.
 */
async function closeUnprovenAccess(account: Account): Promise<void> {
    await UPDATE.entity(USERS).set({ passwordHash: null }).where({ ID: account.ID });
    await DELETE.from(SESSIONS).where({ userID: account.ID });
    await DELETE.from(KEYS).where({ userID: account.ID });
}

export async function accountForToken(token: string): Promise<Account | undefined> {
    const session = await SELECT.one.from(SESSIONS).where({ tokenHash: sha256(token).toString('hex') }) as
        { userID: string; proven: boolean; expiresAt: string } | undefined;
    if (!session || Date.parse(session.expiresAt) <= Date.now()) return undefined;
    const account = await SELECT.one.from(USERS).where({ ID: session.userID }) as Account | undefined;
    if (!account?.active) return undefined;
    return { ...account, owner: Boolean(session.proven) && isOwnerEmail(account.email) };
}

export async function logout(token: string): Promise<void> {
    await DELETE.from(SESSIONS).where({ tokenHash: sha256(token).toString('hex') });
}

/** Other devices are signed out; this one stays. */
export async function changePassword(account: Account, token: string, current: unknown, next: unknown): Promise<void> {
    if (account.owner) throw fail('Mật khẩu quản trị nằm trong ADMIN_PASSWORD của tệp .env trên máy chủ.');
    const password = String(next ?? '');
    if (account.passwordHash && !(await verifyPassword(String(current ?? '').slice(0, 200), account.passwordHash))) {
        throw fail('Mật khẩu hiện tại không đúng.');
    }
    const problem = passwordProblem(password, account.email);
    if (problem) throw fail(problem);
    await UPDATE.entity(USERS).set({ passwordHash: await hashPassword(password) }).where({ ID: account.ID });
    await DELETE.from(SESSIONS).where({ userID: account.ID, tokenHash: { '!=': sha256(token).toString('hex') } });
}

// ── API keys ────────────────────────────────────────────────────────────────

const boxContext = (key: Pick<StoredKey, 'ID' | 'userID'>) => `${key.userID}/${key.ID}`;
/** Reads in a transaction of its own, so no database connection is held while a provider is called. */
const readKey = async (account: Account, id: unknown): Promise<StoredKey> => {
    const key = await cds.tx(() => SELECT.one.from(KEYS).where({ ID: String(id ?? ''), userID: account.ID })) as StoredKey | undefined;
    if (!key) throw fail('Không tìm thấy khóa API này.', 404);
    return key;
};
const credentialsOf = (key: StoredKey) => ({
    provider: key.provider, model: key.model, baseUrl: key.baseUrl, apiKey: decryptSecret(key.secret, boxContext(key)),
});

export async function listKeys(account: Account) {
    const keys = await SELECT.from(KEYS).where({ userID: account.ID }).orderBy('createdAt') as StoredKey[];
    return keys.map((k) => ({
        id: k.ID, provider: k.provider, providerLabel: providerPreset(k.provider)?.label ?? k.provider, model: k.model,
        baseUrl: k.baseUrl, last4: k.last4, active: Boolean(k.active), createdAt: k.createdAt,
    }));
}

/** The credentials a form describes: a new key, or a stored one when no key was typed. */
export async function credentialsFrom(account: Account, input: { id?: unknown; provider?: unknown; apiKey?: unknown; baseUrl?: unknown; model?: unknown }) {
    const typed = String(input.apiKey ?? '').trim();
    if (!typed && input.id) {
        const stored = credentialsOf(await readKey(account, input.id));
        return { ...stored, model: String(input.model ?? '').trim() || stored.model };
    }
    const preset = providerPreset(input.provider);
    if (!preset) throw fail('Hãy chọn nhà cung cấp AI trong danh sách.');
    if (!/^[\x21-\x7e]{8,500}$/.test(typed)) throw fail('Khóa API không đúng dạng: 8–500 ký tự, không có khoảng trắng hay dấu tiếng Việt.');
    return {
        provider: preset.id, apiKey: typed, model: String(input.model ?? '').trim(),
        baseUrl: preset.baseUrl ? null : assertAllowedBaseUrl(input.baseUrl),
    };
}

/** Tried with one real call first; a key that does not work is not stored. The saved key becomes the active one. */
export async function saveKey(account: Account, input: { id?: unknown; provider?: unknown; apiKey?: unknown; baseUrl?: unknown; model?: unknown }): Promise<void> {
    if (!encryptionReady()) encryptSecret('', '');
    const credentials = await credentialsFrom(account, input);
    if (!credentials.model || credentials.model.length > 120) throw fail('Hãy chọn hoặc nhập tên mô hình.');
    await testCredentials(credentials);

    const existing = await SELECT.from(KEYS).columns('ID').where({ userID: account.ID }) as { ID: string }[];
    const ID = existing.find((k) => k.ID === input.id)?.ID ?? crypto.randomUUID();
    const row = {
        provider: credentials.provider, model: credentials.model, baseUrl: credentials.baseUrl,
        secret: encryptSecret(credentials.apiKey, boxContext({ ID, userID: account.ID })),
        last4: credentials.apiKey.slice(-4),
    };
    if (existing.some((k) => k.ID === ID)) await UPDATE.entity(KEYS).set(row).where({ ID, userID: account.ID });
    else {
        if (existing.length >= MAX_KEYS) throw fail(`Mỗi tài khoản lưu tối đa ${MAX_KEYS} khóa. Hãy xóa bớt khóa cũ.`, 409);
        await INSERT.into(KEYS).entries({ ...row, ID, userID: account.ID, active: false, createdAt: new Date().toISOString() });
    }
    await activateKey(account, ID);
}

/** An empty id turns every key off. */
export async function activateKey(account: Account, id: unknown): Promise<void> {
    const ID = String(id ?? '');
    if (ID && !(await SELECT.one.from(KEYS).columns('ID').where({ ID, userID: account.ID }))) throw fail('Không tìm thấy khóa API này.', 404);
    await UPDATE.entity(KEYS).set({ active: false }).where({ userID: account.ID });
    if (ID) await UPDATE.entity(KEYS).set({ active: true }).where({ ID, userID: account.ID });
}

export async function deleteKey(account: Account, id: unknown): Promise<void> {
    await DELETE.from(KEYS).where({ ID: String(id ?? ''), userID: account.ID });
}

/** Own active key first, then the server's keys for the owner, then the mock. */
export async function aiAccessFor(account: Account): Promise<AiAccess> {
    const key = await SELECT.one.from(KEYS).where({ userID: account.ID, active: true }) as StoredKey | undefined;
    if (key) return userAiAccess(credentialsOf(key));
    return account.owner ? serverAiAccess() : mockAiAccess();
}

// ── Administration, owner only ──────────────────────────────────────────────

export async function listUsers() {
    const users = await SELECT.from(USERS).orderBy('createdAt') as Account[];
    const keys = await SELECT.from(KEYS).columns('userID') as { userID: string }[];
    return users.map((u) => ({
        id: u.ID, email: u.email, displayName: u.displayName, roles: u.roles.split(',').filter(Boolean), active: Boolean(u.active),
        owner: isOwnerEmail(u.email), google: Boolean(u.googleSub), keys: keys.filter((k) => k.userID === u.ID).length,
        createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    }));
}

async function managedUser(id: unknown): Promise<Account> {
    const user = await SELECT.one.from(USERS).where({ ID: String(id ?? '') }) as Account | undefined;
    if (!user) throw fail('Không tìm thấy tài khoản này.', 404);
    if (isOwnerEmail(user.email)) throw fail('Tài khoản quản trị được đặt trong tệp .env của máy chủ, không sửa ở đây.', 409);
    return user;
}

export async function setUserRoles(id: unknown, roles: unknown): Promise<void> {
    const wanted = String(roles ?? '').split(',').map((r) => r.trim()).filter(Boolean);
    if (!wanted.length || wanted.some((r) => !(ACCOUNT_ROLES as readonly string[]).includes(r))) {
        throw fail(`Vai trò phải là một hoặc nhiều trong: ${ACCOUNT_ROLES.join(', ')}.`);
    }
    const user = await managedUser(id);
    await UPDATE.entity(USERS).set({ roles: ACCOUNT_ROLES.filter((r) => wanted.includes(r)).join(',') }).where({ ID: user.ID });
}

export async function setUserActive(id: unknown, active: boolean): Promise<void> {
    const user = await managedUser(id);
    await UPDATE.entity(USERS).set({ active }).where({ ID: user.ID });
    if (!active) await DELETE.from(SESSIONS).where({ userID: user.ID });
}

/** Returns the new password once; nobody can read it afterwards. */
export async function resetPassword(id: unknown): Promise<string> {
    const user = await managedUser(id);
    const password = crypto.randomBytes(9).toString('base64url');
    await UPDATE.entity(USERS).set({ passwordHash: await hashPassword(password) }).where({ ID: user.ID });
    await DELETE.from(SESSIONS).where({ userID: user.ID });
    return password;
}
