// SPDX-License-Identifier: CECILL-C
// Dependency-graph check against dependency-graph.json (ADR 0001, section 8). Adapted from lugos.
import { readdir, readFile } from 'node:fs/promises'
import { join, posix, relative, sep } from 'node:path'
import { importSpecifiers, tokenize } from './lexer.ts'

/**
 * Allowed edges of one package: `belisama` lists @belisama/* packages, `external` third-party
 * packages allowed in any dependency field, and `peer` third-party packages allowed only as peer
 * dependencies.
 */
export type PackageRules = { belisama: string[]; external: string[]; peer?: string[] }
export type Graph = { packages: Record<string, PackageRules> }
export type Manifest = {
  name?: string
  exports?: unknown
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
  optionalDependencies?: Record<string, string>
}
export type WorkspacePackage = {
  name: string
  manifest: Manifest
  files: { path: string; content: string }[]
}
export type GraphViolation = { package: string; reason: string }

const SCOPE = '@belisama/'
/** The packages that must stay usable without AI: no @lugos/*, no AI SDK, no service client. */
export const AI_FREE_PACKAGES: ReadonlySet<string> = new Set([
  '@belisama/core',
  '@belisama/blocks',
  '@belisama/vue',
])
/**
 * The packages whose external edges must be ProseMirror modules: core, and blocks with the ranges
 * core declares (ADR 0004, section 1, as amended by ADR 0006, section 2).
 */
const PROSEMIRROR_ONLY: ReadonlyMap<string, string> = new Map([
  ['@belisama/core', 'core'],
  ['@belisama/blocks', 'blocks'],
])
const CORE = '@belisama/core'
/**
 * The one lugos edge (ADR 0005, amendment 11): @belisama/ai may list @lugos/core as an optional
 * peer, and only its ./lugos entry, src/lugos.ts, may import it.
 */
const AI = '@belisama/ai'
const LUGOS_PEER = '@lugos/core'
const LUGOS_SOURCE = 'src/lugos.ts'
const LUGOS_RULE = `only ${AI} may, and only ${LUGOS_PEER} as a peer (ADR 0005, amendment 11)`
const PROSEMIRROR_MODULE = /^prosemirror-[a-z]+(?:-[a-z]+)*$/
/**
 * A caret range on one full version (ADR 0006, section 2): the lockfile pins the repository, the
 * caret lets a host share one copy of each module.
 */
const CARET_RANGE = /^\^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/
/** The only range of an @belisama/* edge: a peer dependency on the same minor version. */
const WORKSPACE_PEER = 'workspace:^'

const AI_PACKAGES = new Set([
  'ai',
  'openai',
  'groq-sdk',
  'cohere-ai',
  'ollama',
  'langchain',
  'llamaindex',
  'replicate',
  'together-ai',
])
const AI_SCOPES = [
  '@lugos/',
  '@ai-sdk/',
  '@anthropic-ai/',
  '@openai/',
  '@langchain/',
  '@llamaindex/',
  '@mistralai/',
  '@huggingface/',
  '@google/generative-ai',
  '@google/genai',
  '@google-cloud/vertexai',
  '@google-cloud/aiplatform',
  '@azure/openai',
  '@aws-sdk/client-bedrock',
]

/** @lugos/* and well-known AI SDKs and clients: never in core, blocks or vue, in any field. */
export const isAiDependency = (name: string): boolean =>
  AI_PACKAGES.has(name) || AI_SCOPES.some((prefix) => name.startsWith(prefix))

const RUNTIME_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const
const ALL_FIELDS = [...RUNTIME_FIELDS, 'devDependencies'] as const
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue)$/
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'coverage'])
const SCRIPT_BLOCK = /<script\b[^>]*>([\s\S]*?)<\/script>/g

/** The package part of a bare specifier: `vue/server` -> `vue`, `@scope/pkg/sub` -> `@scope/pkg`. */
const packageOf = (specifier: string): string => {
  const [first = '', second = ''] = specifier.split('/')
  return first.startsWith('@') ? `${first}/${second}` : first
}

const subpathOf = (specifier: string): string =>
  specifier.slice(packageOf(specifier).length).replace(/^\//, '')

const exportsSubpath = (manifest: Manifest | undefined, subpath: string): boolean => {
  const exports = manifest?.exports
  return typeof exports === 'object' && exports !== null && `./${subpath}` in exports
}

/** Import specifiers of a source file; only the `<script>` blocks of a Vue component. */
export function specifiersOf(path: string, content: string): string[] {
  const code = path.endsWith('.vue')
    ? [...content.matchAll(SCRIPT_BLOCK)].map((match) => match[1] ?? '').join('\n')
    : content
  return importSpecifiers(tokenize(code)).map(({ specifier }) => specifier)
}

/** Rules on the graph itself, so that an edit to dependency-graph.json cannot open a door. */
export function validateGraph(graph: Graph): GraphViolation[] {
  const violations: GraphViolation[] = []
  for (const [name, rules] of Object.entries(graph.packages)) {
    const report = (reason: string) => violations.push({ package: name, reason })
    const thirdParty = [...rules.external, ...(rules.peer ?? [])]
    for (const edge of [...rules.belisama, ...thirdParty]) {
      if (AI_FREE_PACKAGES.has(name) && isAiDependency(edge)) {
        report(`the graph allows ${edge}, but ${name} must stay free of lugos and AI SDKs`)
      } else if (
        edge.startsWith('@lugos/') &&
        !(name === AI && edge === LUGOS_PEER && (rules.peer ?? []).includes(edge))
      ) {
        report(`the graph allows ${edge}: ${LUGOS_RULE}`)
      }
    }
    for (const edge of rules.belisama) {
      if (!edge.startsWith(SCOPE) || !(edge in graph.packages)) {
        report(`the graph allows ${edge}, which is not a package of the graph`)
      }
    }
    for (const edge of thirdParty) {
      if (edge.startsWith(SCOPE)) report(`the graph lists ${edge} as a third-party package`)
    }
    const short = PROSEMIRROR_ONLY.get(name)
    if (short) {
      for (const edge of thirdParty) {
        if (!PROSEMIRROR_MODULE.test(edge) && !isAiDependency(edge)) {
          report(`the graph allows ${edge}, but ${short} may only depend on prosemirror-* modules`)
        }
      }
    }
  }
  const visiting = new Set<string>()
  const done = new Set<string>()
  const visit = (name: string, path: string[]): void => {
    if (done.has(name)) return
    if (visiting.has(name)) {
      violations.push({ package: name, reason: `cycle: ${[...path, name].join(' -> ')}` })
      return
    }
    visiting.add(name)
    for (const edge of graph.packages[name]?.belisama ?? []) visit(edge, [...path, name])
    visiting.delete(name)
    done.add(name)
  }
  for (const name of Object.keys(graph.packages)) visit(name, [])
  return violations
}

/**
 * The version of each top-level package in a `bun.lock` text. Nested copies (`a/b` keys) and
 * workspace packages are left out. bun.lock allows trailing commas, so it is read line by line.
 */
export function lockedVersions(lock: string): Map<string, string> {
  const versions = new Map<string, string>()
  for (const match of lock.matchAll(
    /^\s*"((?:@[^/"]+\/)?[^/"@]+)": \["(?:@[^/"]+\/)?[^/"@]+@([^"]+)"/gm,
  )) {
    const [, name, version] = match
    if (name !== undefined && version !== undefined && !version.startsWith('workspace:')) {
      versions.set(name, version)
    }
  }
  return versions
}

/**
 * lugos never depends on belisama (ADR 0005, amendment 11): each locked `@lugos/*` package that
 * lists an `@belisama/*` package in its dependency fields, or holds a nested copy of one.
 */
export function lugosCycles(lock: string): GraphViolation[] {
  const violations: GraphViolation[] = []
  for (const line of lock.split('\n')) {
    const entry = /^\s*"(@lugos\/[^/"]+)((?:\/[^"]*)?)": \[/.exec(line)
    if (!entry) continue
    const [, name = '', nested = ''] = entry
    const listed = [...line.slice(entry[0].length).matchAll(/"(@belisama\/[^/"]+)":/g)].map(
      (match) => match[1],
    )
    const copy = /^\/(@belisama\/[^/"]+)$/.exec(nested)?.[1]
    for (const dependency of new Set([...(copy ? [copy] : []), ...listed])) {
      violations.push({
        package: name,
        reason: `lists ${dependency}: lugos must never depend on belisama`,
      })
    }
  }
  return violations
}

/**
 * Checks every package against the graph. With `locked` (from `lockedVersions`), each caret range
 * must start at the locked version (FR-G4 as amended by ADR 0006).
 */
export function checkGraph(
  graph: Graph,
  packages: readonly WorkspacePackage[],
  locked?: ReadonlyMap<string, string>,
): GraphViolation[] {
  const violations: GraphViolation[] = []
  const manifests = new Map(packages.map((p) => [p.name, p.manifest]))

  for (const { name, manifest, files } of packages) {
    const allowed = graph.packages[name]
    const report = (reason: string) => violations.push({ package: name, reason })
    if (!allowed) {
      report('not listed in dependency-graph.json (a new package needs an ADR)')
      continue
    }
    const aiFree = AI_FREE_PACKAGES.has(name)
    const peers = allowed.peer ?? []
    const isAllowedEdge = (dependency: string) =>
      dependency.startsWith(SCOPE)
        ? allowed.belisama.includes(dependency)
        : allowed.external.includes(dependency) || peers.includes(dependency)

    for (const field of ALL_FIELDS) {
      for (const dependency of Object.keys(manifest[field] ?? {})) {
        if (aiFree && isAiDependency(dependency)) {
          report(`${field} has ${dependency}: ${name} must stay free of lugos and AI SDKs`)
        } else if (field === 'devDependencies') {
          // Development tools are not edges of the published graph.
        } else if (!isAllowedEdge(dependency)) {
          report(`dependency on ${dependency} is not an allowed edge`)
        } else if (peers.includes(dependency) && field !== 'peerDependencies') {
          report(`${dependency} must be a peer dependency, not in ${field}`)
        } else if (dependency.startsWith(SCOPE)) {
          // One copy of core in the host: @belisama/* edges are peers (ADR 0006, section 2).
          const range = manifest[field]?.[dependency] ?? ''
          if (field !== 'peerDependencies') {
            report(`${dependency} must be a peer dependency ("${WORKSPACE_PEER}"), not in ${field}`)
          } else if (range !== WORKSPACE_PEER) {
            report(
              `${dependency} must be the peer range "${WORKSPACE_PEER}", not ${JSON.stringify(range)}`,
            )
          }
        } else if (field !== 'peerDependencies' || dependency.startsWith('@lugos/')) {
          // FR-G4: third-party runtime edges are caret ranges on the locked version, and so is
          // the lugos peer (ADR 0005, amendment 11); other peers stay ranges of the host's
          // choosing.
          const range = manifest[field]?.[dependency] ?? ''
          const version = CARET_RANGE.exec(range)?.[1]
          const lockedVersion = locked?.get(dependency)
          if (version === undefined) {
            report(
              `${dependency} must be a caret range on the locked version, not ${JSON.stringify(range)}`,
            )
          } else if (locked !== undefined && lockedVersion === undefined) {
            report(`${dependency} is not locked in bun.lock`)
          } else if (lockedVersion !== undefined && lockedVersion !== version) {
            report(
              `${dependency} must start at the version locked in bun.lock, "^${lockedVersion}", not ${JSON.stringify(range)}`,
            )
          }
        }
      }
    }

    for (const dependency of Object.keys(manifest.peerDependencies ?? {})) {
      if (
        dependency.startsWith('@lugos/') &&
        !manifest.peerDependenciesMeta?.[dependency]?.optional
      ) {
        report(
          `${dependency} must be an optional peer (peerDependenciesMeta), so that a host without lugos can install ${name}`,
        )
      }
    }

    if (name !== CORE && PROSEMIRROR_ONLY.has(name)) {
      // One copy of each ProseMirror module for the host: the ranges core declares.
      const declaredByCore = manifests.get(CORE)?.dependencies ?? {}
      for (const [dependency, range] of Object.entries(manifest.dependencies ?? {})) {
        if (!PROSEMIRROR_MODULE.test(dependency)) continue
        const expected = declaredByCore[dependency]
        if (expected === undefined) {
          report(`${dependency} must have the range core declares, but core does not depend on it`)
        } else if (range !== expected) {
          report(
            `${dependency} must have the range core declares, ${JSON.stringify(expected)}, not ${JSON.stringify(range)}`,
          )
        }
      }
    }

    const declared = new Set(RUNTIME_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})))
    const importedBySource = new Set<string>()

    for (const { path, content } of files) {
      for (const specifier of specifiersOf(path, content)) {
        if (specifier.startsWith('.')) {
          const resolved = posix.normalize(posix.join(posix.dirname(path), specifier))
          if (resolved.startsWith('..')) {
            report(`${path} imports ${specifier}, outside its package`)
          }
          continue
        }
        if (specifier.startsWith('node:')) continue
        const target = packageOf(specifier)
        if (aiFree && isAiDependency(target)) {
          report(`${path} imports ${specifier}: ${name} must stay free of lugos and AI SDKs`)
        } else if (
          target.startsWith('@lugos/') &&
          path.startsWith('src/') &&
          path !== LUGOS_SOURCE
        ) {
          report(`${path} imports ${specifier}: only ${LUGOS_SOURCE}, the ./lugos entry, may`)
        } else if (target.startsWith(SCOPE)) {
          if (target === name) continue
          const subpath = subpathOf(specifier)
          if (!isAllowedEdge(target)) {
            report(`${path} imports ${specifier}, which is not an allowed edge`)
          } else if (subpath && !exportsSubpath(manifests.get(target), subpath)) {
            report(`${path} imports ${specifier}, which ${target} does not export`)
          }
        } else if (path.startsWith('src/')) {
          // Published code may only import allowed, declared third-party packages.
          // Tests may use the workspace's development tools.
          importedBySource.add(target)
          if (!isAllowedEdge(target)) {
            report(`${path} imports ${specifier}, which is not an allowed edge`)
          } else if (!declared.has(target)) {
            report(`${path} imports ${specifier}, which package.json does not declare`)
          }
        }
      }
    }

    // FR-G4: a package's third-party edges are exactly what its published sources import.
    for (const field of ['dependencies', 'optionalDependencies'] as const) {
      for (const dependency of Object.keys(manifest[field] ?? {})) {
        if (dependency.startsWith(SCOPE) || importedBySource.has(dependency)) continue
        // Refused edges and misplaced peers are already reported above.
        if (!isAllowedEdge(dependency) || peers.includes(dependency)) continue
        report(`${field} has ${dependency}, which no file of src/ imports`)
      }
    }
  }
  return violations
}

async function sourceFiles(directory: string, root: string): Promise<WorkspacePackage['files']> {
  const files: WorkspacePackage['files'] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) files.push(...(await sourceFiles(absolute, root)))
    } else if (SOURCE_FILE.test(entry.name)) {
      const path = relative(root, absolute).split(sep).join('/')
      files.push({ path, content: await readFile(absolute, 'utf8') })
    }
  }
  return files
}

/** Reads every `packages/*` manifest and its source files (dependencies and outputs excluded). */
export async function scanWorkspace(root: string): Promise<WorkspacePackage[]> {
  const packagesDirectory = join(root, 'packages')
  const packages: WorkspacePackage[] = []
  for (const entry of await readdir(packagesDirectory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const directory = join(packagesDirectory, entry.name)
    const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')) as Manifest
    packages.push({
      name: manifest.name ?? entry.name,
      manifest,
      files: await sourceFiles(directory, directory),
    })
  }
  return packages
}
