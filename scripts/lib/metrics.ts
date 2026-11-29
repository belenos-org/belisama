// SPDX-License-Identifier: CECILL-C
// Measurements of the M0 spike (plan, "M0 — spike"): lines of code per feature, and the
// dependency closure of a workspace read from bun.lock. Pure functions, tested on fixtures.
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

type LockPackage = [
  string,
  string?,
  {
    dependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
    optionalDependencies?: Record<string, string>
  }?,
  string?,
]
type BunLock = {
  workspaces: Record<
    string,
    { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  >
  packages: Record<string, LockPackage>
}

export const parseBunLock = (text: string): BunLock =>
  JSON.parse(text.replace(/,(\s*[}\]])/g, '$1')) as BunLock

/** Resolves `name` required from the lock entry `from`, as Bun nests conflicting versions. */
function resolve(lock: BunLock, from: string, name: string): string | undefined {
  const parts = from === '' ? [] : from.split('/')
  for (let depth = parts.length; depth >= 0; depth--) {
    const key = [...parts.slice(0, depth), name].join('/')
    if (lock.packages[key]) return key
  }
  return undefined
}

/**
 * Every package (`name@version`) reachable from the runtime dependencies of a workspace,
 * following dependencies, peer dependencies and optional dependencies.
 */
export function dependencyClosure(lock: BunLock, workspace: string): string[] {
  const seen = new Map<string, string>()
  const visit = (from: string, name: string) => {
    const key = resolve(lock, from, name)
    const entry = key ? lock.packages[key] : undefined
    if (!key || !entry || seen.has(key)) return
    seen.set(key, entry[0])
    const meta = entry[2] ?? {}
    for (const field of [meta.dependencies, meta.peerDependencies, meta.optionalDependencies]) {
      for (const dependency of Object.keys(field ?? {})) visit(key, dependency)
    }
  }
  for (const name of Object.keys(lock.workspaces[workspace]?.dependencies ?? {})) visit('', name)
  return [...new Set(seen.values())].sort()
}
