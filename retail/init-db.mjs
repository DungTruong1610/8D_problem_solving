import { existsSync, linkSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const target = path.join(root, 'retail', 'cap-se215.sqlite')
if (!existsSync(target)) {
  // Deploy to a sibling first. A failed or concurrent startup must never reset a user's DB.
  const temporary = 'retail/init-' + randomUUID() + '.sqlite'
  const staging = path.join(root, temporary)
  try {
    const result = spawnSync(
      process.execPath,
      ['node_modules/@sap/cds-dk/bin/cds.js', 'deploy', '--to', 'sqlite:' + temporary],
      { cwd: root, stdio: 'inherit' },
    )
    if (result.status !== 0) throw new Error('CAP deployment failed: ' + (result.error || result.status))
    try {
      linkSync(staging, target)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  } finally {
    rmSync(staging, { force: true })
  }
}
console.log('SE215 SQLite: ' + target)
const upgrade = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'retail/upgrade-d4.ts'], { cwd: root, stdio: 'inherit' })
if (upgrade.status !== 0) throw new Error('Could not upgrade SE215 D4 seed data')
