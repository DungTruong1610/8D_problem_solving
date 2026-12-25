// Opens the 8D investigations listed in data/healthcare/investigations.json on a
// RUNNING backend, so the dashboard and worklist have work in several states.
// Safe to run again: incidents already under investigation are left alone.
//   node scripts/seed-demo.mjs [baseUrl]
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:4018';
const SRV = `${BASE}/api/cnma/EIGHTD_SRV`;
const headers = {
    Authorization: `Basic ${Buffer.from('engineer:demo').toString('base64')}`,
    'Content-Type': 'application/json',
};

const api = async (path, body) => {
    const res = await fetch(`${SRV}/${path}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
    return json;
};

const plan = JSON.parse(readFileSync(new URL('../data/healthcare/investigations.json', import.meta.url), 'utf8'));
let failed = 0;
for (const { incidentId, dueDate, coordinator } of plan) {
    try {
        const [incident] = (await api(`Incidents?$filter=incidentId eq '${incidentId}'`)).value;
        if (!incident) throw new Error('không tìm thấy sự cố');
        const existing = (await api(`Reports?$filter=incidentId eq '${incidentId}'&$select=ID`)).value;
        if (existing.length) {
            console.log(`${incidentId}: đã có hồ sơ 8D`);
            continue;
        }
        await api('startEightD', { incidentKey: incident.ID, title: '', dueDate: dueDate ?? '', coordinator });
        console.log(`${incidentId}: đã mở hồ sơ 8D`);
    } catch (error) {
        failed++;
        console.error(`${incidentId}: ${error.message}`);
    }
}
process.exit(failed ? 1 : 0);
