// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-demo.ts — build core first. Builds core's offline demo page into
// dist/demo/ (M1-T2): checks its Content-Security-Policy, bundles demo/main.ts, and copies the
// page, core's stylesheets and the demo's own. Needs the `bun` CLI (bundler); no network.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkDemoPage } from './lib/demo.ts'

const DEMO = 'packages/core/demo'
const OUT = 'dist/demo'
const page = readFileSync(join(DEMO, 'index.html'), 'utf8')
const violations = checkDemoPage(page)
for (const violation of violations) console.error(`demo: ${violation}`)
if (violations.length > 0) process.exit(1)

mkdirSync(OUT, { recursive: true })
execFileSync(
  'bun',
  [
    'build',
    join(DEMO, 'main.ts'),
    '--minify',
    '--target=browser',
    '--format=iife',
    `--outfile=${join(OUT, 'demo.js')}`,
  ],
  { stdio: 'ignore' },
)
copyFileSync(join(DEMO, 'index.html'), join(OUT, 'index.html'))
const styles = existsSync('packages/core/dist')
  ? readdirSync('packages/core/dist').filter((file) => file.endsWith('.css'))
  : []
for (const file of styles) copyFileSync(join('packages/core/dist', file), join(OUT, file))
for (const file of readdirSync(DEMO).filter((name) => name.endsWith('.css'))) {
  copyFileSync(join(DEMO, file), join(OUT, file))
}
console.log(`demo: built ${OUT}/ with ${styles.length} stylesheet(s)`)
console.log(
  `demo: serve it offline with: python3 -m http.server 8000 --bind 127.0.0.1 --directory ${OUT}`,
)
