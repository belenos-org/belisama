// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-readmes.ts — build the packages first. DOC-1 and DOC-2 (M4): every
// package README has the sections of AGENTS.md, and the TypeScript examples of every README (the
// root's included) and of every guide in docs/guides/ type-check against the built packages, in
// dist/readme-examples/. Exits 1 on any problem.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkDocs } from './lib/readmes.ts'

const OUT = 'dist/readme-examples'
const GUIDES = join('docs', 'guides')
const TSC = join('node_modules', '.bin', 'tsc')
const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null)
// Every workspace package (a folder with a package.json) needs a README with the sections of
// AGENTS.md; the root README and the guides only need their examples to type-check.
const packages = readdirSync('packages')
  .map((name) => join('packages', name))
  .filter((dir) => existsSync(join(dir, 'package.json')))
  .map((dir) => ({ dir, readme: read(join(dir, 'README.md')) }))
const guides = existsSync(GUIDES)
  ? readdirSync(GUIDES)
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => join(GUIDES, name))
  : []
const others = ['README.md', ...guides].map((path) => ({
  path,
  markdown: readFileSync(path, 'utf8'),
}))
const { sources, problems: found } = checkDocs({ packages, others })
for (const problem of found) console.error(`readmes: ${problem}`)
let problems = found.length
const files = packages.length + others.length

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const { path, content } of sources) writeFileSync(join(OUT, path), content)
// What a bundler gives a stylesheet import: nothing to type.
writeFileSync(join(OUT, 'styles.d.ts'), "declare module '*.css' {}\n")
writeFileSync(
  join(OUT, 'tsconfig.json'),
  `${JSON.stringify(
    {
      extends: '../../tsconfig.base.json',
      compilerOptions: { lib: ['ES2023', 'DOM', 'DOM.Iterable'], types: [] },
      include: ['*.ts'],
    },
    null,
    2,
  )}\n`,
)
if (!existsSync(TSC)) {
  console.error(`readmes: ${TSC} not found: install the dependencies first`)
  problems++
} else
  try {
    execFileSync(TSC, ['-p', join(OUT, 'tsconfig.json')], { stdio: 'inherit' })
  } catch {
    console.error(
      'readmes: an example does not type-check (see above; files in dist/readme-examples/)',
    )
    problems++
  }
console.log(
  `readmes: ${files} file(s), ${sources.length} example(s) type-checked, ${problems} problem(s)`,
)
process.exitCode = problems === 0 ? 0 : 1
