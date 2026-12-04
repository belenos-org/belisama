// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-demo.ts — build the packages first. Builds the offline demo page into
// dist/demo/ (M1-T2; moved to demo/ at M2-T9, a host of core and blocks through their public
// entries): checks its Content-Security-Policy, bundles demo/main.ts, and copies the page, core's
// stylesheet, blocks' stylesheet (as blocks.css) and the demo's own, with an unlinked source map
// of the bundle (demo.js.map) for scripts/perf.ts. Needs the `bun` CLI; no network.
// Since 2026-12-04 (option A of the maintainer), ES modules with code splitting: the entry keeps
// its name (demo.js, a module script), and what the page imports on demand (`./markdown`, loaded
// when the Markdown panel opens) is a chunk named after its module and its content's hash, with
// its own unlinked map. Module scripts do not run from file://: serve dist/demo/ over HTTP.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { checkDemoPage, checkModuleScripts, stripDebugId } from './lib/demo.ts'

const DEMO = 'demo'
const OUT = 'dist/demo'
const page = readFileSync(join(DEMO, 'index.html'), 'utf8')
const violations = [...checkDemoPage(page), ...checkModuleScripts(page)]
for (const violation of violations) console.error(`demo: ${violation}`)
if (violations.length > 0) process.exit(1)

// From an empty directory: the chunks' names change with their content.
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
execFileSync(
  'bun',
  [
    'build',
    join(DEMO, 'main.ts'),
    '--minify',
    '--target=browser',
    '--format=esm',
    '--splitting',
    `--outdir=${OUT}`,
    '--entry-naming=demo.[ext]',
    '--chunk-naming=[name]-[hash].[ext]',
    // For the cost attribution (scripts/perf.ts --profile, --coverage): a map beside each script,
    // which the page does not link, so the scripts' bytes stay those of a build without them.
    '--sourcemap=external',
  ],
  { stdio: 'ignore' },
)
const scripts = readdirSync(OUT).filter((name) => name.endsWith('.js'))
for (const name of scripts) {
  writeFileSync(join(OUT, name), stripDebugId(readFileSync(join(OUT, name), 'utf8')))
}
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
console.log(
  `demo: built ${OUT}/ with ${scripts.length} script(s) (${scripts.join(', ')}) and ${styles.length} stylesheet(s)`,
)
console.log(
  `demo: serve it offline (module scripts do not run from file://) with: python3 -m http.server 8000 --bind 127.0.0.1 --directory ${OUT}`,
)
