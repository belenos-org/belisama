// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-pack.ts [--release] [--out <dir>] — after the build. Packs every package with `bun pm pack`,
// the tool that rewrites `workspace:` ranges for publication (decision of 2026-12-01), checks
// each tarball (scripts/lib/pack.ts), then installs the tarballs in a scratch consumer that sees
// only the declared dependencies, imports every entry with no DOM, and type-checks a consumer
// under the `nodenext` and `bundler` resolutions with skipLibCheck off; a second consumer, without
// the optional peers (@lugos/core, ADR 0005, amendment 11), does the same for every entry that does
// not import one, and each package's main entry must be such an entry. Exits 1 on any failure.
// It spawns `bun`, so it runs in the Bun image, offline. `--release` adds the rules of a release
// (ADR 0006, section 1: a version, not private, a changelog; section 7, note of 2026-12-02: every
// @belisama dependency released beside at the same version, exporting the sub-paths imported) and
// packs only the packages of the Changesets fixed groups; `--out` keeps the checked tarballs,
// the files the release workflow publishes, and a summary of each is printed.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  bareEntries,
  checkBareMain,
  checkLockstep,
  checkPacked,
  checkReleaseDependencies,
  consumerEntries,
  type Packed,
  type PackViolation,
  readTarball,
  releasedPackages,
} from './lib/pack.ts'

const root = resolve('.')
const release = process.argv.includes('--release')
const outIndex = process.argv.indexOf('--out')
const out = outIndex === -1 ? undefined : process.argv[outIndex + 1]
if (outIndex !== -1 && out === undefined) throw new Error('--out needs a directory')
const scratch = mkdtempSync(join(tmpdir(), 'belisama-pack-'))
const failures: PackViolation[] = []
const run = (command: string, args: string[], cwd: string) =>
  spawnSync(command, args, { cwd, encoding: 'utf8' })

/** In release mode, only the packages of the Changesets fixed groups are packed. */
const released = releasedPackages(
  JSON.parse(readFileSync(join(root, '.changeset', 'config.json'), 'utf8')),
)

try {
  const packed: Packed[] = []
  const directories: string[] = []
  const kept: string[] = []
  const tarballs = join(scratch, 'tarballs')
  mkdirSync(tarballs)
  for (const directory of readdirSync(join(root, 'packages')).sort()) {
    const path = join(root, 'packages', directory)
    if (!existsSync(join(path, 'package.json'))) continue
    const own = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')) as { name?: string }
    if (release && !released.has(own.name ?? '')) {
      console.log(
        `pack: ${own.name ?? directory}: not released (outside the Changesets fixed groups)`,
      )
      continue
    }
    if (!existsSync(join(path, 'dist'))) {
      failures.push({ package: directory, reason: 'no dist/: run the build first' })
      continue
    }
    const before = new Set(readdirSync(tarballs))
    const pack = run('bun', ['pm', 'pack', '--destination', tarballs, '--quiet'], path)
    const created = readdirSync(tarballs).filter((file) => !before.has(file))
    if (pack.status !== 0 || created.length !== 1 || created[0] === undefined) {
      failures.push({ package: directory, reason: `bun pm pack failed: ${pack.stderr.trim()}` })
      continue
    }
    const bytes = readFileSync(join(tarballs, created[0]))
    const tarball = readTarball(bytes)
    packed.push(tarball)
    directories.push(path)
    const { name, version } = tarball.manifest
    const ranges = { ...tarball.manifest.peerDependencies, ...tarball.manifest.dependencies }
    console.log(
      `pack: ${name}@${version} ${created[0]} sha512-${createHash('sha512').update(bytes).digest('base64')}`,
    )
    console.log(
      `pack:   ${tarball.files.size} file(s): ${[...tarball.files.keys()].sort().join(' ')}`,
    )
    console.log(`pack:   ranges: ${JSON.stringify(ranges)}`)
    kept.push(created[0])
  }
  failures.push(
    ...packed.flatMap((tarball) => checkPacked(tarball, { release })),
    ...packed.flatMap(checkBareMain),
    ...checkLockstep(packed),
    ...(release ? checkReleaseDependencies(packed) : []),
  )

  // A consumer that sees the tarballs and, beside them, only what their manifests declare,
  // leaving out the dependencies in `absent`.
  const consumerOf = (directory: string, absent: ReadonlySet<string>): string => {
    const consumer = join(scratch, directory)
    const modules = join(consumer, 'node_modules')
    mkdirSync(modules, { recursive: true })
    const ours = new Set(packed.map(({ manifest }) => manifest.name))
    for (const [index, { manifest, files }] of packed.entries()) {
      for (const [file, content] of files) {
        const target = join(modules, manifest.name ?? '', file)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, content)
      }
      const external = { ...manifest.dependencies, ...manifest.peerDependencies }
      for (const dependency of Object.keys(external)) {
        const link = join(modules, dependency)
        if (ours.has(dependency) || absent.has(dependency) || existsSync(link)) continue
        mkdirSync(dirname(link), { recursive: true })
        // Installs are isolated: each package sees its own dependencies in its node_modules.
        symlinkSync(
          realpathSync(join(directories[index] ?? root, 'node_modules', dependency)),
          link,
        )
      }
    }
    writeFileSync(join(consumer, 'package.json'), '{"type":"module","private":true}\n')
    return consumer
  }

  // Imports every entry with no DOM, then type-checks them under both resolutions.
  const checkConsumer = (consumer: string, entries: readonly string[], label: string) => {
    const imported = run(
      'bun',
      ['-e', `for (const entry of ${JSON.stringify(entries)}) await import(entry)`],
      consumer,
    )
    if (imported.status !== 0) {
      failures.push({
        package: label,
        reason: `importing ${entries.join(', ')} failed:\n${imported.stderr}`,
      })
    }
    writeFileSync(
      join(consumer, 'index.ts'),
      entries.map((entry, index) => `export * as entry${index} from '${entry}'\n`).join(''),
    )
    const tsc = join(root, 'node_modules/typescript/bin/tsc')
    for (const [module, moduleResolution] of [
      ['nodenext', 'nodenext'],
      ['esnext', 'bundler'],
    ] as const) {
      const config = `tsconfig.${moduleResolution}.json`
      writeFileSync(
        join(consumer, config),
        JSON.stringify({
          compilerOptions: {
            module,
            moduleResolution,
            target: 'es2022',
            lib: ['es2023', 'dom', 'dom.iterable'],
            strict: true,
            exactOptionalPropertyTypes: true,
            noEmit: true,
            skipLibCheck: false,
            types: [],
          },
          files: ['index.ts'],
        }),
      )
      const checked = run('bun', [tsc, '-p', config], consumer)
      if (checked.status !== 0) {
        failures.push({
          package: label,
          reason: `type-checking under ${moduleResolution} failed:\n${checked.stdout}${checked.stderr}`,
        })
      }
    }
  }

  const entries = packed.flatMap(({ manifest }) => consumerEntries(manifest))
  checkConsumer(consumerOf('consumer', new Set()), entries, 'consumer')

  // A host that installs no optional peer, such as @lugos/core (ADR 0005, amendment 11): every
  // entry that does not import one still installs, imports and type-checks.
  const bare = packed.map(bareEntries)
  const optional = new Set(bare.flatMap(({ optional }) => optional))
  const bareImports = bare.flatMap(({ entries }) => entries)
  if (optional.size > 0) {
    const consumer = consumerOf('consumer-without-optional-peers', optional)
    for (const dependency of optional) {
      const found = run('bun', ['-e', `await import(${JSON.stringify(dependency)})`], consumer)
      if (found.status === 0) {
        failures.push({
          package: 'consumer-without-optional-peers',
          reason: `${dependency} resolves, so the check would prove nothing`,
        })
      }
    }
    checkConsumer(consumer, bareImports, 'consumer-without-optional-peers')
    console.log(
      `pack: without ${[...optional].join(', ')}: ${bareImports.join(', ')} imported and type-checked`,
    )
  }

  // Only tarballs that passed every check leave the scratch directory.
  if (out !== undefined && failures.length === 0) {
    mkdirSync(out, { recursive: true })
    for (const file of kept) copyFileSync(join(tarballs, file), join(out, file))
  }
  for (const { package: name, reason } of failures) console.error(`pack: ${name}: ${reason}`)
  console.log(
    `pack: ${packed.length} tarball(s), ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} imported and type-checked, ${failures.length} violation(s)`,
  )
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
process.exitCode = failures.length === 0 ? 0 : 1
