// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-network.ts [root] — exits 1 and lists every use of a network API in
// the sources of core, blocks and vue (ADR 0001, section 6).
import { scanNetwork } from './lib/network.ts'

const violations = await scanNetwork(process.argv[2] ?? '.')

for (const { path, line, reason } of violations)
  console.error(`network: ${path}:${line}: ${reason}`)
console.log(`network: ${violations.length} violation(s)`)
process.exitCode = violations.length === 0 ? 0 : 1
