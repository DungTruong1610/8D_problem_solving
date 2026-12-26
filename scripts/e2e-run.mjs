// Fresh throwaway database -> backend -> E2E scenarios -> stop. Run with the Node version of .node-version:
//   node scripts/e2e-run.mjs
import { spawnSync } from 'node:child_process';
import { startServer } from './e2e-server.mjs';

const { base, stop, clean } = await startServer({
    port: process.env.E2E_PORT || 4029,
    db: 'db.e2e.sqlite',
    log: 'e2e-server.log',
    env: { MOCK_LLM: 'true', DEMO_ACCOUNTS: 'true', DEMO_ADMIN: 'true' },
});

// The library is seeded after the port opens.
const seeded = async () => {
    const res = await fetch(`${base}/api/cnma/EIGHTD_SRV/HistoricalCases/$count`, { headers: { Authorization: `Basic ${btoa('engineer:demo')}` } });
    return res.ok && Number(await res.text()) > 0;
};
for (let i = 0; i < 120 && !(await seeded().catch(() => false)); i++) await new Promise((r) => setTimeout(r, 1000));
await new Promise((r) => setTimeout(r, 3000));

const status = spawnSync(process.execPath, ['scripts/e2e-healthcare.mjs', base], { stdio: 'inherit' }).status ?? 1;
stop();
if (status === 0) clean();
process.exit(status);
