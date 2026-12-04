// SPDX-License-Identifier: CECILL-C
// The offline demo page (M1-T2; `demo/` since M2-T9): its Content-Security-Policy must block every remote
// request, and the page must name no remote resource. Pure functions, tested on fixtures. Since
// 2026-12-04 the demo is built as ES modules with code splitting (scripts/build-demo.ts): each
// script of its page must be a module (`checkModuleScripts`; the end-to-end and perf pages, which
// share `checkDemoPage`, stay classic bundles).

const META = /<meta\b[^>]*>/gi
const CSP_EQUIV = /\shttp-equiv\s*=\s*["']Content-Security-Policy["']/i
const CONTENT = /\scontent\s*=\s*(["'])(.*?)\1/i
/** The first script or stylesheet of the page: the policy must come before it. */
const FIRST_RESOURCE = /<script\b|<link\b/i
/** Directives that `default-src` does not cover, so the page must close them itself. */
const REQUIRED_NONE = ['default-src', 'base-uri', 'form-action']
/** An attribute that loads or submits to a URL, whose value is absolute or protocol-relative. */
/** A script element of the page, its attributes in group 1. */
const SCRIPT = /<script\b([^>]*)>/gi
const MODULE = /\stype\s*=\s*["']?module\b/i
const SRC = /\ssrc\s*=\s*["']?([^"'\s>]+)/i
const REMOTE_ATTRIBUTE =
  /\s(?:src|href|action|poster|srcset)\s*=\s*["']?((?:[a-z][a-z0-9+.-]*:)?\/\/[^"'\s>]+)/gi

/** Whether `source` is allowed in `directive`: only the page's own files, and data: images. */
const isAllowedSource = (directive: string, source: string): boolean =>
  source === "'self'" || source === "'none'" || (directive === 'img-src' && source === 'data:')

/** Every rule that the demo page breaks, as readable messages; none for a compliant page. */
export function checkDemoPage(html: string): string[] {
  const meta = [...html.matchAll(META)].find((match) => CSP_EQUIV.test(match[0]))
  const policy = meta ? CONTENT.exec(meta[0])?.[2] : undefined
  if (meta === undefined || policy === undefined) return ['no Content-Security-Policy meta element']

  const violations: string[] = []
  const position = meta.index
  const head = html.search(/<head\b/i)
  const headEnd = html.search(/<\/head>/i)
  const firstResource = html.search(FIRST_RESOURCE)
  if (
    head < 0 ||
    position < head ||
    (headEnd >= 0 && position > headEnd) ||
    (firstResource >= 0 && position > firstResource)
  ) {
    violations.push(
      'the Content-Security-Policy must be in <head>, before every script and stylesheet',
    )
  }
  const directives = new Map<string, string[]>()
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/)
    if (name) directives.set(name.toLowerCase(), sources)
  }
  for (const name of REQUIRED_NONE) {
    const sources = directives.get(name)
    if (sources?.length !== 1 || sources[0] !== "'none'") violations.push(`${name} must be 'none'`)
  }
  for (const [name, sources] of directives) {
    if (REQUIRED_NONE.includes(name)) continue
    for (const source of sources) {
      if (!isAllowedSource(name, source)) violations.push(`${name} allows ${source}`)
    }
  }
  for (const match of html.matchAll(REMOTE_ATTRIBUTE)) {
    violations.push(`the page names a remote resource: ${match[1]}`)
  }
  return violations
}

/** Each script of the page that is not a module, as a message: the demo's build emits ES modules. */
export const checkModuleScripts = (html: string): string[] =>
  [...html.matchAll(SCRIPT)]
    .filter(([, attributes = '']) => !MODULE.test(attributes))
    .map(
      ([, attributes = '']) =>
        `the script ${SRC.exec(attributes)?.[1] ?? '(inline)'} must be a module (type="module"): the demo is built as ES modules`,
    )

/**
 * The bundle without the `//# debugId=` comment that `bun build --sourcemap=external` appends
 * (beads belisama-bpg): the page does not link its map, and its bytes stay those of a build
 * without one.
 */
export const stripDebugId = (code: string): string =>
  code.replace(/\n\/\/# debugId=[0-9A-F]+\n$/, '')

/** What the build-demo script reads of Bun's `--metafile`: each output and its imports. */
export type Metafile = {
  readonly outputs: Readonly<
    Record<string, { readonly imports?: readonly { path: string; kind: string }[] }>
  >
}

const fileName = (path: string): string => path.replace(/^\.\//, '')

/**
 * The chunks that `entry` imports statically, directly or through another chunk: what the page
 * needs at start-up. The chunks it imports with `import()` (the Markdown output's) are left out.
 */
export function staticChunks(metafile: Metafile, entry: string): string[] {
  const outputs = new Map(Object.entries(metafile.outputs).map(([path, o]) => [fileName(path), o]))
  const found: string[] = []
  const queue = [entry]
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    for (const { path, kind } of outputs.get(name)?.imports ?? []) {
      const chunk = fileName(path)
      if (kind !== 'import-statement' || chunk === entry || found.includes(chunk)) continue
      found.push(chunk)
      queue.push(chunk)
    }
  }
  return found
}

/**
 * The page with a `modulepreload` link for each start-up chunk at the end of its head: without it,
 * the browser finds a chunk only once the entry has downloaded, one more round trip on mobile.
 */
export const preloadChunks = (html: string, chunks: readonly string[]): string =>
  chunks.length === 0
    ? html
    : html.replace(
        /(\s*)<\/head>/i,
        (_, space: string) =>
          `${chunks.map((chunk) => `${space}<link rel="modulepreload" href="./${chunk}">`).join('')}${space}</head>`,
      )
