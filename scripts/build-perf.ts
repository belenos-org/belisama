// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-perf.ts — build the packages first. Builds the minimal hosts of the
// load and interaction baseline (scripts/perf.ts) from perf/ into dist/perf/, offline: checks the
// Content-Security-Policy of each page as the demo's (scripts/lib/demo.ts), bundles each script
// minified for the browser as the demo is (scripts/build-demo.ts), with an unlinked source map
// beside it, and copies the pages and the
// stylesheets of core and blocks (as blocks.css). The demo itself is built by build-demo.ts.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { checkDemoPage, stripDebugId } from './lib/demo.ts'

const PAGES = 'perf'
const OUT = 'dist/perf'
const files = readdirSync(PAGES).sort()
const pages = files.filter((name) => name.endsWith('.html'))
const scripts = files.filter((name) => name.endsWith('.ts'))

const violations = pages.flatMap((name) =>
  checkDemoPage(readFileSync(join(PAGES, name), 'utf8')).map((problem) => `${name}: ${problem}`),
)
for (const violation of violations) console.error(`perf pages: ${violation}`)
if (violations.length > 0) process.exit(1)

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const name of scripts) {
  execFileSync(
    'bun',
    [
      'build',
      join(PAGES, name),
      '--minify',
      '--target=browser',
      '--format=iife',
      `--outdir=${OUT}`,
      // An unlinked map for the cost attribution (scripts/perf.ts --profile, --coverage).
      '--sourcemap=external',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  const bundle = join(OUT, `${basename(name, '.ts')}.js`)
  writeFileSync(bundle, stripDebugId(readFileSync(bundle, 'utf8')))
}
for (const name of pages) copyFileSync(join(PAGES, name), join(OUT, name))
copyFileSync('packages/core/dist/style.css', join(OUT, 'style.css'))
copyFileSync('packages/blocks/dist/style.css', join(OUT, 'blocks.css'))
console.log(`perf pages: built ${pages.length} page(s) and ${scripts.length} script(s) in ${OUT}/`)
