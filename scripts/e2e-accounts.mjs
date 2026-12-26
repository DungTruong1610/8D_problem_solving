/**
 * Accounts and AI access, end to end on a real backend. Two AI services run in this
 * process: one stands for the owner's paid key in .env, one for a user's own key.
 * Both answer with the mock's drafts, and count who called them with which key.
 *
 *   node node_modules/tsx/dist/cli.mjs scripts/e2e-accounts.mjs
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import sqlite from 'better-sqlite3';
import { createMockProvider } from '../srv/src/core/ai/mockProvider.ts';
import { startServer } from './e2e-server.mjs';

const SECRETS = { paid: 'paid-server-key-000001', user: 'users-own-key-000002', admin: 'mat-khau-quan-tri-01', person: 'mat-khau-ca-nhan-02' };
const OWNER = 'owner@example.com';

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
    if (ok) passes++; else failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${JSON.stringify(detail)?.slice(0, 500)}`}`);
}

/** An OpenAI-style service. The first `busy` requests are answered 429. */
async function aiService() {
    const mock = createMockProvider();
    const state = { keys: [], busy: 0, refused: 0 };
    const server = createServer((req, res) => {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', async () => {
            const send = (status, body, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
            state.keys.push(String(req.headers.authorization).replace('Bearer ', ''));
            if (req.url === '/models') return send(200, { data: [{ id: 'model-b' }, { id: 'model-a' }, { id: 'some-embedding' }] });
            if (state.busy > 0) { state.busy--; state.refused++; return send(429, { error: { message: 'Rate limit' } }, { 'retry-after-ms': '200' }); }
            const { messages } = JSON.parse(raw);
            const [, schema] = String(messages.find((m) => m.role === 'system')?.content ?? '').split('REQUIRED JSON SCHEMA:\n');
            const answer = await mock.complete(messages, { responseSchema: schema ? JSON.parse(schema) : undefined });
            return send(200, { choices: [{ message: { content: answer.content }, finish_reason: 'stop' }], usage: { total_tokens: 7 } });
        });
    });
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
    return { url: `http://127.0.0.1:${server.address().port}`, state, close: () => server.close() };
}

const paid = await aiService();
const own = await aiService();
const LOG = 'e2e-accounts.log';
const { base, stop, clean } = await startServer({
    port: process.env.E2E_ACCOUNTS_PORT || 4031,
    db: 'db.e2e-accounts.sqlite',
    log: LOG,
    env: {
        MOCK_LLM: 'false', DEMO_ACCOUNTS: 'true', DEMO_ADMIN: 'false', ALLOW_PRIVATE_AI_URLS: 'true', EMBEDDINGS_DISABLED: 'true',
        ADMIN_EMAILS: OWNER, ADMIN_PASSWORD: SECRETS.admin, APP_ENCRYPTION_KEY: 'e2e-only-encryption-key-0123456789', GOOGLE_CLIENT_ID: '',
        AI_PROVIDER: '', DEEPSEEK_API_KEY: SECRETS.paid, DEEPSEEK_BASE_URL: paid.url, DEEPSEEK_MODEL: 'deepseek-flash',
        GEMINI_API_KEY: '', OPENAI_API_KEY: '', LOCAL_LLM_URL: '', OPENAI_BASE_URL: '',
        VNPT_MODE: 'live', VNPT_SMARTREADER_TOKEN_ID: 'x', VNPT_SMARTREADER_TOKEN_KEY: 'x', VNPT_SMARTREADER_ACCESS_TOKEN: 'x',
    },
    // A database from before accounts existed: the server has to add the tables itself.
    prepare: (file) => {
        const db = sqlite(file);
        for (const t of ['Users', 'Sessions', 'ApiKeys']) db.exec(`DROP TABLE cnma_accounts_${t}`);
        db.close();
    },
});

const trial = (role) => `Basic ${btoa(`${role}:demo`)}`;
async function call(who, method, path, body) {
    const res = await fetch(`${base}/api/cnma/${path}`, {
        method, headers: { ...(who ? { Authorization: who } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    let value = json?.value;
    if (typeof value === 'string') try { value = JSON.parse(value); } catch { /* plain text */ }
    return { status: res.status, headers: res.headers, value, json, error: json?.error?.message ?? (res.ok ? '' : text) };
}
const auth = (who, name, body) => (body === undefined ? call(who, 'GET', `AUTH_SRV/${name}()`) : call(who, 'POST', `AUTH_SRV/${name}`, body));
const eightD = (who, name, body) => call(who, 'POST', `EIGHTD_SRV/${name}`, body);

/** Opens the 8D of a seeded incident and waits for the draft. */
async function investigate(who, incidentId) {
    const found = await call(who, 'GET', `EIGHTD_SRV/Incidents?$filter=incidentId eq '${incidentId}'&$select=ID`);
    const opened = await eightD(who, 'startEightD', { incidentKey: found.value?.[0]?.ID });
    const id = opened.json?.value;
    if (!opened.status.toString().startsWith('2')) return { id: '', status: `not opened: ${opened.error}` };
    for (let i = 0; i < 180; i++) {
        const { json } = await call(who, 'GET', `EIGHTD_SRV/Reports(${id})?$select=status,aiProvider,aiModelAnalyze,errorMessage`);
        if (json?.status && json.status !== 'Analyzing') return { id, ...json };
        await new Promise((r) => setTimeout(r, 1000));
    }
    return { id, status: 'timeout' };
}

try {
    // ── Nobody signed in ────────────────────────────────────────────────────
    const config = await auth(null, 'getAuthConfig');
    check('sign-in page can be prepared without signing in', config.status === 200 && config.value.providers.length > 10 && config.value.googleClientId === null, config);
    check('the trial offers four roles, not the administrator', config.value.trialRoles.join() === 'reporter,engineer,quality,manager', config.value.trialRoles);
    const closed = await call(null, 'GET', 'EIGHTD_SRV/Incidents');
    check('data needs a sign-in, and the browser gets no password prompt', closed.status === 401 && !closed.headers.get('www-authenticate'), [closed.status, closed.headers.get('www-authenticate')]);
    for (const [who, name] of [[trial('admin'), 'trial administrator'], [`Basic ${btoa('engineer:wrong')}`, 'wrong trial password'], ['Bearer abc', 'made-up token']]) {
        check(`${name} is refused`, (await call(who, 'GET', 'EIGHTD_SRV/Incidents')).status === 401);
    }
    check('own-account functions are closed to strangers', (await auth(null, 'me')).status === 401 && (await auth(null, 'listUsers')).status === 401);

    // ── First visit: trial on the mock ──────────────────────────────────────
    const engineer = trial('engineer');
    const trialMe = await auth(engineer, 'me');
    check('trial account runs on the mock', trialMe.value?.trial === true && trialMe.value.ai.mode === 'mock' && trialMe.value.email === null, trialMe);
    const trialReport = await investigate(engineer, 'INC-2026-0001');
    check('trial investigation finishes, marked mock', trialReport.status === 'Analyzed' && trialReport.aiProvider === 'mock', trialReport);
    check('a trial account cannot attach a key', (await auth(engineer, 'saveApiKey', { provider: 'openai', apiKey: 'x'.repeat(20), model: 'm' })).status === 409);

    // ── Registering ─────────────────────────────────────────────────────────
    const weak = await auth(null, 'register', { email: 'a@example.com', password: '123', displayName: 'Nguyễn Văn A' });
    check('weak password is explained', weak.status === 400 && /Mật khẩu/.test(weak.error), weak);
    const registered = await auth(null, 'register', { email: 'a@example.com', password: SECRETS.person, displayName: 'Nguyễn Văn A' });
    const person = `Bearer ${registered.value?.token}`;
    const me = await auth(person, 'me');
    check('registered account: two roles, mock, no address in the audit name', me.value?.roles.join() === 'Reporter,Engineer' && me.value.ai.mode === 'mock' && /^Nguyễn Văn A #\w{6}$/.test(me.value.id), me);
    check('the owner address cannot be registered', (await auth(null, 'register', { email: OWNER, password: SECRETS.person, displayName: 'Kẻ mạo danh' })).status === 400);
    const mockReport = await investigate(person, 'INC-2026-0002');
    check('without a key the investigation stays on the mock', mockReport.status === 'Analyzed' && mockReport.aiProvider === 'mock', mockReport);
    check('nobody has touched the paid key so far', paid.state.keys.length === 0, paid.state.keys.length);

    // ── Own key ─────────────────────────────────────────────────────────────
    const form = { provider: 'custom', apiKey: SECRETS.user, baseUrl: own.url };
    const models = await auth(person, 'listModels', form);
    check('models are listed from the provider', models.value?.models?.join() === 'model-a,model-b', models);
    const keys = await auth(person, 'saveApiKey', { ...form, model: 'model-a' });
    check('key is saved, switched on and never sent back', keys.value?.[0]?.active === true && keys.value[0].last4 === '0002' && !JSON.stringify(keys.json).includes(SECRETS.user), keys);
    check('account now runs on its own key', (await auth(person, 'me')).value?.ai.mode === 'user');
    own.state.busy = 2;
    const realReport = await investigate(person, 'INC-2026-0003');
    check('investigation runs on the own key and records the provider', realReport.status === 'Analyzed' && realReport.aiProvider === 'custom' && realReport.aiModelAnalyze === 'model-a', realReport);
    check('two "busy" answers were waited for, not failed', own.state.refused === 2, own.state);
    check('only the own key was used', own.state.keys.every((k) => k === SECRETS.user) && paid.state.keys.length === 0, [new Set(own.state.keys).size, paid.state.keys.length]);
    const overwrite = await eightD(engineer, 'reanalyze', { reportID: realReport.id });
    check('a mock account cannot replace a real draft', overwrite.status === 409 && /AI thật/.test(overwrite.error), overwrite);
    const status = await call(person, 'GET', 'EIGHTD_SRV/getIntegrationStatus()');
    const mode = (answer, id) => answer.value?.services.find((s) => s.id === id)?.mode;
    check('a user sees VNPT as MOCK and the model as LIVE', mode(status, 'smartreader') === 'mock' && mode(status, 'llm') === 'live', status);

    // ── Owner ───────────────────────────────────────────────────────────────
    check('the owner needs the password from .env', (await auth(null, 'login', { email: OWNER, password: 'đoán bừa một câu' })).status === 400);
    const owner = `Bearer ${(await auth(null, 'login', { email: OWNER, password: SECRETS.admin })).value?.token}`;
    const ownerMe = await auth(owner, 'me');
    check('owner runs on the server key', ownerMe.value?.owner === true && ownerMe.value.ai.mode === 'server' && ownerMe.value.ai.label === 'DeepSeek', ownerMe);
    const ownerReport = await investigate(owner, 'INC-2026-0010');
    check('owner investigation uses the paid key', ownerReport.status === 'Analyzed' && ownerReport.aiProvider === 'deepseek' && paid.state.keys.length > 0 && paid.state.keys.every((k) => k === SECRETS.paid), [ownerReport, paid.state.keys.length]);
    check('owner sees the real VNPT connection', mode(await call(owner, 'GET', 'EIGHTD_SRV/getIntegrationStatus()'), 'smartreader') === 'live');
    const users = await auth(owner, 'listUsers');
    const row = users.value?.find((u) => u.email === 'a@example.com');
    check('owner sees the accounts', users.value?.length === 2 && row?.keys === 1, users);
    check('a normal account does not', (await auth(person, 'listUsers')).status === 403 && (await auth(person, 'setUserRoles', { userId: row?.id, roles: 'Manager' })).status === 403);
    await auth(owner, 'setUserRoles', { userId: row?.id, roles: 'Reporter,Engineer,Quality' });
    check('granted role works at once', (await auth(person, 'me')).value?.roles.join() === 'Reporter,Engineer,Quality');

    // ── Leaving ─────────────────────────────────────────────────────────────
    await auth(person, 'activateApiKey', { id: '' });
    check('switching the key off goes back to the mock', (await auth(person, 'me')).value?.ai.mode === 'mock');
    await auth(person, 'logout', {});
    check('a signed-out token is dead', (await auth(person, 'me')).status === 401);
    const again = `Bearer ${(await auth(null, 'login', { email: 'A@example.com', password: SECRETS.person })).value?.token}`;
    await auth(owner, 'setUserActive', { userId: row?.id, active: false });
    check('a locked account is out at once', (await auth(again, 'me')).status === 401 && (await auth(null, 'login', { email: 'a@example.com', password: SECRETS.person })).status === 400);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await auth(null, 'login', { email: 'b@example.com', password: `sai-${i}-xyz` })).status;
    check('guessing passwords is stopped', last === 429, last);

    // ── What stays behind ───────────────────────────────────────────────────
    const log = readFileSync(LOG, 'utf8');
    const leaked = [...Object.values(SECRETS), registered.value?.token, owner.slice(7)].filter((s) => s && log.includes(s));
    check('no password, key or token in the server log', leaked.length === 0, leaked.length);
} finally {
    stop();
    paid.close();
    own.close();
}
console.log(`\n${passes} passed, ${failures} failed`);
if (!failures) clean();
process.exit(failures ? 1 : 0);
