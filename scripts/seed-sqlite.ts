/**
 * Seeds configuration, value helps and the closed-case library into the SQLite
 * database (after `cds deploy`). The server does the same on first start.
 * Run with: npx tsx scripts/seed-sqlite.ts
 */
import cds from '@sap/cds';
import { seedRetrievalConfig } from '../srv/src/domain/eightd/precedent/configRepository';
import { seedRetrievalProfiles } from '../srv/src/domain/eightd/precedent/profileRepository';
import { seedLibraryFromBundle } from '../srv/src/domain/eightd/precedent/librarySeeder';
import { seedValueHelps } from '../srv/src/domain/eightd/valueHelpSeeder';
import { seedDefaultModelsIfEmpty } from '../srv/src/services/aiAdminService';

async function main() {
    // Ensure database profile is sqlite
    (cds.env.requires as any).db = {
        kind: 'sqlite',
        credentials: { url: 'db.healthcare.sqlite' }
    };

    (cds.model as any) = await cds.load('*');
    const db = await cds.connect.to('db');
    console.log(`[PASS] Connected to database: ${(db as any).kind}`);

    await seedValueHelps();
    await seedRetrievalConfig();
    await seedRetrievalProfiles();
    await seedDefaultModelsIfEmpty();
    const report = await seedLibraryFromBundle();
    console.log(report
        ? `[seed-sqlite] library: ${report.inserted} inserted, ${report.skipped.length} skipped, ${report.total} read`
        : '[seed-sqlite] library: nothing to add');
    process.exit(0);
}

main().catch((err) => {
    console.error('[ERROR]', err);
    process.exit(1);
});
