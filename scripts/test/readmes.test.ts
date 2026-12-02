// SPDX-License-Identifier: CECILL-C
// DOC-1 (M4): every package README has the sections of AGENTS.md, and its TypeScript examples are
// type-checked against the built packages.
import { describe, expect, it } from 'vitest'
import { checkDocs, checkReadmeSections, readmeExamples, readmeSources } from '../lib/readmes.ts'

const FENCE = '```'

describe('checkReadmeSections', () => {
  const complete = [
    '# @belisama/x',
    '## Purpose',
    '## Install',
    '## Minimal example',
    '## API surface',
    '## Non-goals',
    '## Licence',
  ].join('\n\n')

  it('DOC-1: accepts a README with every required section, whatever else it holds', () => {
    expect(checkReadmeSections(complete)).toEqual([])
  })

  it('DOC-1: names each missing section, and does not take a level-3 heading or a fenced line for one', () => {
    const readme = `# x\n\n## Purpose\n\n### Install\n\n${FENCE}md\n## API surface\n${FENCE}\n`
    expect(checkReadmeSections(readme)).toEqual([
      'missing section "## Install"',
      'missing section "## Minimal example"',
      'missing section "## API surface"',
      'missing section "## Non-goals"',
    ])
  })
})

describe('readmeExamples', () => {
  it('DOC-1: returns each ts block with its line, and skips other languages and indicative blocks', () => {
    const readme = [
      '# x', // 1
      `${FENCE}sh`, // 2
      'npm install x', // 3
      FENCE, // 4
      `${FENCE}ts`, // 5
      "import { a } from 'x'", // 6
      'a()', // 7
      FENCE, // 8
      `${FENCE}ts indicative`, // 9
      'editor.suggestions.add()', // 10
      FENCE, // 11
      `${FENCE}typescript`, // 12
      'const b = 1', // 13
      FENCE, // 14
    ].join('\n')
    expect(readmeExamples(readme)).toEqual([
      { line: 5, prelude: '', code: "import { a } from 'x'\na()\n" },
      { line: 12, prelude: '', code: 'const b = 1\n' },
    ])
  })

  it('DOC-1: an example-prelude comment, which the page does not show, applies to the examples after it until the next one', () => {
    const readme = [
      `${FENCE}ts`, // 1
      'first', // 2
      FENCE, // 3
      '<!-- example-prelude', // 4
      'declare const mount: HTMLElement', // 5
      '-->', // 6
      `${FENCE}ts`, // 7
      'mount', // 8
      FENCE, // 9
      `${FENCE}ts`, // 10
      'mount.id', // 11
      FENCE, // 12
      '<!-- example-prelude', // 13
      'declare const editor: object', // 14
      '-->', // 15
      `${FENCE}ts`, // 16
      'editor', // 17
      FENCE, // 18
    ].join('\n')
    expect(readmeExamples(readme)).toEqual([
      { line: 1, prelude: '', code: 'first\n' },
      { line: 7, prelude: 'declare const mount: HTMLElement\n', code: 'mount\n' },
      { line: 10, prelude: 'declare const mount: HTMLElement\n', code: 'mount.id\n' },
      { line: 16, prelude: 'declare const editor: object\n', code: 'editor\n' },
    ])
  })

  it('DOC-1: an unclosed example-prelude comment is an error', () => {
    expect(() => readmeExamples('<!-- example-prelude\ndeclare const a: 1\n')).toThrow(
      /line 1: unclosed example-prelude/,
    )
  })

  it('DOC-1: an unclosed fence is an error, not a silently skipped example', () => {
    expect(() => readmeExamples(`${FENCE}ts\nconst a = 1\n`)).toThrow(/line 1: unclosed/)
  })
})

describe('readmeSources', () => {
  it('DOC-1: writes one module per example, prelude first, each a module of its own', () => {
    const files = readmeSources('packages/core/README.md', [
      { line: 21, prelude: 'declare const mount: HTMLElement\n', code: 'mount\n' },
    ])
    expect(files).toEqual([
      {
        path: 'packages-core-README-21.ts',
        content:
          '// From packages/core/README.md, line 21.\ndeclare const mount: HTMLElement\nmount\nexport {}\n',
      },
    ])
  })
})

describe('readmeExamples, unusual markup', () => {
  it('DOC-1: reads fences indented by up to three spaces', () => {
    expect(readmeExamples(`   ${FENCE}ts\nbad(\n   ${FENCE}\n`)).toEqual([
      { line: 1, prelude: '', code: 'bad(\n' },
    ])
  })

  it('DOC-1: a ts fence indented further (a list item, a code block) is an error, not skipped', () => {
    expect(() => readmeExamples(`- item\n\n    ${FENCE}ts\n    bad(\n    ${FENCE}\n`)).toThrow(
      /line 3: indented ts fence/,
    )
  })

  it('DOC-1: a one-line example-prelude comment, or one closed on a line of code, is an error', () => {
    expect(() => readmeExamples('<!-- example-prelude declare const a: 1 -->\n')).toThrow(
      /line 1: example-prelude/,
    )
    expect(() =>
      readmeExamples(`<!-- example-prelude\ndeclare const a: 1 -->\n${FENCE}ts\na\n${FENCE}\n`),
    ).toThrow(/line 2: example-prelude/)
  })
})

describe('checkDocs', () => {
  const minimal = (body: string) =>
    ['## Purpose', '## Install', '## Minimal example', body, '## API surface', '## Non-goals'].join(
      '\n\n',
    )

  it('DOC-1: a package without a README is a problem', () => {
    expect(
      checkDocs({ packages: [{ dir: 'packages/x', readme: null }], others: [] }).problems,
    ).toEqual(['packages/x: missing README.md'])
  })

  it('DOC-1: a package README needs a checked example under "Minimal example"', () => {
    const indicative = minimal(`${FENCE}ts indicative\na()\n${FENCE}`)
    const elsewhere = `${minimal('Nothing.')}\n\n${FENCE}ts\na()\n${FENCE}\n`
    const { problems } = checkDocs({
      packages: [
        { dir: 'packages/a', readme: indicative },
        { dir: 'packages/b', readme: elsewhere },
      ],
      others: [],
    })
    expect(problems).toEqual([
      'packages/a/README.md: no checked ts example under "## Minimal example"',
      'packages/b/README.md: no checked ts example under "## Minimal example"',
    ])
  })

  it('DOC-1, DOC-2: other files need no sections; every checked example becomes a source; parse errors are problems', () => {
    const { sources, problems } = checkDocs({
      packages: [{ dir: 'packages/a', readme: minimal(`${FENCE}ts\na()\n${FENCE}`) }],
      others: [
        { path: 'docs/guides/g.md', markdown: `# G\n\n${FENCE}ts\ng()\n${FENCE}\n` },
        { path: 'README.md', markdown: `${FENCE}ts\nopen()\n` },
      ],
    })
    expect(sources.map(({ path }) => path)).toEqual([
      'packages-a-README-7.ts',
      'docs-guides-g-3.ts',
    ])
    expect(problems).toEqual(['README.md: line 1: unclosed fenced block'])
  })
})
