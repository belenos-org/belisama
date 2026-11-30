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
 * The packages whose external edges must be ProseMirror modules: core, and blocks at the exact
 * versions core pins (ADR 0004, section 1).
 */
const PROSEMIRROR_ONLY: ReadonlyMap<string, string> = new Map([
  ['@belisama/core', 'core'],
  ['@belisama/blocks', 'blocks'],
])
const CORE = '@belisama/core'
const PROSEMIRROR_MODULE = /^prosemirror-[a-z]+(?:-[a-z]+)*$/
/** An exact semantic version, with an optional pre-release: no range, tag or wildcard. */
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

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
      } else if (edge.startsWith('@lugos/')) {
        report(`the graph allows ${edge}: only the AI package may, after its ADR`)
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

export function checkGraph(graph: Graph, packages: readonly WorkspacePackage[]): GraphViolation[] {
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
        } else if (
          field !== 'peerDependencies' &&
          !dependency.startsWith(SCOPE) &&
          !EXACT_VERSION.test(manifest[field]?.[dependency] ?? '')
        ) {
          // FR-G4: third-party runtime edges are pinned; peers stay ranges by nature.
          const range = manifest[field]?.[dependency] ?? ''
          report(`${dependency} must be pinned to an exact version, not ${JSON.stringify(range)}`)
        }
      }
    }

    if (name !== CORE && PROSEMIRROR_ONLY.has(name)) {
      // One copy of each ProseMirror module for the host: the versions core pins.
      const pinned = manifests.get(CORE)?.dependencies ?? {}
      for (const [dependency, version] of Object.entries(manifest.dependencies ?? {})) {
        if (!PROSEMIRROR_MODULE.test(dependency)) continue
        const expected = pinned[dependency]
        if (expected === undefined) {
          report(`${dependency} must be at the version core pins, but core does not depend on it`)
        } else if (version !== expected) {
          report(
            `${dependency} must be at the version core pins, ${expected}, not ${JSON.stringify(version)}`,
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
