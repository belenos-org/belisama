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

const FENCE = /^(`{3,}|~{3,})\s*(.*)$/
const CHECKED = new Set(['ts', 'typescript'])
const PRELUDE_OPEN = /^<!--\s*example-prelude\s*$/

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
      if (!fence?.[1]) return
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
