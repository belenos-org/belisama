// SPDX-License-Identifier: CECILL-C
// Every source file starts with the CeCILL-C SPDX header; every manifest declares CECILL-C
// (ADR 0001, section 1). Adapted from lugos, with Vue single-file components.
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

export const SPDX_HEADER = '// SPDX-License-Identifier: CECILL-C'
/** Where `//` comments are not valid: Vue single-file components. */
export const SPDX_HTML_HEADER = '<!-- SPDX-License-Identifier: CECILL-C -->'
/** The licence texts every package packs, byte-identical to the root's. */
export const LICENCE_FILES = ['LICENSE', 'LICENSE.fr'] as const
const SOURCE_EXTENSIONS = /\.(?:[cm]?[jt]sx?|vue)$/
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'coverage'])

export type SpdxViolation = { path: string; reason: string }

export function checkSourceHeader(path: string, content: string): SpdxViolation | null {
  const lines = content.split('\n')
  const first = lines[0]?.startsWith('#!') ? lines[1] : lines[0]
  const header = path.endsWith('.vue') ? SPDX_HTML_HEADER : SPDX_HEADER
  return first?.trimEnd() === header ? null : { path, reason: `first line must be "${header}"` }
}

export function checkManifest(path: string, content: string): SpdxViolation | null {
  try {
    const manifest = JSON.parse(content) as { license?: unknown }
    if (manifest.license === 'CECILL-C') return null
  } catch {
    return { path, reason: 'is not valid JSON' }
  }
  return { path, reason: 'must declare "license": "CECILL-C"' }
}

/** Checks every source file and package.json under `root`, outside dependencies and outputs. */
export async function scanTree(root: string): Promise<SpdxViolation[]> {
  const violations: SpdxViolation[] = []
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolute = join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) await visit(absolute)
        continue
      }
      const path = relative(root, absolute)
      let violation: SpdxViolation | null = null
      if (entry.name === 'package.json') {
        violation = checkManifest(path, await readFile(absolute, 'utf8'))
      } else if (SOURCE_EXTENSIONS.test(entry.name)) {
        violation = checkSourceHeader(path, await readFile(absolute, 'utf8'))
      }
      if (violation) violations.push(violation)
    }
  }
  await visit(root)
  return violations
}

const readOrNull = (path: string): Promise<Buffer | null> => readFile(path).catch(() => null)

/**
 * Each package under `root/packages` packs byte-identical copies of the root licence texts, so
 * that every npm archive carries them (adapted from lugos).
 */
export async function checkLicenceCopies(root: string): Promise<SpdxViolation[]> {
  const violations: SpdxViolation[] = []
  const originals = new Map<string, Buffer>()
  for (const name of LICENCE_FILES) {
    const original = await readOrNull(join(root, name))
    if (original) originals.set(name, original)
    else violations.push({ path: name, reason: 'is missing at the root' })
  }
  if (violations.length > 0) return violations

  const packages = await readdir(join(root, 'packages'), { withFileTypes: true }).catch(() => [])
  const directories = packages.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  for (const directory of directories.sort()) {
    const manifest = await readOrNull(join(root, 'packages', directory, 'package.json'))
    if (!manifest) continue
    for (const [name, original] of originals) {
      const path = `packages/${directory}/${name}`
      const copy = await readOrNull(join(root, path))
      if (!copy) violations.push({ path, reason: `is missing: copy ${name} from the root` })
      else if (!copy.equals(original)) {
        violations.push({ path, reason: `differs from the root ${name}: copy it again` })
      }
    }
    const parsed: unknown = JSON.parse(manifest.toString('utf8'))
    const files =
      typeof parsed === 'object' && parsed !== null && 'files' in parsed ? parsed.files : null
    if (Array.isArray(files) && !LICENCE_FILES.every((name) => files.includes(name))) {
      violations.push({
        path: `packages/${directory}/package.json`,
        reason: `"files" must list ${LICENCE_FILES.map((name) => `"${name}"`).join(' and ')}`,
      })
    }
  }
  return violations
}
