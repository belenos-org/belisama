// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-changesets.ts — exits 1 and lists every violation (ADR 0006, section 3).
import { checkChangesets, readChangesets } from './lib/changesets.ts'

const { files, versions, skipped, problems } = await readChangesets('.')
const violations = [
  ...problems.map((reason) => ({ path: '.changeset/config.json', reason })),
  ...checkChangesets(files, versions, skipped),
]
for (const { path, reason } of violations) console.error(`changesets: ${path}: ${reason}`)
console.log(`changesets: ${files.length} file(s) checked, ${violations.length} violation(s)`)
process.exitCode = violations.length === 0 ? 0 : 1
