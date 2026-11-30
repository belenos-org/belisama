// SPDX-License-Identifier: CECILL-C
// Code lines, first measured for the M0 spike and kept for the size check (scripts/check-size.ts),
// per feature marker. A pure function, tested on fixtures.
import { tokenize } from './lexer.ts'

/** Lines before the first `// feature: <name>` marker of a file. */
export const UNMARKED = 'assembly'
const MARKER = /^\s*\/\/ feature: ([\w-]+)/

export type LineCount = { total: number; byFeature: Record<string, number> }

/**
 * Counts the lines that hold code: blank and comment-only lines are left out, and a multi-line
 * string or template counts every line it spans. Each line belongs to the feature named by the
 * closest `// feature: <name>` marker above it.
 */
export function countCodeLines(source: string): LineCount {
  const lines = new Set<number>()
  for (const token of tokenize(source)) {
    const extra =
      token.kind === 'template' || token.kind === 'string' ? token.value.split('\n').length - 1 : 0
    for (let line = token.line; line <= token.line + extra; line++) lines.add(line)
  }
  const markers = source.split('\n').flatMap((text, index) => {
    const name = MARKER.exec(text)?.[1]
    return name ? [{ line: index + 1, name }] : []
  })
  const byFeature: Record<string, number> = {}
  for (const line of lines) {
    const feature = markers.filter((m) => m.line < line).at(-1)?.name ?? UNMARKED
    byFeature[feature] = (byFeature[feature] ?? 0) + 1
  }
  return { total: lines.size, byFeature }
}
