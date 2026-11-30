// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-licences.ts — exits 1 and lists every violation (ADR 0001, section 7):
// licences of every installed name@version of the whole tree, the deny-list and registries of bun.lock, and every
// .npmrc and bunfig.toml of the repository.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  checkBunfig,
  checkLicences,
  checkNpmrc,
  entriesFromBunLock,
  entriesFromStore,
  type LicenceViolation,
} from './lib/licences.ts'

const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'coverage'])

/** Every `.npmrc` and `bunfig.toml` under `directory`, outside dependencies and outputs. */
function registryConfigs(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : registryConfigs(path)
    return entry.name === '.npmrc' || entry.name === 'bunfig.toml' ? [path] : []
  })
}

// Every installed name@version (FR-G4), not one entry per name as `bun pm licenses` gives.
const entries = entriesFromStore(join('node_modules', '.bun'))
const configs = registryConfigs('.')
const violations: LicenceViolation[] = [
  ...checkLicences(entries, entriesFromBunLock(readFileSync('bun.lock', 'utf8'))),
  ...configs.flatMap((path) => {
    const name = relative('.', path)
    const content = readFileSync(path, 'utf8')
    return name.endsWith('.npmrc') ? checkNpmrc(name, content) : checkBunfig(name, content)
  }),
]

for (const { name, reason } of violations) console.error(`licence: ${name}: ${reason}`)
console.log(
  `licences: ${entries.length} installed packages and ${configs.length} registry file(s) checked, ${violations.length} violation(s)`,
)
process.exitCode = violations.length === 0 ? 0 : 1
