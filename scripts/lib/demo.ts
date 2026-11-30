// SPDX-License-Identifier: CECILL-C
// The offline demo page of core (M1-T2): its Content-Security-Policy must block every remote
// request, and the page must name no remote resource. Pure function, tested on fixtures.

const CSP_META = /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=(["'])(.*?)\1/i
/** Directives that `default-src` does not cover, so the page must close them itself. */
const REQUIRED_NONE = ['default-src', 'base-uri', 'form-action']
/** An attribute that loads or submits to a URL, whose value is absolute or protocol-relative. */
const REMOTE_ATTRIBUTE =
  /\s(?:src|href|action|poster|srcset)\s*=\s*["']?((?:[a-z][a-z0-9+.-]*:)?\/\/[^"'\s>]+)/gi

/** Whether `source` is allowed in `directive`: only the page's own files, and data: images. */
const isAllowedSource = (directive: string, source: string): boolean =>
  source === "'self'" || source === "'none'" || (directive === 'img-src' && source === 'data:')

/** Every rule that the demo page breaks, as readable messages; none for a compliant page. */
export function checkDemoPage(html: string): string[] {
  const policy = CSP_META.exec(html)?.[2]
  if (policy === undefined) return ['no Content-Security-Policy meta element']

  const violations: string[] = []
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
