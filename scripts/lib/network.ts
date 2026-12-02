// SPDX-License-Identifier: CECILL-C
// No network I/O in core, blocks and vue (AGENTS.md principle 4, ADR 0001, section 6), nor in ai,
// whose model and recogniser are ports the host supplies (ADR 0005, section 7). Biome's
// noRestrictedGlobals refuses the bare globals; this check also catches member and computed
// access (`window.fetch`, `navigator.sendBeacon`, `globalThis['fetch']`) and remote or computed
// dynamic imports, on tokens, so that comments never trigger it.
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { type Token, tokenize } from './lexer.ts'

/** The packages that never open a connection. */
export const NETWORK_FREE_PACKAGES = ['core', 'blocks', 'vue', 'ai'] as const
/** Web APIs that send or receive data over the network. */
export const NETWORK_APIS: ReadonlySet<string> = new Set([
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'sendBeacon',
  'WebTransport',
])

export type NetworkViolation = { path: string; line: number; reason: string }

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue)$/
const SCRIPT_BLOCK = /<script\b[^>]*>([\s\S]*?)<\/script>/g
const REMOTE_SPECIFIER = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

const isPunctuator = (token: Token | undefined, value: string): boolean =>
  token?.kind === 'punctuator' && token.value === value

/** Keeps the line numbers of a Vue component: everything outside `<script>` becomes blank lines. */
function scriptOf(path: string, content: string): string {
  if (!path.endsWith('.vue')) return content
  let code = ''
  let last = 0
  for (const match of content.matchAll(SCRIPT_BLOCK)) {
    const start = (match.index ?? 0) + match[0].indexOf('>') + 1
    code += content.slice(last, start).replace(/[^\n]/g, ' ')
    code += match[1] ?? ''
    last = start + (match[1] ?? '').length
  }
  return code + content.slice(last).replace(/[^\n]/g, ' ')
}

export function checkNetwork(path: string, content: string): NetworkViolation[] {
  const violations: NetworkViolation[] = []
  const tokens = tokenize(scriptOf(path, content))
  tokens.forEach((token, index) => {
    const report = (reason: string) => violations.push({ path, line: token.line, reason })
    const isName = token.kind === 'identifier' || token.kind === 'string'
    if (isName && NETWORK_APIS.has(token.value)) {
      report(`uses the network API ${token.value}`)
    } else if (
      token.kind === 'identifier' &&
      token.value === 'import' &&
      !isPunctuator(tokens[index - 1], '.') &&
      isPunctuator(tokens[index + 1], '(')
    ) {
      const argument = tokens[index + 2]
      if (argument?.kind !== 'string') report('dynamic import with a computed specifier')
      else if (REMOTE_SPECIFIER.test(argument.value)) {
        report(`dynamic import of a remote module: ${argument.value}`)
      }
    }
  })
  return violations
}

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  const files: string[] = []
  for (const entry of entries) {
    const absolute = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await sourceFiles(absolute)))
    else if (SOURCE_FILE.test(entry.name)) files.push(absolute)
  }
  return files
}

/**
 * Checks the `src/` of every network-free package under `root`, and the demo (`demo/`), which
 * runs offline (M1-T2) and so follows the same rule.
 */
export async function scanNetwork(root: string): Promise<NetworkViolation[]> {
  const violations: NetworkViolation[] = []
  const directories = [
    ...NETWORK_FREE_PACKAGES.map((name) => join(root, 'packages', name, 'src')),
    join(root, 'demo'),
  ]
  for (const directory of directories) {
    for (const file of await sourceFiles(directory)) {
      const path = relative(root, file).split(sep).join('/')
      violations.push(...checkNetwork(path, await readFile(file, 'utf8')))
    }
  }
  // In path order, then line order, whatever the file system's directory order.
  return violations.sort((a, b) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1))
}
