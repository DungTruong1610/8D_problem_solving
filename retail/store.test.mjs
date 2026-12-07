import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openRetailStore } from './store.mjs'

test('retail seed, evidence, concurrent reviews, failed verification and durable closure', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'se215-store-'))
  const path = join(dir, 'test.sqlite')
  let store = openRetailStore(path)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const all = store.list()
  assert.equal(all.length, 10)
  const main = all[0]
  assert.equal(main.id, 'CA-1039')
  assert.equal(main.stage, 4)
  for (const item of all) assert.ok(item.evidence.length >= 2)
  const first = {
    decision: 'approve',
    revision: 0,
    stage: 4,
    reviewer: 'Kiểm thử',
    finding: 'Đã đối chiếu hồ sơ.',
  }
  const review = (stage, revision, decision = 'approve') =>
    store.review(main.id, { ...first, stage, revision, decision })
  assert.throws(() => store.review(main.id, { ...first, finding: '' }), { status: 400 })
  review(4, 0)
  assert.throws(() => review(4, 0), { status: 409 })
  review(5, 1)
  review(6, 2, 'revise')
  assert.equal(store.list()[0].stage, 5)
  store.close()
  store = openRetailStore(path)
  assert.equal(store.list().length, 10)
  assert.equal(store.reviews(main.id).length, 3)
  review(5, 3)
  review(6, 4)
  review(7, 5)
  review(8, 6)
  assert.equal(store.list()[0].stage, 9)
  assert.throws(() => review(8, 7), { status: 409 })
})
