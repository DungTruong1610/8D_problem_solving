/** Handlers of AuthService. The rules are in `domain/accounts/`. */

import cds from '@sap/cds';
import { trialAccounts, type SignedIn } from '../../auth';
import { currentAiAccess } from '../core/ai/access';
import { LlmHttpError } from '../core/ai/http';
import { listModels, PROVIDERS } from '../core/ai/providerRegistry';
import {
    activateKey, changePassword, credentialsFrom, deleteKey, fail, listKeys, listUsers, login, loginWithGoogle, logout,
    publicId, register, resetPassword, saveKey, setUserActive, setUserRoles, type Account,
} from '../domain/accounts/accountStore';
import { verifyGoogleToken } from '../domain/accounts/googleIdToken';
import { rateLimiter } from '../domain/accounts/rateLimit';
import { encryptionReady } from '../domain/accounts/secretBox';
import { replyError, rolesOf } from './healthcareHandlers';

const MINUTE = 60_000;
const wrongPasswords = rateLimiter(10, 15 * MINUTE);
const signInsByAddress = rateLimiter(60, 15 * MINUTE);
const registrations = rateLimiter(20, 60 * MINUTE);
/** Each one makes the server call another service, so nobody gets to do it endlessly. */
const providerCalls = rateLimiter(40, 10 * MINUTE);

const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? '').trim();
const addressOf = (req: any): string => String(req.http?.req?.ip ?? req._?.req?.ip ?? 'unknown');

function guard(limit: ReturnType<typeof rateLimiter>, key: string): void {
    const seconds = limit.blockedSeconds(key);
    if (seconds) throw fail(`Thử quá nhiều lần. Hãy đợi ${Math.ceil(seconds / 60)} phút rồi thử lại.`, 429);
}

function count(limit: ReturnType<typeof rateLimiter>, key: string): void {
    guard(limit, key);
    limit.hit(key);
}

/** Only a registered account has a password and keys; the trial accounts are shared by everyone. */
function accountOf(req: any): Account {
    const { account } = req.user as SignedIn;
    if (!account) throw fail('Tài khoản dùng thử là tài khoản chung và chỉ chạy MOCK. Hãy đăng ký tài khoản riêng để gắn khóa API.', 409);
    return account;
}

/** Provider errors already say what to do; only the HTTP status is added. */
function asReply(error: unknown): unknown {
    if (!(error instanceof LlmHttpError)) return error;
    return fail(error.message, error.kind === 'overloaded' || error.kind === 'network' ? 502 : 422);
}

const reply = (work: (req: any) => unknown) => async (req: any) => {
    try {
        return JSON.stringify(await work(req) ?? { ok: true });
    } catch (error) {
        return replyError(req, asReply(error));
    }
};

async function describeAi() {
    try {
        const { source, label, model } = await currentAiAccess();
        return { mode: source, label, model: model ?? null };
    } catch (error) {
        return { mode: 'error', label: error instanceof Error ? error.message : String(error), model: null };
    }
}

export function registerAuthHandlers(srv: any): void {
    srv.on('getAuthConfig', reply(() => ({
        googleClientId: googleClientId() || null,
        trialRoles: trialAccounts(),
        providers: PROVIDERS.map(({ id, label, baseUrl, model, keyPage, note }) => ({ id, label, custom: !baseUrl, model, keyPage, note })),
    })));

    srv.on('register', reply(async (req) => {
        count(registrations, addressOf(req));
        return { token: await register(req.data) };
    }));

    srv.on('login', reply(async (req) => {
        const address = addressOf(req);
        const who = `${address}|${String(req.data?.email ?? '').trim().toLowerCase()}`;
        count(signInsByAddress, address);
        count(wrongPasswords, who);
        const token = await login(req.data?.email, req.data?.password);
        wrongPasswords.clear(who);
        return { token };
    }));

    srv.on('loginGoogle', reply(async (req) => {
        if (!googleClientId()) throw fail('Máy chủ chưa bật đăng nhập Google (thiếu GOOGLE_CLIENT_ID).', 503);
        count(signInsByAddress, addressOf(req));
        const identity = await verifyGoogleToken(String(req.data?.credential ?? ''), googleClientId());
        return { token: await loginWithGoogle(identity) };
    }));

    srv.on('logout', reply(async (req) => {
        const { token } = req.user as SignedIn;
        if (token) await logout(token);
    }));

    srv.on('me', reply(async (req) => {
        const { account, trial } = req.user as SignedIn;
        return {
            id: account ? publicId(account) : String(req.user.id),
            roles: rolesOf(req),
            trial: Boolean(trial),
            owner: Boolean(account?.owner),
            displayName: account?.displayName ?? String(req.user.id),
            email: account?.email ?? null,
            google: Boolean(account?.googleSub),
            hasPassword: Boolean(account?.passwordHash),
            keyStorage: encryptionReady(),
            ai: await describeAi(),
        };
    }));

    srv.on('changePassword', reply(async (req) => {
        const account = accountOf(req);
        count(wrongPasswords, account.ID);
        await changePassword(account, req.user.token, req.data?.currentPassword, req.data?.newPassword);
        wrongPasswords.clear(account.ID);
    }));

    srv.on('listApiKeys', reply((req) => listKeys(accountOf(req))));
    srv.on('listModels', reply(async (req) => {
        const account = accountOf(req);
        count(providerCalls, account.ID);
        return { models: await listModels(await credentialsFrom(account, req.data ?? {})) };
    }));
    srv.on('saveApiKey', reply(async (req) => {
        const account = accountOf(req);
        count(providerCalls, account.ID);
        await saveKey(account, req.data ?? {});
        return listKeys(account);
    }));
    srv.on('activateApiKey', reply(async (req) => {
        await activateKey(accountOf(req), req.data?.id);
        return listKeys(accountOf(req));
    }));
    srv.on('deleteApiKey', reply(async (req) => {
        await deleteKey(accountOf(req), req.data?.id);
        return listKeys(accountOf(req));
    }));

    srv.on('listUsers', reply(() => listUsers()));
    srv.on('setUserRoles', reply(async (req) => { await setUserRoles(req.data?.userId, req.data?.roles); return listUsers(); }));
    srv.on('setUserActive', reply(async (req) => { await setUserActive(req.data?.userId, req.data?.active === true); return listUsers(); }));
    srv.on('resetUserPassword', reply(async (req) => ({ password: await resetPassword(req.data?.userId) })));

    cds.log('auth').info(
        `Đăng nhập Google: ${googleClientId() ? 'bật' : 'tắt (thiếu GOOGLE_CLIENT_ID)'}. Lưu khóa API: ${encryptionReady() ? 'bật' : 'tắt (thiếu APP_ENCRYPTION_KEY)'}. `
        + `Tài khoản dùng thử: ${trialAccounts().join(', ') || 'tắt'}.`,
    );
}
