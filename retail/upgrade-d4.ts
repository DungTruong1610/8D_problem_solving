import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { mapCase } from '../srv/src/domain/eightd/caseMapper'
import cases from './cases.json'
import { retailD4 } from './d4'

// Upgrade only the original demo seed. Preserve edited investigations and approved decisions.
const db = new DatabaseSync(path.resolve(__dirname, 'cap-se215.sqlite'))
db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
try {
  const get = db.prepare(`SELECT r.ID, r.sourcePayload, r.caseContext, d.ID AS disciplineID, d.resultJson,
    d.modifiedBy, d.reviewedBy FROM cnma_proresolve_Reports r JOIN cnma_proresolve_Disciplines d
    ON d.report_ID=r.ID AND d.code='D4' WHERE r.notificationId=? AND r.createdBy='SE215'`)
  for (const c of cases) {
    const row = get.get(c.id)
    if (!row) continue
    const raw = JSON.parse(String(row.sourcePayload))
    if (raw.fiveWhyChain?.length || raw.causesIshikawa?.length) continue
    if (row.modifiedBy !== 'SE215' || (row.reviewedBy && row.reviewedBy !== c.owner)) continue
    const result = JSON.parse(String(row.resultJson))
    const cause = result.rootCause
    if (!cause || cause.fiveWhy?.length || cause.ishikawaBoard?.length > (c.id === 'CA-1039' ? 2 : 0)) continue
    const analysis = retailD4(c.id)
    Object.assign(raw, analysis.sourceFields)
    const mapped = mapCase(raw)
    const context = { ...JSON.parse(String(row.caseContext)), fiveWhy:mapped.fiveWhy, ishikawa:mapped.ishikawa }
    db.prepare('UPDATE cnma_proresolve_Reports SET sourcePayload=?,caseContext=? WHERE ID=?')
      .run(JSON.stringify(raw), JSON.stringify(context), row.ID)
    Object.assign(cause,{fiveWhy:analysis.fiveWhy,ishikawaBoard:analysis.ishikawaBoard})
    db.prepare('UPDATE cnma_proresolve_Disciplines SET resultJson=? WHERE ID=?')
      .run(JSON.stringify(result),row.disciplineID)
  }
  // Older CAP CSV imports stored boolean strings instead of SQLite integers.
  for (const col of ['dataBacked','aiGenerated']) {
    db.exec(`UPDATE cnma_proresolve_Disciplines SET ${col}=(${col}='true') WHERE createdBy='SE215' AND ${col} IN ('true','false')`)
  }
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
} finally {
  db.close()
}
