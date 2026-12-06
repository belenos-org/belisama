// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-size.ts — build first. Bundles each JavaScript entry of core's
// package.json, the main entry of blocks with core and ProseMirror left out, and those of ai and
// vue with their peers left out (core, and vue for vue) (Bun bundler, minified, browser target),
// measures them with gzip -9, and fails on any rule of scripts/lib/size.ts: size targets (NFR-2,
// NFR-B2, NFR-S1, NFR-S2, NFR-VU1), code lines (NFR-3, NFR-S3), modules outside their entry
// (FR-M3, FR-SU24), network API names (FR-G5) and audio capture or speech recognition names
// (FR-D7). An entry with its own budget is bundled with the modules of `.` external and its own
// lines are counted apart. Writes dist/size/; no network.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { countCodeLines } from './lib/metrics.ts'
import { checkSize, OWN_ENTRIES, type SizeReport } from './lib/size.ts'

const PACKAGE = 'packages/core'
const OUT = 'dist/size'
mkdirSync(OUT, { recursive: true })

type ExportTarget = string | { default?: string }
const manifest = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as {
  exports: Record<string, ExportTarget>
  dependencies?: Record<string, string>
}

/** The built JavaScript file of each export of core, by export name. */
const entries = Object.entries(manifest.exports).flatMap(([name, target]) => {
  const file = typeof target === 'string' ? target : target.default
  return file?.endsWith('.js') ? [{ name, file: join(PACKAGE, file) }] : []
})

function measure(
  name: string,
  entry: string,
  external: readonly string[] = [],
): SizeReport['bundles'][number] {
  const base = join(OUT, name.replace(/[^\w]+/g, '_') || 'main')
  execFileSync(
    'bun',
    [
      'build',
      entry,
      '--minify',
      '--target=browser',
      '--format=esm',
      `--outfile=${base}.js`,
      `--metafile=${base}.json`,
      ...external.map((module) => `--external=${module}`),
    ],
    { stdio: 'ignore' },
  )
  const code = readFileSync(`${base}.js`)
  const meta = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as { inputs: object }
  return {
    name,
    gzip: gzipSync(code, { level: 9 }).length,
    inputs: Object.keys(meta.inputs),
    code: code.toString('utf8'),
  }
}

const own = (name: string) => OWN_ENTRIES.includes(name)
const bundles = entries
  .filter((entry) => !own(entry.name))
  .map(({ name, file }) => measure(name, file))
const main = entries.find((entry) => entry.name === '.')
const mainInputs = bundles.find((bundle) => bundle.name === '.')?.inputs ?? []
const dist = join(PACKAGE, 'dist')
/** core's modules that `.` ships, as Bun's patterns for the relative imports of dist/. */
const shipped = mainInputs
  .filter((input) => relative(dist, input).match(/^[\w-]+\.js$/))
  .map((input) => `*/${relative(dist, input)}`)
/** The ProseMirror modules that `.` loads: core's dependencies that appear in its bundle. */
const loaded = Object.keys(manifest.dependencies ?? {}).filter((module) =>
  mainInputs.some((input) => input.split('/').includes(module)),
)
// Entries with their own budget: the modules of `.` and its ProseMirror modules left out
// (ADR 0005, section 8).
for (const { name, file } of entries.filter((entry) => own(entry.name))) {
  bundles.push(measure(name, file, [...shipped, ...loaded]))
}
const markdown = entries.find((entry) => entry.name === './markdown')
if (main && markdown) {
  // Both entries in one bundle, as a host that uses Markdown loads them (ADR 0002, section 5).
  const both = join(OUT, 'with-markdown.mjs')
  const from = (file: string) => `./${relative(OUT, file)}`
  writeFileSync(
    both,
    `import * as main from '${from(main.file)}'\nimport * as markdown from '${from(markdown.file)}'\nexport { main, markdown }\n`,
  )
  bundles.push(measure('. + ./markdown', both))
}

// blocks' own code only: core and the ProseMirror modules it shares with core are left out.
const BLOCKS = 'packages/blocks'
const blocksManifest = JSON.parse(readFileSync(join(BLOCKS, 'package.json'), 'utf8')) as {
  dependencies?: Record<string, string>
}
bundles.push(
  measure(
    '@belisama/blocks .',
    join(BLOCKS, 'dist/index.js'),
    Object.keys(blocksManifest.dependencies ?? {}),
  ),
)

// ai's own code only (NFR-S2): core, its peer dependency, is left out, with its entries.
const AI = 'packages/ai'
const aiManifest = JSON.parse(readFileSync(join(AI, 'package.json'), 'utf8')) as {
  peerDependencies?: Record<string, string>
}
// Its peers, core and @lugos/core, are left out: `.` must not load lugos, `./lugos` alone may.
const aiPeers = Object.keys(aiManifest.peerDependencies ?? {}).flatMap((name) => [
  name,
  `${name}/*`,
])
bundles.push(
  measure('@belisama/ai .', join(AI, 'dist/index.js'), aiPeers),
  measure('@belisama/ai ./lugos', join(AI, 'dist/lugos.js'), aiPeers),
)

// vue's own code only (NFR-VU1; ADR 0008, sections 1 and 7): its peers, vue and core, are left
// out, with core's entries.
const VUE = 'packages/vue'
const vueManifest = JSON.parse(readFileSync(join(VUE, 'package.json'), 'utf8')) as {
  peerDependencies?: Record<string, string>
}
const vuePeers = Object.keys(vueManifest.peerDependencies ?? {}).flatMap((name) => [
  name,
  `${name}/*`,
])
bundles.push(
  measure('@belisama/vue .', join(VUE, 'dist/index.js'), vuePeers),
  measure('@belisama/vue ./suggestions', join(VUE, 'dist/suggestions.js'), vuePeers),
  measure('@belisama/vue ./dictation', join(VUE, 'dist/dictation.js'), vuePeers),
  measure('@belisama/vue ./block-actions', join(VUE, 'dist/block-actions.js'), vuePeers),
)

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sources(path)
    return entry.name.endsWith('.ts') ? [path] : []
  })
const lines = (path: string) => countCodeLines(readFileSync(path, 'utf8')).total
/** The sources of each entry with its own budget: its bundle's own modules of core. */
const entrySources = Object.fromEntries(
  bundles
    .filter((bundle) => own(bundle.name))
    .map((bundle) => [
      bundle.name,
      bundle.inputs
        .filter((input) => relative(dist, input).match(/^[\w-]+\.js$/))
        .map((input) => join(PACKAGE, 'src', relative(dist, input).replace(/\.js$/, '.ts'))),
    ]),
)
const apart = new Set(Object.values(entrySources).flat())
const codeLines = sources(join(PACKAGE, 'src'))
  .filter((path) => !apart.has(path))
  .reduce((sum, path) => sum + lines(path), 0)
const entryLines = Object.fromEntries(
  Object.entries(entrySources).map(([name, paths]) => [
    name,
    paths.reduce((sum, path) => sum + lines(path), 0),
  ]),
)

for (const { name, gzip, inputs } of bundles) {
  console.log(`size: ${name}: ${gzip} bytes minified and gzip -9, ${inputs.length} module(s)`)
}
console.log(`size: core sources: ${codeLines} code lines`)
for (const [name, count] of Object.entries(entryLines)) {
  console.log(`size: ${name} sources: ${count} code lines`)
}
const violations = checkSize({ bundles, codeLines, entryLines })
for (const violation of violations) console.error(`size: ${violation}`)
console.log(`size: ${violations.length} violation(s)`)
process.exitCode = violations.length === 0 ? 0 : 1
