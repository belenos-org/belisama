// SPDX-License-Identifier: CECILL-C
// DOC-1 (M4): the sections that AGENTS.md requires in every package README, and the README's
// TypeScript examples as modules to type-check against the built packages. A block whose info
// string is `ts indicative` shows an intended shape and is not checked. Free names an example uses
// (`mount`, `savedJSON`) are declared in a comment the page does not show, `<!-- example-prelude`
// … `-->`, which applies to the examples after it. No API beyond the language.

export const REQUIRED_SECTIONS = [
  'Purpose',
  'Install',
  'Minimal example',
  'API surface',
  'Non-goals',
] as const

export type ReadmeExample = { line: number; prelude: string; code: string }
export type ExampleSource = { path: string; content: string }

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*(.*)$/
const INDENTED_TS =
  /^\s{4,}(?:[-*+]\s+|\d+[.)]\s+)?(?:`{3,}|~{3,})\s*(?:ts|typescript)\b|^\s*(?:[-*+]|\d+[.)])\s+(?:`{3,}|~{3,})\s*(?:ts|typescript)\b/
const CHECKED = new Set(['ts', 'typescript'])
const PRELUDE_OPEN = /^<!--\s*example-prelude\s*$/
const PRELUDE_ANY = /<!--\s*example-prelude/

/** Level-2 headings outside fenced blocks. */
function sections(markdown: string): string[] {
  const found: string[] = []
  let fence: string | undefined
  for (const line of markdown.split(/\r?\n/)) {
    const open = FENCE.exec(line)
    if (fence !== undefined) {
      if (open?.[1]?.startsWith(fence) && open[2] === '') fence = undefined
      continue
    }
    if (open?.[1]) fence = open[1]
    else if (line.startsWith('## ')) found.push(line.slice(3).trim())
  }
  return found
}

export function checkReadmeSections(markdown: string): string[] {
  const found = new Set(sections(markdown))
  return REQUIRED_SECTIONS.filter((name) => !found.has(name)).map(
    (name) => `missing section "## ${name}"`,
  )
}

/**
 * The checked examples, in order. An `<!-- example-prelude` comment (alone on its line, closed by
 * `-->` alone on a later line) sets the prelude of the examples after it, until the next one.
 */
export function readmeExamples(markdown: string): ReadmeExample[] {
  const examples: ReadmeExample[] = []
  let prelude = ''
  let block: { fence: string; line: number; checked: boolean; body: string[] } | undefined
  let comment: { line: number; body: string[] } | undefined
  markdown.split(/\r?\n/).forEach((text, index) => {
    if (comment !== undefined) {
      if (text.includes('-->') && text.trim() !== '-->') {
        throw new Error(`line ${index + 1}: example-prelude comment closed on a line of code`)
      }
      if (text.trim() === '-->') {
        prelude = comment.body.length === 0 ? '' : `${comment.body.join('\n')}\n`
        comment = undefined
      } else comment.body.push(text)
      return
    }
    const fence = FENCE.exec(text)
    if (block === undefined) {
      if (PRELUDE_OPEN.test(text)) {
        comment = { line: index + 1, body: [] }
        return
      }
      if (PRELUDE_ANY.test(text)) {
        throw new Error(`line ${index + 1}: example-prelude must stand alone on its line`)
      }
      if (!fence?.[1]) {
        if (INDENTED_TS.test(text)) {
          throw new Error(`line ${index + 1}: indented ts fence, which the check cannot read`)
        }
        return
      }
      const words = (fence[2] ?? '').split(/\s+/).filter(Boolean)
      const checked = CHECKED.has(words[0] ?? '') && !words.includes('indicative')
      block = { fence: fence[1], line: index + 1, checked, body: [] }
      return
    }
    if (fence?.[1]?.startsWith(block.fence) && fence[2] === '') {
      if (block.checked)
        examples.push({ line: block.line, prelude, code: `${block.body.join('\n')}\n` })
      block = undefined
      return
    }
    block.body.push(text)
  })
  if (comment !== undefined)
    throw new Error(`line ${comment.line}: unclosed example-prelude comment`)
  if (block !== undefined) throw new Error(`line ${block.line}: unclosed fenced block`)
  return examples
}

/** One module per example, named after the README and the example's line. */
export function readmeSources(readme: string, examples: readonly ReadmeExample[]): ExampleSource[] {
  const stem = readme.replace(/\.md$/, '').replace(/[^A-Za-z0-9]+/g, '-')
  return examples.map(({ line, prelude, code }) => ({
    path: `${stem}-${line}.ts`,
    content: `// From ${readme}, line ${line}.\n${prelude}${code}export {}\n`,
  }))
}

export type DocsInput = {
  /** Each workspace package folder, with its README's text or `null` when it has none. */
  readonly packages: readonly { dir: string; readme: string | null }[]
  /** Other Markdown files whose examples are checked: the root README, the guides. */
  readonly others: readonly { path: string; markdown: string }[]
}

/** Line numbers (1-based) of the level-2 heading `name` and of the next level-2 heading. */
function sectionLines(markdown: string, name: string): [number, number] | undefined {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === `## ${name}`)
  if (start < 0) return undefined
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return [start + 1, next < 0 ? lines.length + 1 : next + 1]
}

/** DOC-1 and DOC-2: the problems of every file, and the sources of every checked example. */
export function checkDocs({ packages, others }: DocsInput): {
  sources: ExampleSource[]
  problems: string[]
} {
  const sources: ExampleSource[] = []
  const problems: string[] = []
  const examplesOf = (path: string, markdown: string): ReadmeExample[] => {
    try {
      const examples = readmeExamples(markdown)
      sources.push(...readmeSources(path, examples))
      return examples
    } catch (error) {
      problems.push(`${path}: ${(error as Error).message}`)
      return []
    }
  }
  for (const { dir, readme } of packages) {
    const path = `${dir}/README.md`
    if (readme === null) {
      problems.push(`${dir}: missing README.md`)
      continue
    }
    problems.push(...checkReadmeSections(readme).map((problem) => `${path}: ${problem}`))
    const examples = examplesOf(path, readme)
    const range = sectionLines(readme, 'Minimal example')
    if (range && !examples.some(({ line }) => line > range[0] && line < range[1])) {
      problems.push(`${path}: no checked ts example under "## Minimal example"`)
    }
  }
  for (const { path, markdown } of others) examplesOf(path, markdown)
  return { sources, problems }
}
