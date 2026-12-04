// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-demo.ts — build the packages first. Builds the offline demo page into
// dist/demo/ (M1-T2; moved to demo/ at M2-T9, a host of core and blocks through their public
// entries): checks its Content-Security-Policy, bundles demo/main.ts, and copies the page, core's
// stylesheet, blocks' stylesheet (as blocks.css) and the demo's own, with an unlinked source map
// of the bundle (demo.js.map) for scripts/perf.ts. Needs the `bun` CLI; no network.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { checkDemoPage, stripDebugId } from './lib/demo.ts'

const DEMO = 'demo'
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
    `--outdir=${OUT}`,
    '--entry-naming=demo.[ext]',
    // For the cost attribution (scripts/perf.ts --profile, --coverage): a map beside the bundle,
    // which the page does not link, so the bundle's bytes stay those of a build without it.
    '--sourcemap=external',
  ],
  { stdio: 'ignore' },
)
writeFileSync(join(OUT, 'demo.js'), stripDebugId(readFileSync(join(OUT, 'demo.js'), 'utf8')))
copyFileSync(join(DEMO, 'index.html'), join(OUT, 'index.html'))
const styles = (
  [
    ['packages/core/dist/style.css', 'style.css'],
    ['packages/blocks/dist/style.css', 'blocks.css'],
  ] as const
).filter(([from]) => existsSync(from))
for (const [from, to] of styles) copyFileSync(from, join(OUT, to))
for (const file of readdirSync(DEMO).filter((name) => name.endsWith('.css'))) {
  copyFileSync(join(DEMO, file), join(OUT, file))
}
console.log(`demo: built ${OUT}/ with ${styles.length} stylesheet(s)`)
console.log(
  `demo: serve it offline with: python3 -m http.server 8000 --bind 127.0.0.1 --directory ${OUT}`,
)
