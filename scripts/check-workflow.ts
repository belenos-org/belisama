// SPDX-License-Identifier: CECILL-C
// Usage: bun scripts/check-workflow.ts — checks .github/workflows/*.yml, the image pins of
// scripts/ci-local.sh and that its stages but install and lock run offline, the end-to-end
// Containerfile (ADR 0007, section 1), and that no script or
// manifest hides a publish command (ADR 0001, section 9, amended by ADR 0006, section 5).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  checkContainerfile,
  checkImagePins,
  checkOfflineStages,
  checkWorkflow,
  publishCommandsIn,
} from './lib/workflow.ts'

const directory = '.github/workflows'
const workflows = readdirSync(directory).filter((name) => /\.ya?ml$/.test(name))
// The tests of scripts/ and this checker's rules name publish commands on purpose; neither runs
// in a release.
const scripts = ['scripts', 'scripts/lib'].flatMap((folder) =>
  readdirSync(folder)
    .filter((name) => /\.(?:ts|sh)$/.test(name))
    .map((name) => join(folder, name))
    // The two checks that hold the forbidden patterns themselves.
    .filter(
      (path) =>
        ![join('scripts', 'lib', 'workflow.ts'), join('scripts', 'lib', 'licences.ts')].includes(
          path,
        ),
    ),
)
const manifests = [
  'package.json',
  ...readdirSync('packages').map((name) => join('packages', name, 'package.json')),
]
const problems = [
  ...(workflows.length === 0 ? [`${directory}: no workflow found`] : []),
  ...workflows.flatMap((name) =>
    checkWorkflow(readFileSync(join(directory, name), 'utf8'), name).map((p) => `${name}: ${p}`),
  ),
  ...[checkImagePins, checkOfflineStages].flatMap((check) =>
    check(readFileSync('scripts/ci-local.sh', 'utf8')).map((p) => `ci-local.sh: ${p}`),
  ),
  ...checkContainerfile(readFileSync('scripts/e2e.Containerfile', 'utf8')).map(
    (p) => `e2e.Containerfile: ${p}`,
  ),
  ...[...scripts, ...manifests].flatMap((path) =>
    publishCommandsIn(path, readFileSync(path, 'utf8')),
  ),
]

for (const problem of problems) console.error(`workflow: ${problem}`)
console.log(
  `workflow: ${workflows.length} workflow(s), ${scripts.length} script(s) and ${manifests.length} manifest(s) checked, ${problems.length} problem(s)`,
)
process.exitCode = problems.length === 0 ? 0 : 1
