// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/build-demo.ts — build the packages first. Builds the offline demo page into
// dist/demo/ (M1-T2; moved to demo/ at M2-T9, a host of core and blocks through their public
// entries): checks its Content-Security-Policy, bundles demo/main.ts, and copies the page, core's
// stylesheet, blocks' stylesheet (as blocks.css) and the demo's own, with an unlinked source map
// of the bundle (demo.js.map) for scripts/perf.ts. Needs the `bun` CLI; no network.
// Since 2026-12-04 (option A of the maintainer), ES modules with code splitting: the entry keeps
// its name (demo.js, a module script), and what the page imports on demand (`./markdown`, loaded
// when the Markdown panel opens) is a chunk named after its module and its content's hash, with
// its own unlinked map. The page links the chunks that the entry imports statically with
// `modulepreload`, so that they download with it, not one round trip after it (from Bun's
// metafile). Module scripts do not run from file://: serve dist/demo/ over HTTP.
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
import {
  checkDemoPage,
  checkModuleScripts,
  type Metafile,
  preloadChunks,
  staticChunks,
  stripDebugId,
} from './lib/demo.ts'

const DEMO = 'demo'
const OUT = 'dist/demo'
const check = (html: string) => {
  const violations = [...checkDemoPage(html), ...checkModuleScripts(html)]
  for (const violation of violations) console.error(`demo: ${violation}`)
  if (violations.length > 0) process.exit(1)
}
const page = readFileSync(join(DEMO, 'index.html'), 'utf8')
check(page)
const METAFILE = join(OUT, 'metafile.json')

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
    `--metafile=${METAFILE}`,
  ],
  { stdio: 'ignore' },
)
const scripts = readdirSync(OUT).filter((name) => name.endsWith('.js'))
for (const name of scripts) {
  writeFileSync(join(OUT, name), stripDebugId(readFileSync(join(OUT, name), 'utf8')))
}
const preloads = staticChunks(JSON.parse(readFileSync(METAFILE, 'utf8')) as Metafile, 'demo.js')
rmSync(METAFILE)
const built = preloadChunks(page, preloads)
check(built)
writeFileSync(join(OUT, 'index.html'), built)

// The Vue demo (M3-T7, FR-VU9; ADR 0008, section 8): demo/vue/ into dist/demo/vue/, one module,
// with Vue's compile-time flags set for a production build without the Options API, devtools or
// hydration-mismatch details.
const VUE_OUT = join(OUT, 'vue')
const vuePage = readFileSync(join(DEMO, 'vue', 'index.html'), 'utf8')
check(vuePage)
execFileSync(
  'bun',
  [
    'build',
    join(DEMO, 'vue', 'main.ts'),
    '--minify',
    '--target=browser',
    '--format=esm',
    `--outdir=${VUE_OUT}`,
    '--entry-naming=demo.[ext]',
    '--define',
    'process.env.NODE_ENV="production"',
    '--define',
    '__VUE_OPTIONS_API__=false',
    '--define',
    '__VUE_PROD_DEVTOOLS__=false',
    '--define',
    '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__=false',
  ],
  { stdio: 'ignore' },
)
const vueScript = join(VUE_OUT, 'demo.js')
writeFileSync(vueScript, stripDebugId(readFileSync(vueScript, 'utf8')))
writeFileSync(join(VUE_OUT, 'index.html'), vuePage)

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
console.log(`demo: built the Vue demo in ${VUE_OUT}/ (demo.js)`)
console.log(
  `demo: built ${OUT}/ with ${scripts.length} script(s) (${scripts.join(', ')}) and ${styles.length} stylesheet(s)`,
)
console.log(
  `demo: serve it offline (module scripts do not run from file://) with: python3 -m http.server 8000 --bind 127.0.0.1 --directory ${OUT}`,
)
