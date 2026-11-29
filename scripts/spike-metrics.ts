// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/spike-metrics.ts — measures both M0 spike variants (plan, "M0 — spike"):
// code lines per file and per feature, runtime dependencies and their licences, and minified and
// gzip-compressed bundle sizes. Builds the demo pages into dist/spikes/<variant>/ as a side
// effect, and writes dist/spikes/metrics.json. Needs the `bun` CLI (bundler); no network.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { countCodeLines, dependencyClosure, parseBunLock } from './lib/metrics.ts'

const VARIANTS = ['prosemirror-direct', 'tiptap-core']
const lock = parseBunLock(readFileSync('bun.lock', 'utf8'))

const store = readdirSync('node_modules/.bun')

/** Declared licence of an installed `name@version`, from Bun's isolated store. */
const licenceOf = (id: string): string => {
  const at = id.lastIndexOf('@')
  const name = id.slice(0, at)
  const base = `${name.replace('/', '+')}@${id.slice(at + 1)}`
  const entry = store.find((e) => e === base || e.startsWith(`${base}+`)) ?? base
  const manifest = join('node_modules/.bun', entry, 'node_modules', name, 'package.json')
  return String(JSON.parse(readFileSync(manifest, 'utf8')).license)
}

function bundle(entry: string, outfile: string, format: 'esm' | 'iife') {
  execFileSync(
    'bun',
    ['build', entry, '--minify', '--target=browser', `--format=${format}`, `--outfile=${outfile}`],
    { stdio: 'ignore' },
  )
  const code = readFileSync(outfile)
  return { minified: code.length, gzip: gzipSync(code, { level: 9 }).length }
}

const results = VARIANTS.map((variant) => {
  const root = join('spikes', variant)
  const files = readdirSync(join(root, 'src'))
    .filter((f) => f.endsWith('.ts'))
    .sort()
  const lines = Object.fromEntries(
    files.map((f) => [f, countCodeLines(readFileSync(join(root, 'src', f), 'utf8'))]),
  )
  const byFeature: Record<string, number> = {}
  for (const count of Object.values(lines)) {
    for (const [feature, n] of Object.entries(count.byFeature))
      byFeature[feature] = (byFeature[feature] ?? 0) + n
  }
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const closure = dependencyClosure(lock, root)
  const licences: Record<string, number> = {}
  for (const id of closure) licences[licenceOf(id)] = (licences[licenceOf(id)] ?? 0) + 1
  const out = join('dist/spikes', variant)
  mkdirSync(out, { recursive: true })
  copyFileSync(join(root, 'demo/index.html'), join(out, 'index.html'))
  return {
    variant,
    lines: {
      total: Object.values(lines).reduce((sum, c) => sum + c.total, 0),
      byFeature,
      byFile: Object.fromEntries(Object.entries(lines).map(([f, c]) => [f, c.total])),
    },
    demoLines: countCodeLines(readFileSync(join(root, 'demo/main.ts'), 'utf8')).total,
    dependencies: {
      direct: Object.keys(manifest.dependencies ?? {}).length,
      closure: closure.length,
      packages: closure,
      licences,
    },
    bundles: {
      library: bundle(join(root, 'src/index.ts'), join(out, 'library.js'), 'esm'),
      demo: bundle(join(root, 'demo/main.ts'), join(out, 'demo.js'), 'iife'),
    },
  }
})

writeFileSync('dist/spikes/metrics.json', `${JSON.stringify(results, null, 2)}\n`)
const [a, b] = results
if (a && b) {
  const ratio = (x: number, y: number) => `${(((y - x) / x) * 100).toFixed(1)} %`
  const row = (label: string, x: number, y: number) =>
    console.log(`| ${label} | ${x} | ${y} | ${ratio(x, y)} |`)
  console.log(`| Measure | ${a.variant} | ${b.variant} | Change |\n|---|---|---|---|`)
  row('Code lines (src, no tests)', a.lines.total, b.lines.total)
  for (const feature of [
    ...new Set([...Object.keys(a.lines.byFeature), ...Object.keys(b.lines.byFeature)]),
  ].sort()) {
    row(`  of which ${feature}`, a.lines.byFeature[feature] ?? 0, b.lines.byFeature[feature] ?? 0)
  }
  row('Direct runtime dependencies', a.dependencies.direct, b.dependencies.direct)
  row('Runtime packages (closure)', a.dependencies.closure, b.dependencies.closure)
  row('Library bundle, minified (bytes)', a.bundles.library.minified, b.bundles.library.minified)
  row('Library bundle, gzip -9 (bytes)', a.bundles.library.gzip, b.bundles.library.gzip)
  row('Demo bundle, minified (bytes)', a.bundles.demo.minified, b.bundles.demo.minified)
  row('Demo bundle, gzip -9 (bytes)', a.bundles.demo.gzip, b.bundles.demo.gzip)
  for (const r of results) {
    console.log(
      `\n${r.variant}: files ${JSON.stringify(r.lines.byFile)}; licences ${JSON.stringify(r.dependencies.licences)}`,
    )
    console.log(`packages: ${r.dependencies.packages.join(', ')}`)
  }
}
