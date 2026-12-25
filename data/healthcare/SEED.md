# Seed data

All data here is synthetic. Check it with `npx tsx data/healthcare/validate.mjs`.

| Path | Loaded by |
|---|---|
| `db/data/cnma.proresolve-*.csv` | `cds deploy` |
| `data/healthcare/library/*.json` | server library seeder (closed cases; adds only missing `incidentId`s) |
| `data/healthcare/demo`, `fixtures`, `sop`, `app/8D_hackathon_ui/public/samples` | read on demand |

## Re-running `cds deploy` on an existing database

IDs are fixed, so a second deploy does not fail or duplicate rows. It is **not** data-preserving by default.

- SQLite, default settings: every table is dropped and recreated. All incidents, reports, reviews, evidence and edits made in the app are lost. Back up `db.healthcare.sqlite` first.
- SQLite with `cds.requires.db.schema_evolution = "auto"`, set in config and deployed **without** `--to`: rows created in the app are kept. Rows that exist in the CSVs are overwritten with the CSV values (seeded incident status, times, equipment master), and `NumberRanges.currentValue` goes back to the seeded value. Number allocation gives up after 12 taken numbers, so raise the counter after such a deploy if 12 or more incidents were created in the app.

## Due dates

`Incidents` has no due date column; it belongs to the investigation (`Reports.dueDate`). `investigations.json` lists the incidents to open with `startEightD(dueDate, coordinator)` to get overdue (before 2026-12-26), future and no-date examples.
