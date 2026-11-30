// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-size.ts — build first. Bundles each JavaScript entry of core's
// package.json, and the main entry of blocks with core and ProseMirror left out (Bun bundler,
// minified, browser target), measures them with gzip -9, and fails on any rule of
// scripts/lib/size.ts: size targets (NFR-2, NFR-B2), code lines (NFR-3), Markdown modules outside
// ./markdown (FR-M3) and network API names (FR-G5). Writes dist/size/; no network.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { countCodeLines } from './lib/metrics.ts'
import { checkSize, type SizeReport } from './lib/size.ts'

const PACKAGE = 'packages/core'
const OUT = 'dist/size'
mkdirSync(OUT, { recursive: true })

type ExportTarget = string | { default?: string }
const manifest = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as {
  exports: Record<string, ExportTarget>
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

const bundles = entries.map(({ name, file }) => measure(name, file))
const main = entries.find((entry) => entry.name === '.')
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

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sources(path)
    return entry.name.endsWith('.ts') ? [path] : []
  })
const codeLines = sources(join(PACKAGE, 'src')).reduce(
  (sum, path) => sum + countCodeLines(readFileSync(path, 'utf8')).total,
  0,
)

for (const { name, gzip, inputs } of bundles) {
  console.log(`size: ${name}: ${gzip} bytes minified and gzip -9, ${inputs.length} module(s)`)
}
console.log(`size: core sources: ${codeLines} code lines`)
const violations = checkSize({ bundles, codeLines })
for (const violation of violations) console.error(`size: ${violation}`)
console.log(`size: ${violations.length} violation(s)`)
process.exitCode = violations.length === 0 ? 0 : 1
