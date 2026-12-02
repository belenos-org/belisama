// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-readmes.ts — build the packages first. DOC-1 and DOC-2 (M4): every
// package README has the sections of AGENTS.md, and the TypeScript examples of every README (the
// root's included) and of every guide in docs/guides/ type-check against the built packages, in
// dist/readme-examples/. Exits 1 on any problem.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkReadmeSections, readmeExamples, readmeSources } from './lib/readmes.ts'

const OUT = 'dist/readme-examples'
const GUIDES = join('docs', 'guides')
const packages = readdirSync('packages')
  .map((name) => join('packages', name, 'README.md'))
  .filter((path) => existsSync(path))
const guides = existsSync(GUIDES)
  ? readdirSync(GUIDES)
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => join(GUIDES, name))
  : []
// Package READMEs need the sections of AGENTS.md; the root README and the guides only their examples.
const readmes = ['README.md', ...packages, ...guides]

let problems = 0
const sources = readmes.flatMap((readme) => {
  const markdown = readFileSync(readme, 'utf8')
  if (packages.includes(readme)) {
    for (const problem of checkReadmeSections(markdown)) {
      console.error(`readmes: ${readme}: ${problem}`)
      problems++
    }
  }
  try {
    return readmeSources(readme, readmeExamples(markdown))
  } catch (error) {
    console.error(`readmes: ${readme}: ${(error as Error).message}`)
    problems++
    return []
  }
})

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
try {
  execFileSync(join('node_modules', '.bin', 'tsc'), ['-p', join(OUT, 'tsconfig.json')], {
    stdio: 'inherit',
  })
} catch {
  console.error(
    'readmes: an example does not type-check (see above; files in dist/readme-examples/)',
  )
  problems++
}
console.log(
  `readmes: ${readmes.length} file(s), ${sources.length} example(s) type-checked, ${problems} problem(s)`,
)
process.exitCode = problems === 0 ? 0 : 1
