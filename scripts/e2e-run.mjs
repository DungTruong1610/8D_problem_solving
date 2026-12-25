// Fresh throwaway database -> backend -> E2E scenarios -> stop. Never touches
// db.healthcare.sqlite. Run with the Node version of .node-version:
//   node scripts/e2e-run.mjs
import { spawn, spawnSync } from 'node:child_process';
import { openSync, rmSync } from 'node:fs';

const PORT = process.env.E2E_PORT || '4029';
const DB = 'db.e2e.sqlite';
const env = {
    ...process.env,
    MOCK_LLM: 'true',
    VNPT_MODE: 'mock',
    CDS_CONFIG: JSON.stringify({ requires: { db: { credentials: { url: DB } } } }),
};
const clean = () => ['', '-wal', '-shm'].forEach((s) => rmSync(DB + s, { force: true }));

clean();
const deploy = spawnSync(process.execPath, ['node_modules/@sap/cds-dk/bin/cds.js', 'deploy', '--to', `sqlite:${DB}`], { env, encoding: 'utf8' });
if (deploy.status !== 0) {
    console.error(deploy.stdout, deploy.stderr);
    process.exit(1);
}

const log = openSync('e2e-server.log', 'w');
const server = spawn(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'node_modules/@sap/cds-dk/bin/cds-tsx.js', 'serve', 'all', '--profile', 'local', '--port', PORT],
    { env, stdio: ['ignore', log, log] },
);
const stop = () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(server.pid)]);
    else server.kill();
};

const base = `http://127.0.0.1:${PORT}`;
let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    ready = await fetch(`${base}/health/ready`).then((r) => r.ok, () => false);
}
// The library is seeded after the port opens.
await new Promise((r) => setTimeout(r, 8000));

let status = 1;
if (ready) status = spawnSync(process.execPath, ['scripts/e2e-healthcare.mjs', base], { stdio: 'inherit' }).status ?? 1;
else console.error('Backend did not become ready; see e2e-server.log');
stop();
if (status === 0) clean();
process.exit(status);
