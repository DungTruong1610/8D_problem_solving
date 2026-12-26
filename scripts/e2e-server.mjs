// A backend on a fresh throwaway database, for the E2E scripts. Never touches db.healthcare.sqlite.
import { spawn, spawnSync } from 'node:child_process';
import { openSync, rmSync } from 'node:fs';

/** `prepare(db)` runs between creating the database and starting the server. */
export async function startServer({ port, db, log, env: extra, prepare }) {
    const env = {
        ...process.env,
        VNPT_MODE: 'mock',
        CDS_CONFIG: JSON.stringify({ requires: { db: { credentials: { url: db } } } }),
        ...extra,
    };
    const clean = () => ['', '-wal', '-shm'].forEach((s) => rmSync(db + s, { force: true }));

    clean();
    const deploy = spawnSync(process.execPath, ['node_modules/@sap/cds-dk/bin/cds.js', 'deploy', '--to', `sqlite:${db}`], { env, encoding: 'utf8' });
    if (deploy.status !== 0) throw new Error(`${deploy.stdout}\n${deploy.stderr}`);
    await prepare?.(db);

    const out = openSync(log, 'w');
    const server = spawn(
        process.execPath,
        ['node_modules/tsx/dist/cli.mjs', 'node_modules/@sap/cds-dk/bin/cds-tsx.js', 'serve', 'all', '--profile', 'local', '--port', String(port)],
        { env, stdio: ['ignore', out, out] },
    );
    const stop = () => {
        if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(server.pid)]);
        else server.kill();
    };

    const base = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline && server.exitCode === null) {
        await new Promise((r) => setTimeout(r, 1000));
        if (await fetch(`${base}/health/ready`).then((r) => r.ok, () => false)) return { base, stop, clean };
    }
    stop();
    throw new Error(`Backend did not become ready; see ${log}`);
}
