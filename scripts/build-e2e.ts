// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-e2e.ts — build the packages first. Builds the end-to-end pages
// (ADR 0007, section 4) from e2e/pages/ into dist/e2e/, offline: checks the
// Content-Security-Policy of each page as the demo's (scripts/lib/demo.ts), bundles each script
// for the browser, and copies the pages and the stylesheets of core and blocks (as blocks.css).
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { checkDemoPage } from './lib/demo.ts'

const PAGES = 'e2e/pages'
const OUT = 'dist/e2e'
const files = readdirSync(PAGES).sort()
const pages = files.filter((name) => name.endsWith('.html'))
const scripts = files.filter((name) => name.endsWith('.ts'))

const violations = pages.flatMap((name) =>
  checkDemoPage(readFileSync(join(PAGES, name), 'utf8')).map((problem) => `${name}: ${problem}`),
)
for (const violation of violations) console.error(`e2e pages: ${violation}`)
if (violations.length > 0) process.exit(1)

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const name of scripts) {
  execFileSync(
    'bun',
    [
      'build',
      join(PAGES, name),
      '--target=browser',
      '--format=iife',
      `--outfile=${join(OUT, `${basename(name, '.ts')}.js`)}`,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
}
for (const name of pages) copyFileSync(join(PAGES, name), join(OUT, name))
copyFileSync('packages/core/dist/style.css', join(OUT, 'style.css'))
copyFileSync('packages/blocks/dist/style.css', join(OUT, 'blocks.css'))
console.log(`e2e pages: built ${pages.length} page(s) and ${scripts.length} script(s) in ${OUT}/`)
