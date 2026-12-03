// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-deps.ts — exits 1 and lists every violation (ADR 0001, section 8).
import { readFileSync } from 'node:fs'
import {
  checkGraph,
  type Graph,
  lockedVersions,
  lugosCycles,
  scanWorkspace,
  validateGraph,
} from './lib/deps.ts'

const graph = JSON.parse(readFileSync('dependency-graph.json', 'utf8')) as Graph
const lock = readFileSync('bun.lock', 'utf8')
const locked = lockedVersions(lock)
const packages = await scanWorkspace('.')
const violations = [
  ...validateGraph(graph),
  ...checkGraph(graph, packages, locked),
  ...lugosCycles(lock),
]

for (const { package: name, reason } of violations) console.error(`deps: ${name}: ${reason}`)
console.log(`deps: ${packages.length} package(s) checked, ${violations.length} violation(s)`)
process.exitCode = violations.length === 0 ? 0 : 1
