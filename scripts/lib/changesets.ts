// SPDX-License-Identifier: CECILL-C
// Pending changesets (`.changeset/*.md`) before `changeset version`: in 0.x a breaking change is
// recorded as `minor`, because Changesets turns `major` on 0.1.0 into 1.0.0 (ADR 0006, section 3).
// Only node:* APIs.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ChangesetFile = { path: string; content: string }
export type ChangesetViolation = { path: string; reason: string }

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---/
const BUMP = /^\s*(["']?)([^"'#\s]+)\1\s*:\s*(["']?)(major|minor|patch|none)\3\s*(?:#.*)?$/

/** `versions` maps each workspace package to its current version. */
export function checkChangesets(
  files: readonly ChangesetFile[],
  versions: ReadonlyMap<string, string>,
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
    for (const line of header.split(/\r?\n/)) {
      if (line.trim() === '' || line.trim().startsWith('#')) continue
      const [, , name, , bump] = BUMP.exec(line) ?? []
      if (name === undefined) {
        report(
          `cannot read ${JSON.stringify(line.trim())}: write "<package>": major, minor or patch`,
        )
        continue
      }
      const version = versions.get(name)
      if (version === undefined) {
        report(`${name} is not a package of the workspace`)
      } else if (bump === 'major' && version.startsWith('0.')) {
        report(
          `${name} is at ${version}: record a breaking change as "minor" until 1.0.0, not "major"`,
        )
      }
    }
  }
  return violations
}

/** The pending changesets of a repository, and the versions of its `packages/*`. */
export async function readChangesets(
  root: string,
): Promise<{ files: ChangesetFile[]; versions: Map<string, string> }> {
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
  for (const name of await readdir(join(root, 'packages'))) {
    const manifest = JSON.parse(
      await readFile(join(root, 'packages', name, 'package.json'), 'utf8'),
    ) as { name?: string; version?: string }
    if (manifest.name !== undefined) versions.set(manifest.name, manifest.version ?? '0.0.0')
  }
  return { files, versions }
}
