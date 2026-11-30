// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build.ts [--check]   or   node scripts/build.ts [--check]
// Empties every package dist, builds every package with `tsc -b tsconfig.build.json`, stamps the
// SPDX header on the emitted files that lack it (tsc drops it from declarations; copied from
// lugos, ADR 0003 section 10), then fails naming any emitted file still without it.
// `--check` skips the build and only checks. Only node:* APIs, so it runs under Bun and Node.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { checkDist, cleanDist, copyStylesheets, stampDist } from './lib/dist.ts'

const root = process.cwd()

if (!process.argv.includes('--check')) {
  await cleanDist(root) // a file of a deleted source must not survive in dist or in the API report
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  const build = spawnSync(process.execPath, [tsc, '-b', 'tsconfig.build.json'], {
    cwd: root,
    stdio: 'inherit',
  })
  if (build.status !== 0) {
    console.error(`build: tsc -b failed (${build.error?.message ?? `exit ${build.status}`})`)
    process.exit(1)
  }
  const stamped = await stampDist(root)
  console.log(`build: stamped the SPDX header on ${stamped.length} emitted file(s)`)
  const stylesheets = await copyStylesheets(root)
  console.log(`build: copied ${stylesheets.length} stylesheet(s)`)
}

const violations = await checkDist(root)
for (const { path, reason } of violations) console.error(`build: ${path}: ${reason}`)
console.log(`build: ${violations.length} emitted file(s) without the SPDX header`)
process.exitCode = violations.length === 0 ? 0 : 1
