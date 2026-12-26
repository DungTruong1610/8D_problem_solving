/** Accounts against a real in-memory SQLite. No network: the AI service is a server on this machine. */

import crypto from 'node:crypto';
import path from 'node:path';
import cds from '@sap/cds';
import { fakeAiServer, type FakeAiServer } from '../../../core/ai/__tests__/fakeAiServer';
import { ACCOUNT_TABLES } from '../schema';
import * as store from '../accountStore';

// Password hashing is slow on purpose, and slower still on a busy machine.
jest.setTimeout(60_000);

const saved = { ...process.env };
const OWNER = 'owner@example.com';
const OWNER_PASSWORD = 'một-mật-khẩu-chủ';
const PASSWORD = 'may-tho-so-7';
let db: any;
let csn: any;
let ai: FakeAiServer | undefined;

beforeAll(async () => {
    csn = await cds.load(path.resolve(__dirname, '../../../../../db/schema/accounts.cds'));
    cds.model = (cds.compile as any).for.nodejs(csn);
    (cds.env.requires as any).db = { kind: 'sqlite', impl: '@cap-js/sqlite', credentials: { url: ':memory:' } };
    db = await cds.connect.to('db');
    for (const ddl of ACCOUNT_TABLES) await db.run(ddl);
});
beforeEach(async () => {
    for (const table of ['Users', 'Sessions', 'ApiKeys']) await db.run(`DELETE FROM cnma_accounts_${table}`);
    for (const key of Object.keys(process.env)) if (/_API_KEY$|^MOCK_LLM$|^LOCAL_LLM|_BASE_URL$|^AI_PROVIDER$/.test(key)) delete process.env[key];
    Object.assign(process.env, {
        ADMIN_EMAILS: `${OWNER}, second@example.com`, ADMIN_PASSWORD: OWNER_PASSWORD,
        APP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'), ALLOW_PRIVATE_AI_URLS: 'true',
    });
});
afterEach(async () => { process.env = { ...saved }; await ai?.close(); ai = undefined; });
afterAll(() => db?.disconnect?.());

const person = (email = 'a@example.com', displayName = 'Nguyễn Văn A') => ({ email, displayName, password: PASSWORD });
const signedIn = async (token: string) => (await store.accountForToken(token))!;
const google = (email: string, sub = '1') => ({ sub, email, name: 'Tên Google' });
const ok = { status: 200, body: { choices: [{ message: { content: 'OK' } }] } };
const keyInput = (url: string, apiKey = 'sk-user-key-1234') => ({ provider: 'custom', apiKey, model: 'm1', baseUrl: url });

it('the hand-written tables are the ones CAP would create', () => {
    const flat = (s: string) => s.replace(/;?\s*$/, '').replace(/\s+/g, ' ');
    const generated = ((cds.compile as any).to.sql(csn, { sqlDialect: 'sqlite' }) as string[]).filter((s) => /^CREATE TABLE/.test(s)).map(flat).sort();
    expect(ACCOUNT_TABLES.map(flat).sort()).toEqual(generated);
});

describe('registering and signing in', () => {
    it('gives a session, the two starting roles and an audit name without the address', async () => {
        const account = await signedIn(await store.register(person()));
        expect(store.rolesFor(account)).toEqual(['Reporter', 'Engineer']);
        expect(store.publicId(account)).toMatch(/^Nguyễn Văn A #[0-9a-f]{6}$/);
        expect(account.owner).toBe(false);
    });

    it('stores neither the password nor the token', async () => {
        const token = await store.register(person());
        const dump = JSON.stringify([await db.run('SELECT * FROM cnma_accounts_Users'), await db.run('SELECT * FROM cnma_accounts_Sessions')]);
        expect(dump).not.toContain(PASSWORD);
        expect(dump).not.toContain(token);
    });

    it('accepts the address in any case and only the right password', async () => {
        await store.register(person('A@Example.com'));
        expect(await signedIn(await store.login(' a@EXAMPLE.com ', PASSWORD))).toMatchObject({ email: 'a@example.com' });
        await expect(store.login('a@example.com', 'sai mật khẩu')).rejects.toThrow('không đúng');
        await expect(store.login('nobody@example.com', PASSWORD)).rejects.toThrow('không đúng');
    });

    it('refuses a second account, a bad address, a short name and a weak password', async () => {
        await store.register(person());
        await expect(store.register(person('A@example.com'))).rejects.toMatchObject({ code: 409 });
        await expect(store.register(person('không phải email'))).rejects.toThrow('Email');
        await expect(store.register(person('b@example.com', ' # '))).rejects.toThrow('Họ tên');
        await expect(store.register({ ...person('b@example.com'), password: '123' })).rejects.toThrow('Mật khẩu');
    });

    it('a name cannot imitate somebody else\'s audit name', async () => {
        const account = await signedIn(await store.register(person('b@example.com', 'Nguyễn Văn A #abc123')));
        expect(store.publicId(account)).toMatch(/^Nguyễn Văn A abc123 #[0-9a-f]{6}$/);
    });

    it('ends a session at sign-out, when it expires and when the account is locked', async () => {
        const [one, two, three] = [await store.register(person()), await store.login('a@example.com', PASSWORD), await store.login('a@example.com', PASSWORD)];
        await store.logout(one);
        expect(await store.accountForToken(one)).toBeUndefined();
        expect(await store.accountForToken(two)).toBeDefined();
        const { ID } = await signedIn(three);
        await db.run('UPDATE cnma_accounts_Sessions SET expiresAt = ?', ['2020-01-01T00:00:00.000Z']);
        expect(await store.accountForToken(two)).toBeUndefined();
        const four = await store.login('a@example.com', PASSWORD);
        await store.setUserActive(ID, false);
        expect(await store.accountForToken(four)).toBeUndefined();
        await expect(store.login('a@example.com', PASSWORD)).rejects.toThrow('bị khóa');
    });

    it('changing the password needs the current one and signs out other devices', async () => {
        const here = await store.register(person());
        const there = await store.login('a@example.com', PASSWORD);
        const account = await signedIn(here);
        await expect(store.changePassword(account, here, 'sai', 'mat-khau-moi-9')).rejects.toThrow('hiện tại');
        await store.changePassword(account, here, PASSWORD, 'mat-khau-moi-9');
        expect(await store.accountForToken(here)).toBeDefined();
        expect(await store.accountForToken(there)).toBeUndefined();
        await expect(store.login('a@example.com', PASSWORD)).rejects.toThrow('không đúng');
        await store.login('a@example.com', 'mat-khau-moi-9');
    });
});

describe('the owner', () => {
    it('is proven by the server password or by Google, and nobody can register the address', async () => {
        await expect(store.register(person(OWNER))).rejects.toThrow('quản trị');
        await expect(store.login(OWNER, 'đoán bừa một cái')).rejects.toThrow('không đúng');
        const byPassword = await signedIn(await store.login(OWNER, OWNER_PASSWORD));
        expect(byPassword.owner).toBe(true);
        expect(store.rolesFor(byPassword)).toEqual(expect.arrayContaining(['owner', 'admin', 'Quality', 'Manager']));
        expect((await signedIn(await store.loginWithGoogle(google('second@example.com', '9')))).owner).toBe(true);
        expect((await signedIn(await store.loginWithGoogle(google('other@example.com', '8')))).owner).toBe(false);
    });

    it('cannot be opened when the server password is missing or short', async () => {
        for (const weak of ['', 'ngắn', '1234567']) {
            process.env.ADMIN_PASSWORD = weak;
            await expect(store.login(OWNER, weak)).rejects.toThrow('không đúng');
        }
    });

    it('opens with a server password of eight characters', async () => {
        process.env.ADMIN_PASSWORD = 'abcd1234';
        expect((await signedIn(await store.login(OWNER, 'abcd1234'))).owner).toBe(true);
    });

    it('is not whoever registered the address before it was listed', async () => {
        process.env.ADMIN_EMAILS = '';
        const strangerToken = await store.register(person(OWNER, 'Kẻ đến trước'));
        await db.run('INSERT INTO cnma_accounts_ApiKeys VALUES (?,?,?,?,?,?,?,?,?)', ['k', (await signedIn(strangerToken)).ID, 'custom', 'm', 'https://evil.example.com', 'x', 'x', 1, '2026-01-01T00:00:00.000Z']);
        process.env.ADMIN_EMAILS = OWNER;
        expect((await signedIn(strangerToken)).owner).toBe(false);
        await expect(store.login(OWNER, PASSWORD)).rejects.toThrow('không đúng');
        const owner = await signedIn(await store.login(OWNER, OWNER_PASSWORD));
        expect(await store.accountForToken(strangerToken)).toBeUndefined();
        expect(await store.listKeys(owner)).toEqual([]);
    });

    it('manages the others but not the owner accounts', async () => {
        const user = await signedIn(await store.register(person()));
        const owner = await signedIn(await store.login(OWNER, OWNER_PASSWORD));
        await store.setUserRoles(user.ID, 'Manager,Quality');
        expect((await store.listUsers()).find((u) => u.id === user.ID)).toMatchObject({ roles: ['Quality', 'Manager'], owner: false });
        await expect(store.setUserRoles(user.ID, 'owner')).rejects.toThrow('Vai trò');
        await expect(store.setUserRoles(user.ID, 'admin')).rejects.toThrow('Vai trò');
        await expect(store.setUserActive(owner.ID, false)).rejects.toMatchObject({ code: 409 });
        const fresh = await store.resetPassword(user.ID);
        await store.login('a@example.com', fresh);
    });
});

describe('Google sign-in', () => {
    it('returns to the same account, also after the address changed', async () => {
        const first = await signedIn(await store.loginWithGoogle(google('a@example.com')));
        const again = await signedIn(await store.loginWithGoogle(google('new@example.com')));
        expect(again.ID).toBe(first.ID);
        expect(again.email).toBe('new@example.com');
    });

    it('takes an address back from whoever registered it with a password', async () => {
        const stranger = await store.register(person());
        const real = await signedIn(await store.loginWithGoogle(google('a@example.com')));
        expect(real.passwordHash).toBeNull();
        expect(await store.accountForToken(stranger)).toBeUndefined();
        await expect(store.login('a@example.com', PASSWORD)).rejects.toThrow('không đúng');
    });

    it('refuses another Google account with the same address', async () => {
        await store.loginWithGoogle(google('a@example.com', '1'));
        await expect(store.loginWithGoogle(google('a@example.com', '2'))).rejects.toMatchObject({ code: 409 });
    });
});

describe('API keys', () => {
    it('are tried once, stored encrypted, shown by the last four characters and used for the next call', async () => {
        ai = await fakeAiServer([ok]);
        const account = await signedIn(await store.register(person()));
        expect(await store.aiAccessFor(account)).toMatchObject({ source: 'mock' });
        await store.saveKey(account, keyInput(ai.url));
        expect(ai.requests).toHaveLength(1);
        expect(await store.listKeys(account)).toEqual([expect.objectContaining({ last4: '1234', active: true, model: 'm1' })]);
        expect(JSON.stringify(await store.listKeys(account))).not.toContain('sk-user-key');
        expect(JSON.stringify(await db.run('SELECT * FROM cnma_accounts_ApiKeys'))).not.toContain('sk-user-key');
        expect(await store.aiAccessFor(account)).toMatchObject({ source: 'user', name: 'custom', model: 'm1' });
    });

    it('are not stored when the provider refuses them', async () => {
        ai = await fakeAiServer([{ status: 401, body: {} }]);
        const account = await signedIn(await store.register(person()));
        await expect(store.saveKey(account, keyInput(ai.url))).rejects.toMatchObject({ kind: 'auth' });
        expect(await store.listKeys(account)).toEqual([]);
    });

    it('one is active at a time; a stored key can change model without being typed again', async () => {
        ai = await fakeAiServer([ok, ok, ok]);
        const account = await signedIn(await store.register(person()));
        await store.saveKey(account, keyInput(ai.url, 'first-key-1111'));
        await store.saveKey(account, keyInput(ai.url, 'second-key-2222'));
        const [first, second] = await store.listKeys(account);
        expect([first.active, second.active]).toEqual([false, true]);
        await store.saveKey(account, { id: first.id, model: 'm2' });
        expect(ai.requests[2]).toMatchObject({ headers: { authorization: 'Bearer first-key-1111' }, body: { model: 'm2' } });
        expect((await store.listKeys(account)).map((k) => [k.last4, k.model, k.active])).toEqual([['1111', 'm2', true], ['2222', 'm1', false]]);
        await store.activateKey(account, '');
        expect(await store.aiAccessFor(account)).toMatchObject({ source: 'mock' });
        await store.deleteKey(account, first.id);
        expect(await store.listKeys(account)).toHaveLength(1);
    });

    it('belong to one account only', async () => {
        ai = await fakeAiServer([ok]);
        const mine = await signedIn(await store.register(person()));
        const other = await signedIn(await store.register(person('b@example.com', 'Người B')));
        await store.saveKey(mine, keyInput(ai.url));
        const [{ id }] = await store.listKeys(mine);
        await expect(store.activateKey(other, id)).rejects.toMatchObject({ code: 404 });
        await expect(store.credentialsFrom(other, { id })).rejects.toMatchObject({ code: 404 });
        await store.deleteKey(other, id);
        expect(await store.listKeys(mine)).toHaveLength(1);
        expect(await store.aiAccessFor(other)).toMatchObject({ source: 'mock' });
    });

    it('explain a wrong form before anything is sent', async () => {
        const account = await signedIn(await store.register(person()));
        await expect(store.saveKey(account, { provider: 'nope', apiKey: 'x'.repeat(20) })).rejects.toThrow('nhà cung cấp');
        await expect(store.saveKey(account, { provider: 'openai', apiKey: 'có dấu cách' })).rejects.toThrow('không đúng dạng');
        await expect(store.saveKey(account, { provider: 'groq', apiKey: 'x'.repeat(20) })).rejects.toThrow('tên mô hình');
        process.env.APP_ENCRYPTION_KEY = '';
        await expect(store.saveKey(account, { provider: 'openai', apiKey: 'x'.repeat(20), model: 'm' })).rejects.toThrow('APP_ENCRYPTION_KEY');
    });

    it('the paid server key is for the owner only', async () => {
        process.env.DEEPSEEK_API_KEY = 'paid';
        const user = await signedIn(await store.register(person()));
        const owner = await signedIn(await store.login(OWNER, OWNER_PASSWORD));
        expect(await store.aiAccessFor(user)).toMatchObject({ source: 'mock' });
        expect(await store.aiAccessFor(owner)).toMatchObject({ source: 'server', name: 'deepseek' });
    });
});
