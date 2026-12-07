import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const defaultDatabase = fileURLToPath(new URL('./se215.sqlite', import.meta.url))
const samples = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'))

export function openRetailStore(filename = process.env.SE215_DB_PATH || defaultDatabase) {
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      profile TEXT NOT NULL,
      stage INTEGER NOT NULL CHECK(stage BETWEEN 1 AND 9),
      revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY,
      case_id TEXT NOT NULL REFERENCES cases(id),
      stage INTEGER NOT NULL,
      decision TEXT NOT NULL,
      reviewer TEXT NOT NULL,
      finding TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
  const insert = db.prepare(
    'INSERT INTO cases(id, profile, stage) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING',
  )
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const { id, stage, ...profile } of samples) insert.run(id, JSON.stringify(profile), stage)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }

  function list() {
    return db
      .prepare("SELECT * FROM cases ORDER BY CASE WHEN id = 'CA-1039' THEN 0 ELSE 1 END, id DESC")
      .all()
      .map(({ id, profile, stage, revision }) => ({ ...JSON.parse(profile), id, stage, revision }))
  }
  function reviews(id) {
    return db
      .prepare(
        'SELECT stage, decision, reviewer, finding, created_at FROM reviews WHERE case_id=? ORDER BY id DESC',
      )
      .all(id)
  }
  function review(id, input) {
    const { decision, revision, stage, reviewer, finding } = input ?? {}
    const fail = (status, message) => Object.assign(new Error(message), { status })
    if (
      !['approve', 'revise'].includes(decision) ||
      !Number.isInteger(revision) ||
      !Number.isInteger(stage) ||
      typeof reviewer !== 'string' ||
      !reviewer.trim() ||
      reviewer.length > 100 ||
      typeof finding !== 'string' ||
      finding.trim().length < 8 ||
      finding.length > 2000
    )
      throw fail(400, 'Điền người đánh giá và căn cứ quyết định (8–2000 ký tự).')
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = db.prepare('SELECT stage, revision FROM cases WHERE id=?').get(id)
      if (!current) throw fail(404, 'Không tìm thấy hồ sơ.')
      if (current.stage === 9 || current.stage !== stage || current.revision !== revision)
        throw fail(409, 'Hồ sơ đã thay đổi. Tải lại trước khi đánh giá.')
      let next = stage
      if (decision === 'approve') next = stage + 1
      else if (stage === 6) next = 5
      db.prepare(
        'INSERT INTO reviews(case_id, stage, decision, reviewer, finding) VALUES(?,?,?,?,?)',
      ).run(id, stage, decision, reviewer.trim(), finding.trim())
      db.prepare('UPDATE cases SET stage=?, revision=revision+1 WHERE id=?').run(next, id)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return { list, reviews, review, close: () => db.close() }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = openRetailStore()
  console.log(store.list().length + ' hồ sơ · ' + (process.env.SE215_DB_PATH || defaultDatabase))
  store.close()
}
