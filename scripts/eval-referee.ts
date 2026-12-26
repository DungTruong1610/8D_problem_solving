// Blind check of the AI Referee on closed library cases: does it reach the branch
// the investigation recorded, without being shown it? Same code path as the product,
// with whatever model the environment configures (see .env.example).
//   npx tsx scripts/eval-referee.ts <out.json> [casesPerBranch=5]
//
// The selection rule is fixed before any answer is seen: per recorded branch, the
// lowest case ids first. A case whose evidence repeats the recorded answer is left
// out, and so is the effectiveness record, which is written after the fix.
// Re-running with the same file only asks for the cases it does not have yet.
//
// Limits for the "facts against the hypothesis" rules, set on 2026-12-26 before any
// run (the earlier prompt gave one in 26 of 174 answers):
//   weighed    >= 90% of answers that pick a branch name a fact against it, or say what was compared
//   against    >= 60% of the cases whose record holds a reading within limits or disputed times
//              name a fact against the hypothesis or rule out a branch
//   agreement  the recorded branch in >= 70%, the limit already used in docs 17
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { currentAiAccess, runWithAiAccess, serverAiAccess } from '../srv/src/core/ai/access';
import { resolveModel } from '../srv/src/core/ai/llmClient';
import { auditBlindEvidence, buildBlindEvidence } from '../srv/src/domain/eightd/blindEvidence';
import { mapCase } from '../srv/src/domain/eightd/caseMapper';
import { diagnoseIndependently } from '../srv/src/domain/eightd/eightDAnalyzer';
import { factsToWeigh } from '../srv/src/domain/eightd/independentAnalysis';

const LIBRARY = join(__dirname, '../data/healthcare/library');
const [out, perBranchArg] = process.argv.slice(2);
if (!out) throw new Error('Usage: tsx scripts/eval-referee.ts <out.json> [casesPerBranch]');
const perBranch = Number(perBranchArg ?? 5);

interface Row {
    incidentId: string;
    recorded: string;
    ai: string | null;
    runnerUp: string | null;
    confidence: number | null;
    statement: string;
    against?: string[];
    compared?: string;
    ruledOut?: string[];
    factsToWeigh?: number;
    seconds: number;
    tokens: number;
    error?: string;
}

const chosen: Array<{ context: ReturnType<typeof mapCase>; recorded: string }> = [];
const excluded: string[] = [];
const taken: Record<string, number> = {};
for (const file of readdirSync(LIBRARY).filter((f) => f.endsWith('.json')).sort()) {
    const raw = JSON.parse(readFileSync(join(LIBRARY, file), 'utf8'));
    raw.sources = raw.sources.filter((s: { kind: string }) => s.kind !== 'inspection-report');
    const context = mapCase(raw);
    const recorded = context.rootCause?.category;
    if (!recorded) continue;
    if (auditBlindEvidence(buildBlindEvidence(context), context).length) {
        excluded.push(context.incidentId);
        continue;
    }
    if ((taken[recorded] ?? 0) >= perBranch) continue;
    taken[recorded] = (taken[recorded] ?? 0) + 1;
    chosen.push({ context, recorded });
}

const rows: Row[] = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).rows : [];

async function main() {
    const model = `${(await currentAiAccess()).name} / ${await resolveModel('reviewQuality')}`;
    for (const { context, recorded } of chosen) {
        if (rows.some((r) => r.incidentId === context.incidentId && !r.error)) continue;
        const started = Date.now();
        const row: Row = { incidentId: context.incidentId, recorded, ai: null, runnerUp: null, confidence: null, statement: '', seconds: 0, tokens: 0 };
        try {
            const { analysis: { finding }, tokens } = await diagnoseIndependently(context);
            Object.assign(row, {
                ai: finding.rootCauseCategory, runnerUp: finding.runnerUpCategory,
                confidence: finding.confidence, statement: finding.rootCauseStatement, tokens,
                against: finding.contradictingEvidence, compared: finding.contradictionCheck,
                ruledOut: finding.ruledOut.map((r) => r.category), factsToWeigh: factsToWeigh(buildBlindEvidence(context)).length,
            });
        } catch (error) {
            row.error = error instanceof Error ? error.message : String(error);
        }
        row.seconds = Math.round((Date.now() - started) / 1000);
        rows.splice(0, rows.length, ...rows.filter((r) => r.incidentId !== row.incidentId), row);

        const answered = rows.filter((r) => !r.error);
        const picked = answered.filter((r) => r.ai);
        const weighable = picked.filter((r) => r.factsToWeigh);
        const summary = {
            model, planned: chosen.length, answered: answered.length, failed: rows.length - answered.length,
            agrees: answered.filter((r) => r.ai === r.recorded).length,
            abstains: answered.filter((r) => !r.ai).length,
            differs: answered.filter((r) => r.ai && r.ai !== r.recorded).length,
            differsButNamesItSecond: answered.filter((r) => r.ai && r.ai !== r.recorded && r.runnerUp === r.recorded).length,
            weighed: `${picked.filter((r) => r.against?.length || r.compared).length} of ${picked.length}`,
            against: `${weighable.filter((r) => r.against?.length || r.ruledOut?.length).length} of ${weighable.length}`,
            alwaysGuessingTheCommonestBranch: Math.max(...Object.values(taken)),
            excludedBecauseEvidenceRepeatsTheAnswer: excluded,
        };
        writeFileSync(out, `${JSON.stringify({ measuredOn: new Date().toISOString(), summary, rows }, null, 2)}\n`);
        console.log(`${row.incidentId} recorded=${recorded} ai=${row.ai ?? '-'} second=${row.runnerUp ?? '-'} ${row.seconds}s ${row.error ?? ''}`);
    }
}

void runWithAiAccess(async () => serverAiAccess(), main);
