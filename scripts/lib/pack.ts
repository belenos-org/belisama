// SPDX-License-Identifier: CECILL-C
// Checks of the packed tarballs, the files a consumer installs (plan task P-T4). The workspace
// can be right while the tarball is wrong: a `workspace:` range left in place, build state or
// sources shipped, an export target missing, or an import of a package the manifest does not
// declare (it then works only where a package manager happens to hoist it). Only node:* APIs.
import { gunzipSync } from 'node:zlib'
import { specifiersOf } from './deps.ts'

export type PackedManifest = {
  name?: string
  version?: string
  private?: boolean
  repository?: unknown
  publishConfig?: unknown
  license?: string
  exports?: unknown
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
  optionalDependencies?: Record<string, string>
}
/** A tarball read in memory: its manifest and its text files, by path under `package/`. */
export type Packed = { manifest: PackedManifest; files: Map<string, string> }
export type PackViolation = { package: string; reason: string }

const RANGE_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const
const WORKSPACE_ONLY = /^(workspace|link|file|catalog|portal):/
/** A semantic-version range on the registry: no URL, alias, tag or wildcard. */
const COMPARATOR = String.raw`(?:[\^~]|[<>]=?)?\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?`
const REGISTRY_RANGE = new RegExp(`^${COMPARATOR}(?:\\s+(?:\\|\\|\\s+)?${COMPARATOR})*$`)
/** The repository that provenance checks against (ADR 0006, section 6). */
const REPOSITORY_URL = 'git+https://github.com/belenos-org/belisama.git'
const REQUIRED = ['README.md', 'LICENSE', 'LICENSE.fr'] as const
const TOP_LEVEL = new Set(['package.json', 'README.md', 'CHANGELOG.md', 'LICENSE', 'LICENSE.fr'])
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare'] as const
const SCRIPT = /\.(?:m?js|d\.m?ts)$/

/** Reads a gzipped ustar archive; every entry must sit under `package/`, as npm requires. */
export function readTarball(gzipped: Uint8Array): Packed {
  const archive = gunzipSync(gzipped)
  const decoder = new TextDecoder()
  const text = (from: number, length: number) =>
    decoder.decode(archive.subarray(from, from + length)).replace(/\0.*$/s, '')
  const files = new Map<string, string>()
  let offset = 0
  while (offset + 512 <= archive.length && archive[offset] !== 0) {
    const prefix = text(offset + 345, 155)
    const name = text(offset, 100)
    const path = prefix === '' ? name : `${prefix}/${name}`
    const size = Number.parseInt(text(offset + 124, 12).trim() || '0', 8)
    const type = text(offset + 156, 1)
    const body = offset + 512
    if (type !== '0' && type !== '' && type !== '5') {
      throw new Error(
        `the tarball holds ${path} of type ${type}: only files and directories are allowed`,
      )
    }
    if (type !== '5' && path.startsWith('package/')) {
      files.set(path.slice('package/'.length), decoder.decode(archive.subarray(body, body + size)))
    }
    offset = body + Math.ceil(size / 512) * 512
  }
  const manifest = files.get('package.json')
  if (manifest === undefined) throw new Error('the tarball has no package/package.json')
  return { manifest: JSON.parse(manifest) as PackedManifest, files }
}

/** Every string target of an `exports` map, with the path that leads to it. */
function exportTargets(exports: unknown, path = ''): { path: string; target: string }[] {
  if (typeof exports === 'string') return [{ path, target: exports }]
  if (exports === null || typeof exports !== 'object') return []
  return Object.entries(exports).flatMap(([key, value]) =>
    exportTargets(value, path === '' ? `exports[${JSON.stringify(key)}]` : `${path}.${key}`),
  )
}

const packageOf = (specifier: string): string => {
  const parts = specifier.split('/')
  return (specifier.startsWith('@') ? parts.slice(0, 2) : parts.slice(0, 1)).join('/')
}

/**
 * The rules every published tarball keeps; the reasons come in a stable order. In `release` mode
 * (ADR 0006, section 1) the tarball must also be versioned, public and carry its changelog.
 */
export function checkPacked(
  { manifest, files }: Packed,
  { release = false }: { release?: boolean } = {},
): PackViolation[] {
  const name = manifest.name ?? '(unnamed)'
  const reasons: string[] = []
  if (!manifest.version) reasons.push('version is missing')
  if (release && manifest.version === '0.0.0') {
    reasons.push('version 0.0.0 is the unpublished placeholder: run changeset version')
  }
  if (release && manifest.private === true) {
    reasons.push('private is true: lift it in the release commit')
  }
  if (release) {
    const repository = manifest.repository as Record<string, unknown> | undefined
    const directory = `packages/${name.replace(/^@belisama\//, '')}`
    if (
      repository?.type !== 'git' ||
      repository.url !== REPOSITORY_URL ||
      repository.directory !== directory
    ) {
      reasons.push(
        `repository must be {"type":"git","url":"${REPOSITORY_URL}","directory":"packages/<name>"}`,
      )
    }
    if (manifest.publishConfig !== undefined) {
      reasons.push('publishConfig is set: publication settings belong to the release workflow')
    }
  }
  if (manifest.license !== 'CECILL-C') reasons.push('license must be "CECILL-C"')
  for (const script of INSTALL_SCRIPTS) {
    if (manifest.scripts?.[script] !== undefined) {
      reasons.push(`scripts.${script} runs on the consumer's machine: no install scripts`)
    }
  }
  const declared = new Set<string>()
  for (const field of RANGE_FIELDS) {
    for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
      declared.add(dependency)
      if (WORKSPACE_ONLY.test(range)) {
        reasons.push(
          `${field}.${dependency} is ${JSON.stringify(range)}, which only resolves inside the workspace`,
        )
      } else if (!REGISTRY_RANGE.test(range)) {
        reasons.push(
          `${field}.${dependency} is ${JSON.stringify(range)}, which is not a version range on the registry`,
        )
      }
    }
  }
  for (const required of release ? [...REQUIRED, 'CHANGELOG.md'] : REQUIRED) {
    if (!files.has(required)) reasons.push(`${required} is missing`)
  }
  for (const { path, target } of exportTargets(manifest.exports)) {
    if (!files.has(target.replace(/^\.\//, ''))) {
      reasons.push(`${path} points to ${target}, which is not in the tarball`)
    }
  }
  const paths = [...files.keys()].sort()
  for (const path of paths) {
    if (path === 'dist/.tsbuildinfo' || path.endsWith('.tsbuildinfo')) {
      reasons.push(`${path} is shipped: build state is not for consumers`)
    } else if (!TOP_LEVEL.has(path) && !path.startsWith('dist/')) {
      reasons.push(
        `${path} is shipped: only package.json, README.md, CHANGELOG.md, the licences and dist/ may be`,
      )
    }
  }
  for (const path of paths) {
    if (!path.startsWith('dist/') || !SCRIPT.test(path)) continue
    const seen = new Set<string>()
    for (const specifier of specifiersOf(path, files.get(path) ?? '')) {
      if (specifier.startsWith('.') || specifier.startsWith('node:')) continue
      const target = packageOf(specifier)
      if (target === manifest.name || declared.has(target) || seen.has(specifier)) continue
      seen.add(specifier)
      reasons.push(`${path} imports ${specifier}, which is not a dependency or a peer dependency`)
    }
  }
  return reasons.map((reason) => ({ package: name, reason }))
}

/** Each @belisama/* range in a packed manifest must select the version packed beside it. */
export function checkLockstep(packed: readonly Packed[]): PackViolation[] {
  const versions = new Map(packed.map(({ manifest }) => [manifest.name, manifest.version]))
  const violations: PackViolation[] = []
  for (const { manifest } of packed) {
    for (const field of RANGE_FIELDS) {
      for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
        const version = versions.get(dependency)
        if (version === undefined || range.replace(/^[\^~]/, '') === version) continue
        violations.push({
          package: manifest.name ?? '(unnamed)',
          reason: `${field}.${dependency} is ${JSON.stringify(range)}, but ${dependency} is packed at ${version}`,
        })
      }
    }
  }
  return violations
}

/**
 * The release rule of ADR 0006, section 7 (note of 2026-12-02): a released package's `@belisama/*`
 * dependencies are packed in the same release, the lowest version its range admits is that
 * release's own version (so never an older, already published one that may lack a sub-path), and
 * every `@belisama/*` sub-path its files import is exported by the tarball packed beside it.
 * `checkLockstep` adds that the range selects the version packed beside it.
 */
export function checkReleaseDependencies(packed: readonly Packed[]): PackViolation[] {
  const byName = new Map(packed.map((tarball) => [tarball.manifest.name, tarball.manifest]))
  const violations: PackViolation[] = []
  for (const { manifest, files } of packed) {
    const name = manifest.name ?? '(unnamed)'
    const report = (reason: string) => violations.push({ package: name, reason })
    for (const field of RANGE_FIELDS) {
      for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
        if (!dependency.startsWith('@belisama/')) continue
        if (!byName.has(dependency)) {
          report(
            `${field}.${dependency} is ${JSON.stringify(range)}, but ${dependency} is not packed in this release: a release packs every @belisama package that a released one depends on`,
          )
          continue
        }
        const lowest = range.replace(/^[\^~]/, '')
        if (lowest !== manifest.version) {
          report(
            `${field}.${dependency} admits ${lowest} first, not ${manifest.version}, the version of this release: a released package never depends on an older @belisama release`,
          )
        }
      }
    }
    for (const path of [...files.keys()].sort()) {
      if (!path.startsWith('dist/') || !SCRIPT.test(path)) continue
      for (const specifier of new Set(specifiersOf(path, files.get(path) ?? ''))) {
        const target = packageOf(specifier)
        const beside = byName.get(target)
        if (!target.startsWith('@belisama/') || target === name || beside === undefined) continue
        const subpath = `.${specifier.slice(target.length)}`
        const exports = beside.exports
        const exported =
          exports !== null && typeof exports === 'object'
            ? Object.hasOwn(exports, subpath)
            : subpath === '.'
        if (!exported) {
          report(
            `${path} imports ${specifier}, which ${target}@${beside.version} packed beside it does not export`,
          )
        }
      }
    }
  }
  return violations
}

/** The specifiers a consumer imports: the package and each sub-path, stylesheets aside. */
export function consumerEntries(manifest: { name?: string; exports?: unknown }): string[] {
  const name = manifest.name ?? ''
  const exports = manifest.exports
  if (exports === null || typeof exports !== 'object') return [name]
  return Object.keys(exports)
    .filter((key) => !key.endsWith('.css'))
    .map((key) => (key === '.' ? name : `${name}/${key.replace(/^\.\//, '')}`))
}

/**
 * The packages a release publishes: those of the Changesets `fixed` groups, which move in
 * lockstep (ADR 0006, section 3). Others, such as the private `@belisama/ai` and `@belisama/vue`
 * until their first release is decided, are left out of a release.
 */
export function releasedPackages(config: unknown): ReadonlySet<string> {
  const fixed = (config as { fixed?: unknown } | null)?.fixed
  const groups = Array.isArray(fixed) ? fixed.filter((group) => Array.isArray(group)) : []
  return new Set(groups.flat().filter((name): name is string => typeof name === 'string'))
}

/**
 * What a host that installs no optional peer can use (ADR 0005, amendment 11): the optional peers
 * of the package, and its entries whose export files import none of them. The scratch consumer of
 * check-pack imports and type-checks these entries with the optional peers absent.
 */
export function bareEntries({ manifest, files }: Packed): {
  optional: string[]
  entries: string[]
} {
  const optional = Object.keys(manifest.peerDependencies ?? {}).filter(
    (dependency) => manifest.peerDependenciesMeta?.[dependency]?.optional === true,
  )
  const exports = manifest.exports
  const byKey = (exports !== null && typeof exports === 'object' ? exports : {}) as Record<
    string,
    unknown
  >
  const importsOptional = (key: string) =>
    exportTargets(byKey[key]).some(({ target }) => {
      const path = target.replace(/^\.\//, '')
      return specifiersOf(path, files.get(path) ?? '').some((specifier) =>
        optional.includes(packageOf(specifier)),
      )
    })
  const entries = consumerEntries(manifest).filter((entry) => {
    const key = entry === manifest.name ? '.' : `./${entry.slice(`${manifest.name}/`.length)}`
    return !importsOptional(key)
  })
  return { optional, entries }
}

/** A package's main entry never needs an optional peer (ADR 0005, amendment 11). */
export function checkBareMain(tarball: Packed): PackViolation[] {
  const name = tarball.manifest.name ?? '(unnamed)'
  const { optional, entries } = bareEntries(tarball)
  if (!consumerEntries(tarball.manifest).includes(name) || entries.includes(name)) return []
  return [
    {
      package: name,
      reason: `the main entry imports an optional peer (${optional.join(', ')}): a host without it could not import ${name}`,
    },
  ]
}
