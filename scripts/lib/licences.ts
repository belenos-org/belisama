// SPDX-License-Identifier: CECILL-C
// Licence allow-list, named exception, package-name deny-list and registry rules
// (ADR 0001, section 7). Adapted from lugos.

export const ALLOWED_LICENCES: ReadonlySet<string> = new Set(
  ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'CECILL-B', 'CECILL-C'].map(
    (id) => id.toUpperCase(),
  ),
)

/**
 * Exceptions decided by the maintainer, by package name AND exact declared licence. The licence
 * itself is not added to the allow-list: another package under it, or this package under another
 * licence, is still refused.
 */
export const NAMED_EXCEPTIONS: ReadonlyArray<{ name: string; license: string; decision: string }> =
  [
    {
      name: 'argparse',
      license: 'PSF-2.0',
      decision:
        '2026-11-29 22:13: pulled by prosemirror-markdown -> markdown-it 15, used only by its bin',
    },
  ]

export const isNamedException = (name: string, license: unknown): boolean =>
  NAMED_EXCEPTIONS.some((exception) => exception.name === name && exception.license === license)

/** Refused whatever their licence: the paid Tiptap extensions and their private registry. */
export const isDeniedName = (name: string): boolean => name.startsWith('@tiptap-pro/')

/** The only registry from which a package may be resolved. */
export const DEFAULT_REGISTRY = 'https://registry.npmjs.org/'
const isDefaultRegistry = (url: string): boolean => url.replace(/\/*$/, '/') === DEFAULT_REGISTRY

export type LicenceEntry = { name: string; license: unknown }
export type LockEntry = { name: string; registry: string }
export type LicenceViolation = { name: string; reason: string }

/**
 * Evaluates an SPDX expression: OR needs one allowed side, AND needs both.
 * `WITH` exceptions, unknown identifiers and malformed expressions are refused.
 */
export function isLicenceAllowed(expression: unknown): boolean {
  if (typeof expression !== 'string') return false
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? []
  let position = 0

  // Each parser returns true/false for allowed, or null for a malformed expression.
  const parseOr = (): boolean | null => {
    let result = parseAnd()
    while (result !== null && tokens[position]?.toUpperCase() === 'OR') {
      position++
      const right = parseAnd()
      result = right === null ? null : result || right
    }
    return result
  }
  const parseAnd = (): boolean | null => {
    let result = parseAtom()
    while (result !== null && tokens[position]?.toUpperCase() === 'AND') {
      position++
      const right = parseAtom()
      result = right === null ? null : result && right
    }
    return result
  }
  const parseAtom = (): boolean | null => {
    const token = tokens[position++]
    if (token === undefined || token === ')') return null
    if (token === '(') {
      const inner = parseOr()
      return tokens[position++] === ')' ? inner : null
    }
    if (['AND', 'OR'].includes(token.toUpperCase())) return null
    if (tokens[position]?.toUpperCase() === 'WITH') {
      position += 2
      return false
    }
    return ALLOWED_LICENCES.has(token.toUpperCase())
  }

  const result = parseOr()
  return result === true && position === tokens.length
}

export function checkLicences(
  entries: readonly LicenceEntry[],
  lock: readonly LockEntry[],
): LicenceViolation[] {
  const violations: LicenceViolation[] = []
  const installed = new Set<string>()
  for (const { name, license } of entries) {
    installed.add(name)
    if (isDeniedName(name)) {
      violations.push({ name, reason: 'package name is on the deny-list' })
    } else if (!isLicenceAllowed(license) && !isNamedException(name, license)) {
      violations.push({
        name,
        reason: `licence ${JSON.stringify(license)} is not in the allow-list`,
      })
    }
  }
  for (const { name, registry } of lock) {
    if (!installed.has(name) && isDeniedName(name)) {
      violations.push({ name, reason: 'package name is on the deny-list (bun.lock)' })
    }
    if (registry !== '' && !isDefaultRegistry(registry)) {
      violations.push({ name, reason: `resolved from another registry: ${registry} (bun.lock)` })
    }
  }
  return violations
}

type BunLicenceReport = Record<string, ReadonlyArray<{ name: string; license?: unknown }>>

/** Flattens `bun pm licenses --json`, which groups packages by licence string. */
export const entriesFromBunReport = (report: BunLicenceReport): LicenceEntry[] =>
  Object.entries(report).flatMap(([group, packages]) =>
    packages.map(({ name, license }) => ({ name, license: license ?? group })),
  )

/**
 * Every resolved package of bun.lock, including optional packages for other platforms, with the
 * registry it was resolved from ('' for the default registry and for workspace packages).
 */
export function entriesFromBunLock(text: string): LockEntry[] {
  const json = JSON.parse(text.replace(/,(\s*[}\]])/g, '$1')) as {
    packages?: Record<string, readonly unknown[]>
  }
  return Object.values(json.packages ?? {}).flatMap((entry) => {
    const [resolved, registry] = entry
    if (typeof resolved !== 'string') return []
    const at = resolved.lastIndexOf('@')
    const name = at > 0 ? resolved.slice(0, at) : resolved
    return [{ name, registry: typeof registry === 'string' ? registry : '' }]
  })
}

/** Tokens that only a private Tiptap registry or service would need. */
const TIPTAP_SERVICE = /TIPTAP_PRO_TOKEN|registry\.tiptap\.dev/i

/**
 * An `.npmrc` may only name the default registry: no scoped or extra registry, no credentials and
 * no Tiptap token. Comments (`#`, `;`) are ignored.
 */
export function checkNpmrc(path: string, content: string): LicenceViolation[] {
  const violations: LicenceViolation[] = []
  for (const raw of content.split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#') || line.startsWith(';')) continue
    const separator = line.indexOf('=')
    const key = (separator < 0 ? line : line.slice(0, separator)).trim()
    const value = separator < 0 ? '' : line.slice(separator + 1).trim()
    const report = (reason: string) => violations.push({ name: path, reason: `${reason}: ${key}` })
    if (TIPTAP_SERVICE.test(line)) report('a Tiptap private registry or token is forbidden')
    else if (/(^|:)_auth(Token)?$|:_password$|^_password$/.test(key))
      report('credentials are forbidden')
    else if (key.endsWith(':registry')) report('a scoped registry is forbidden')
    else if (key === 'registry' && !isDefaultRegistry(value))
      report('an extra registry is forbidden')
  }
  return violations
}

/**
 * `bunfig.toml` may not point installs elsewhere: no `registry` other than the default one, no
 * `[install.scopes]` table and no Tiptap token.
 */
export function checkBunfig(path: string, content: string): LicenceViolation[] {
  const violations: LicenceViolation[] = []
  for (const raw of content.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim()
    if (line === '') continue
    const report = (reason: string) => violations.push({ name: path, reason: `${reason}: ${line}` })
    if (TIPTAP_SERVICE.test(line)) report('a Tiptap private registry or token is forbidden')
    else if (/^\[install\.scopes\]/.test(line)) report('a scoped registry is forbidden')
    else if (/^registry\s*=/.test(line)) {
      const value = line.replace(/^registry\s*=\s*/, '').replace(/^["']|["']$/g, '')
      if (!isDefaultRegistry(value)) report('an extra registry is forbidden')
    }
  }
  return violations
}
