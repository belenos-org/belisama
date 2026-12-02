// SPDX-License-Identifier: CECILL-C
// Pending changesets (`.changeset/*.md`) before `changeset version`: in 0.x a breaking change is
// recorded as `minor`, because Changesets turns `major` on 0.1.0 into 1.0.0 (ADR 0006, section 3);
// and a changeset never mixes a package Changesets skips (its `ignore` list) with one it versions,
// which `changeset version` would refuse only at release time. Only node:* APIs.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ChangesetFile = { path: string; content: string }
export type ChangesetViolation = { path: string; reason: string }

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---/
const BUMP = /^\s*(["']?)([^"'#\s]+)\1\s*:\s*(["']?)(major|minor|patch|none)\3\s*(?:#.*)?$/

/** What `skippedPackages` reads of `.changeset/config.json`. */
export type ChangesetConfig = {
  readonly ignore?: readonly unknown[]
  readonly privatePackages?: { readonly version?: boolean }
}
export type Manifest = {
  readonly name?: string
  readonly version?: string
  readonly private?: boolean
}

const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/

/**
 * The packages `changeset version` skips, as its `shouldSkipPackage` does: those named in
 * `ignore`, the private ones when `privatePackages.version` is false (it is true by default), and
 * those without a version. An `ignore` entry that is not a package name (a glob) is a problem.
 */
export function skippedPackages(
  config: ChangesetConfig,
  manifests: readonly Manifest[],
): { skipped: Set<string>; problems: string[] } {
  const ignore = new Set<string>()
  const problems: string[] = []
  for (const entry of config.ignore ?? []) {
    if (typeof entry === 'string' && PACKAGE_NAME.test(entry)) ignore.add(entry)
    else problems.push(`cannot read the ignore entry ${JSON.stringify(entry)}: name each package`)
  }
  const privateSkipped = config.privatePackages?.version === false
  const skipped = new Set<string>()
  for (const { name, version, private: hidden } of manifests) {
    if (name === undefined) continue
    if (ignore.has(name) || (hidden === true && privateSkipped) || !version) skipped.add(name)
  }
  return { skipped, problems }
}

/**
 * `versions` maps each workspace package to its current version; `skipped` names the packages
 * Changesets skips (`skippedPackages`).
 */
export function checkChangesets(
  files: readonly ChangesetFile[],
  versions: ReadonlyMap<string, string>,
  skipped: ReadonlySet<string> = new Set(),
): ChangesetViolation[] {
  const violations: ChangesetViolation[] = []
  for (const { path, content } of files) {
    if (path.endsWith('/README.md')) continue
    const report = (reason: string) => violations.push({ path, reason })
    const header = FRONT_MATTER.exec(content)?.[1]
    if (header === undefined) {
      report('no front matter (---) naming packages and bumps')
      continue
    }
    const named: string[] = []
    for (const line of header.split(/\r?\n/)) {
      if (line.trim() === '' || line.trim().startsWith('#')) continue
      const [, , name, , bump] = BUMP.exec(line) ?? []
      if (name === undefined) {
        report(
          `cannot read ${JSON.stringify(line.trim())}: write "<package>": major, minor or patch`,
        )
        continue
      }
      named.push(name)
      const version = versions.get(name)
      if (version === undefined) {
        report(`${name} is not a package of the workspace`)
      } else if (bump === 'major' && version.startsWith('0.')) {
        report(
          `${name} is at ${version}: record a breaking change as "minor" until 1.0.0, not "major"`,
        )
      }
    }
    const ignored = named.filter((name) => skipped.has(name))
    const versioned = named.filter((name) => !skipped.has(name))
    if (ignored.length > 0 && versioned.length > 0) {
      report(
        `names ${ignored.join(', ')}, which Changesets ignores, with ${versioned.join(', ')}, which it versions: \`changeset version\` refuses a mixed changeset; write one for each`,
      )
    }
  }
  return violations
}

/**
 * The pending changesets of a repository, the versions of its `packages/*`, the packages
 * Changesets skips, and the problems of its `.changeset/config.json`.
 */
export async function readChangesets(root: string): Promise<{
  files: ChangesetFile[]
  versions: Map<string, string>
  skipped: Set<string>
  problems: string[]
}> {
  const directory = join(root, '.changeset')
  const files: ChangesetFile[] = []
  for (const name of (await readdir(directory)).sort()) {
    if (!name.endsWith('.md') || name === 'README.md') continue
    files.push({
      path: `.changeset/${name}`,
      content: await readFile(join(directory, name), 'utf8'),
    })
  }
  const versions = new Map<string, string>()
  const manifests: Manifest[] = []
  for (const name of await readdir(join(root, 'packages'))) {
    const manifest = JSON.parse(
      await readFile(join(root, 'packages', name, 'package.json'), 'utf8'),
    ) as Manifest
    manifests.push(manifest)
    if (manifest.name !== undefined) versions.set(manifest.name, manifest.version ?? '0.0.0')
  }
  const config = JSON.parse(
    await readFile(join(directory, 'config.json'), 'utf8'),
  ) as ChangesetConfig
  return { files, versions, ...skippedPackages(config, manifests) }
}
