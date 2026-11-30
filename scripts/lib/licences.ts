// SPDX-License-Identifier: CECILL-C
// Licence allow-list, named exception, package-name deny-list and registry rules
// (ADR 0001, section 7). Adapted from lugos.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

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

/** One installed package; `version` is absent only in hand-written entries. */
export type LicenceEntry = { name: string; version?: string; license: unknown }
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
  for (const { name, version, license } of entries) {
    installed.add(name)
    const label = version === undefined ? name : `${name}@${version}`
    if (isDeniedName(name)) {
      violations.push({ name: label, reason: 'package name is on the deny-list' })
    } else if (!isLicenceAllowed(license) && !isNamedException(name, license)) {
      violations.push({
        name: label,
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

const PEER_VARIANT = /\+[0-9a-f]{16}$/

/**
 * Every installed `name@version` of Bun's isolated store (`node_modules/.bun`), with the licence
 * declared by its own manifest (FR-G4). Each store directory is `<name>@<version>`, with the `/`
 * of a scoped name written `+`; its dependencies are symbolic links and are not read twice.
 * A missing manifest, or one that names another package or version, gives an undefined licence,
 * which the check refuses. Peer variants of one name@version are read once per declared licence.
 */
export function entriesFromStore(store: string): LicenceEntry[] {
  const entries: LicenceEntry[] = []
  const seen = new Set<string>()
  for (const directory of readdirSync(store).sort()) {
    const at = directory.lastIndexOf('@')
    if (at <= 0) continue
    const name = directory.slice(0, at).replace('+', '/')
    // A peer variant is `<name>@<version>+<16 hex digits>`; it is the same name@version.
    const version = directory.slice(at + 1).replace(PEER_VARIANT, '')
    let license: unknown
    try {
      const manifest = JSON.parse(
        readFileSync(join(store, directory, 'node_modules', name, 'package.json'), 'utf8'),
      ) as { name?: unknown; version?: unknown; license?: unknown }
      if (manifest.name === name && manifest.version === version) license = manifest.license
    } catch {
      // Unreadable manifest: the licence stays undefined and is refused.
    }
    const key = `${name}@${version} ${JSON.stringify(license)}`
    if (seen.has(key)) continue
    seen.add(key)
    entries.push({ name, version, license })
  }
  return entries
}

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
