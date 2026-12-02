// SPDX-License-Identifier: CECILL-C
// DOC-1 (M4): every package README has the sections of AGENTS.md, and its TypeScript examples are
// type-checked against the built packages.
import { describe, expect, it } from 'vitest'
import { checkReadmeSections, readmeExamples, readmeSources } from '../lib/readmes.ts'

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
