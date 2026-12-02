// SPDX-License-Identifier: CECILL-C
// Static rules for the workflows (ADR 0001, section 9, amended by ADR 0006, section 5), adapted
// from lugos. No YAML parser: lines, and jobs read by indentation, for the subset of YAML the
// workflows use. Only `release.yml` may publish, and only from its guarded `publish` job.

const USES = /^\s*-?\s*uses:\s*([^\s#]+)/gm
const PINNED_ACTION = /@[0-9a-f]{40}$/
// Any package manager that publishes, whatever comes between it and `publish` on the command
// (`npx npm@11 publish`, `npm -w x publish`, `pnpm -r publish`), and the release tools.
const PUBLISH =
  /\b(?:npm|pnpm|yarn|bun)(?:@\S+)?\b[^\n;&|]*\bpublish\b|\b(?:changeset|lerna)\s+publish\b|\bsemantic-release\b|\brelease-it\b/
/** The only publish command allowed, in the `publish` job of release.yml: a checked tarball. */
const ALLOWED_PUBLISH = /^npm publish \.\/[\w./${}-]+\.tgz(?:\s+--[a-z-]+(?:\s+[a-z]+)?)*$/
const RELEASE = 'release.yml'
const PUBLISH_JOB = 'publish'
const PUBLISH_GUARD = "inputs.publish && github.ref == 'refs/heads/main'"
const MAIN_GUARD = "github.ref == 'refs/heads/main'"
const ID_TOKEN = /\bid-token:\s*write\b/
const NPM_ENVIRONMENT = /^ {4}environment: npm\s*$/
const ANY_ENVIRONMENT = /^\s*environment\s*:/
const WRITE_ALL = /\bwrite-all\b/
// Secret names are case-insensitive in GitHub Actions.
const NPM_TOKEN = /\bNPM_TOKEN\b/i
/** A key at indentation 2: plain, or quoted, optionally followed by a comment. */
const KEY_AT_2 = /^ {2}(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+)):\s*(?:#.*)?$/
// Outside the publish job of release.yml, the npm token is refused too.
const RELEASE_SECRETS = /\b(?:NODE_AUTH_TOKEN|TIPTAP_PRO_TOKEN)\b|registry\.tiptap\.dev/i
const PINNED_IMAGE = /@sha256:[0-9a-f]{64}$/
// A publish token or a private Tiptap registry has no use in a CI that never publishes.
const FORBIDDEN_SECRETS =
  /\b(?:NPM_TOKEN|NODE_AUTH_TOKEN|TIPTAP_PRO_TOKEN)\b|registry\.tiptap\.dev/i
// Every way an image is referenced here: registry URLs, *_IMAGE variables,
// `container:` and `image:` keys, and docker:// actions.
const IMAGE_REFERENCES = [
  /(?<![\w/])(docker\.io\/[^\s'"]+)/g,
  /\b[A-Z0-9_]*IMAGE=['"]?([^'"\s]+)/g,
  /(?<![\w/.-])(localhost\/[^\s'"]+)/g,
  /^\s*(?:container|image):[^\S\n]*['"]?([^'"\s#]+)/gm,
  /docker:\/\/([^'"\s#]+)/g,
]

const commandOf = (line: string) => line.replace(/^\s*-?\s*(?:run:)?\s*/, '').trim()

function checkActionPins(text: string): string[] {
  const problems: string[] = []
  for (const match of text.matchAll(USES)) {
    const action = match[1] ?? ''
    const isLocalOrImage = action.startsWith('./') || action.startsWith('docker://')
    if (!isLocalOrImage && !PINNED_ACTION.test(action)) {
      problems.push(`action "${action}" is not pinned by a 40-character commit SHA`)
    }
  }
  return problems
}

const keyOf = (match: RegExpExecArray | null): string | undefined =>
  match === null ? undefined : (match[1] ?? match[2] ?? match[3])

/**
 * The lines of each top-level section (`on`, `jobs`, ...) and of each job, by indentation. Any
 * line at indentation 2 under `jobs` that is not a job key is returned as unreadable.
 */
function readSections(text: string): {
  sections: Map<string, string[]>
  jobs: { name: string; lines: string[] }[]
  unreadable: string[]
} {
  const sections = new Map<string, string[]>()
  const jobs: { name: string; lines: string[] }[] = []
  const unreadable: string[] = []
  let section: string[] = []
  let inJobs = false
  let job: string[] | undefined
  for (const line of text.split('\n')) {
    const top = /^["']?([A-Za-z_-]+)["']?:/.exec(line)
    if (top?.[1] !== undefined) {
      section = [line]
      sections.set(top[1], section)
      inJobs = top[1] === 'jobs'
      job = undefined
      continue
    }
    section.push(line)
    const atJobLevel = inJobs && /^ {2}\S/.test(line) && !/^ {2}#/.test(line)
    const name = atJobLevel ? keyOf(KEY_AT_2.exec(line)) : undefined
    if (name !== undefined) {
      job = []
      jobs.push({ name, lines: job })
    } else if (atJobLevel) {
      unreadable.push(line)
    } else if (job !== undefined) {
      job.push(line)
    }
  }
  return { sections, jobs, unreadable }
}

/** The lines of the block that `key:` opens in `lines`, by indentation. */
function blockOf(lines: readonly string[], key: RegExp): string[] {
  const start = lines.findIndex((line) => key.test(line))
  if (start === -1) return []
  const indent = (lines[start] ?? '').search(/\S/)
  const block: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.search(/\S/) <= indent) break
    if (line.trim() !== '') block.push(line.trim())
  }
  return block
}

function checkRelease(text: string): string[] {
  const problems: string[] = []
  const { sections, jobs, unreadable } = readSections(text)
  const on = sections.get('on') ?? []
  const inline = /^["']?on["']?:\s*(\S.*)$/.exec(on[0] ?? '')?.[1]
  const triggers = [
    ...(inline === undefined ? [] : [inline]),
    ...on.flatMap((line) => keyOf(/^ {2}(?:"([^"]+)"|'([^']+)'|([\w-]+)):/.exec(line)) ?? []),
  ]
  if (triggers.length !== 1 || triggers[0] !== 'workflow_dispatch') {
    problems.push(`${RELEASE} must run on workflow_dispatch only`)
  }
  const input = blockOf(on, /^ {6}publish:\s*$/)
  if (!input.includes('type: boolean') || !input.includes('default: false')) {
    problems.push(`${RELEASE} needs a boolean input "publish" that defaults to false`)
  }
  if ((sections.get('permissions') ?? [])[0]?.trim() !== 'permissions: {}') {
    problems.push(`${RELEASE} must set top-level permissions to {}`)
  }
  const publish = jobs.find(({ name }) => name === PUBLISH_JOB)?.lines ?? []
  // Job level only (indentation 4): a guard on a step would still let the job reach the
  // environment on every dispatch.
  if (!publish.includes(`    if: ${PUBLISH_GUARD}`)) {
    problems.push(`job ${PUBLISH_JOB} must run only if ${PUBLISH_GUARD}`)
  }
  if (!publish.includes('    needs: pack')) problems.push(`job ${PUBLISH_JOB} must need pack`)
  if (!publish.some((line) => NPM_ENVIRONMENT.test(line))) {
    problems.push(`job ${PUBLISH_JOB} must use the environment npm`)
  }
  const permissions = blockOf(publish, /^ {4}permissions:\s*$/)
  if (permissions.length !== 1 || !ID_TOKEN.test(permissions[0] ?? '')) {
    problems.push(`job ${PUBLISH_JOB} may only have the permission id-token: write`)
  }
  for (const { name, lines } of jobs) {
    const isPublishJob = name === PUBLISH_JOB
    if (!isPublishJob && !lines.includes(`    if: ${MAIN_GUARD}`)) {
      problems.push(`job ${name} must run only if ${MAIN_GUARD}`)
    }
    for (const line of lines) {
      if (!isPublishJob && ANY_ENVIRONMENT.test(line)) {
        problems.push(`job ${name}: an environment is only for the ${PUBLISH_JOB} job`)
      }
      if (WRITE_ALL.test(line)) problems.push(`job ${name}: write-all is refused`)
      if (PUBLISH.test(line)) {
        const command = commandOf(line)
        if (!isPublishJob) {
          problems.push(`job ${name}: publish command found: "${command}"`)
        } else if (!ALLOWED_PUBLISH.test(command)) {
          problems.push(
            `job ${name}: publish command must be "npm publish ./<file>.tgz [--flag ...]", not "${command}"`,
          )
        }
      }
      if (!isPublishJob && NPM_TOKEN.test(line)) {
        problems.push(`job ${name}: NPM_TOKEN is only for the ${PUBLISH_JOB} job`)
      }
      if (!isPublishJob && ID_TOKEN.test(line)) {
        problems.push(`job ${name}: id-token: write is only for the ${PUBLISH_JOB} job`)
      }
    }
  }
  for (const [key, lines] of sections) {
    if (key === 'jobs') continue
    for (const line of lines) {
      if (NPM_TOKEN.test(line))
        problems.push(`top level: NPM_TOKEN is only for the ${PUBLISH_JOB} job`)
      if (WRITE_ALL.test(line)) problems.push('top level: write-all is refused')
      if (ANY_ENVIRONMENT.test(line) || ID_TOKEN.test(line)) {
        problems.push(`top level: ${line.trim()} is only for the ${PUBLISH_JOB} job`)
      }
      if (PUBLISH.test(line) && !line.trim().startsWith('#')) {
        problems.push(`top level: publish command found: "${commandOf(line)}"`)
      }
    }
  }
  for (const line of unreadable) problems.push(`${RELEASE}: cannot read the job line "${line}"`)
  const checkouts = text.match(/uses:\s*actions\/checkout@/g)?.length ?? 0
  const kept = text.match(/persist-credentials:\s*false/g)?.length ?? 0
  if (checkouts !== kept) {
    problems.push(`${RELEASE}: every actions/checkout needs persist-credentials: false`)
  }
  if (/uses:\s*actions\/cache@|^\s*cache:/m.test(text)) {
    problems.push(`${RELEASE} must not use a cache`)
  }
  for (const line of text.split('\n')) {
    const secret = line.match(RELEASE_SECRETS)
    if (secret) problems.push(`publish token or Tiptap registry found: "${secret[0]}"`)
  }
  return problems
}

/** The `runner` context exists only inside steps; elsewhere GitHub refuses the whole file. */
function checkContexts(text: string): string[] {
  const problems: string[] = []
  let steps: number | undefined
  text.split('\n').forEach((line, index) => {
    if (line.trim() === '' || line.trim().startsWith('#')) return
    const indent = line.length - line.trimStart().length
    if (steps !== undefined && indent <= steps) steps = undefined
    if (/^\s*steps:\s*(?:#.*)?$/.test(line)) {
      steps = indent
      return
    }
    if (steps === undefined && /\$\{\{[^}]*\brunner\./.test(line)) {
      problems.push(`line ${index + 1}: the runner context is only available inside steps`)
    }
  })
  return problems
}

/**
 * Checks one workflow file. `release.yml` follows the release rules (ADR 0006, section 5); every
 * other workflow runs on push and pull requests, runs the DCO check and never publishes.
 */
export function checkWorkflow(text: string, name = 'ci.yml'): string[] {
  if (name === RELEASE)
    return [
      ...checkActionPins(text),
      ...checkRelease(text),
      ...checkImagePins(text),
      ...checkContexts(text),
    ]
  const problems = checkActionPins(text)
  for (const line of text.split('\n')) {
    if (PUBLISH.test(line)) {
      problems.push(`publish command found: "${commandOf(line)}"`)
    }
    const secret = line.match(FORBIDDEN_SECRETS)
    if (secret) problems.push(`publish token or Tiptap registry found: "${secret[0]}"`)
    if (ID_TOKEN.test(line)) {
      problems.push(`id-token: write is only for the ${PUBLISH_JOB} job of ${RELEASE}`)
    }
    if (ANY_ENVIRONMENT.test(line)) {
      problems.push(`an environment is only for the ${PUBLISH_JOB} job of ${RELEASE}`)
    }
  }
  if (!/^\s+push:/m.test(text) || !/^\s+pull_request:/m.test(text)) {
    problems.push('workflow must run on push and pull_request')
  }
  if (!text.includes('scripts/ci-local.sh dco')) {
    problems.push('workflow must run "scripts/ci-local.sh dco"')
  }
  return [...problems, ...checkImagePins(text), ...checkContexts(text)]
}

// biome-ignore-start lint/suspicious/noTemplateCurlyInString: shell and Containerfile syntax
/**
 * The end-to-end image is built locally by ci-local.sh, so it has no digest (ADR 0007, section 1):
 * its only accepted name is this one, with a tag assigned once, in exactly this form, to the
 * first 12 hexadecimal digits of the sha256 of the Containerfile and of NODE_IMAGE.
 */
export const E2E_IMAGE = 'localhost/belisama-e2e:$E2E_TAG'
export const E2E_TAG_LINE =
  'E2E_TAG=$({ cat "$ROOT/scripts/e2e.Containerfile"; printf \'%s\' "$NODE_IMAGE"; } | sha256sum | cut -c1-12)'
const E2E_TAG_ASSIGNMENT = /^\s*(?:export\s+|readonly\s+|local\s+)?E2E_TAG\+?=/
/** A reference to another image variable, whose own value is checked where it is assigned. */
const IMAGE_VARIABLE = /^\$(?:[A-Z][A-Z0-9_]*IMAGE|\{[A-Z][A-Z0-9_]*IMAGE\})$/

export const checkImagePins = (text: string): string[] => {
  const images = new Set(
    IMAGE_REFERENCES.flatMap((pattern) =>
      [...text.matchAll(pattern)].map((match) => match[1] ?? ''),
    ),
  )
  const assignments = text.split('\n').filter((line) => E2E_TAG_ASSIGNMENT.test(line))
  const tagged = assignments.length === 1 && assignments[0]?.trim() === E2E_TAG_LINE
  const problems =
    assignments.length > 0 && !tagged
      ? [`E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`]
      : []
  const unpinned = [...images].filter(
    (image) =>
      image !== '' &&
      !PINNED_IMAGE.test(image) &&
      !IMAGE_VARIABLE.test(image) &&
      !(tagged && image === E2E_IMAGE),
  )
  return [...problems, ...unpinned.map((image) => `image "${image}" is not pinned by digest`)]
}

const ONE_FROM = 'the Containerfile must have exactly one FROM, "FROM ${NODE_IMAGE}"'
const NODE_IMAGE_ARG =
  'the Containerfile must declare "ARG NODE_IMAGE", without a default, before FROM'
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: shell and Containerfile syntax
const SNAPSHOT = /^http:\/\/snapshot\.debian\.org\/archive\/debian(?:-security)?\/(\d{8}T\d{6}Z)$/
const NOT_MAIN = /(?<![\w-])(contrib|non-free-firmware|non-free)(?![\w-])/g

/**
 * The end-to-end Containerfile (ADR 0007, section 1): built FROM the pinned Node image passed as
 * a build argument, so that its digest lives in ci-local.sh only; apt sources on
 * snapshot.debian.org at one timestamp, Debian main only; run as the unprivileged node user.
 */
export function checkContainerfile(text: string): string[] {
  const problems: string[] = []
  const instructions = text
    .replace(/\\\n/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
  const isFrom = (line: string) => /^from\b/i.test(line)
  const froms = instructions.filter(isFrom)
  // biome-ignore lint/suspicious/noTemplateCurlyInString: Containerfile syntax
  if (froms.length !== 1 || froms[0] !== 'FROM ${NODE_IMAGE}') problems.push(ONE_FROM)
  const from = instructions.findIndex(isFrom)
  const args = instructions.filter((line) => /^arg\s+NODE_IMAGE\b/i.test(line))
  const arg = instructions.indexOf('ARG NODE_IMAGE')
  if (args.length !== 1 || arg === -1 || (from !== -1 && arg > from)) problems.push(NODE_IMAGE_ARG)
  const timestamps = new Set<string>()
  for (const [address] of text.matchAll(/\bhttps?:\/\/[^\s'"]+/g)) {
    const timestamp = SNAPSHOT.exec(address)?.[1]
    if (timestamp === undefined) {
      problems.push(`address "${address}" is not snapshot.debian.org at a timestamp`)
    } else {
      timestamps.add(timestamp)
    }
  }
  if (timestamps.size > 1) {
    problems.push(
      `the snapshot sources must share one timestamp, not ${[...timestamps].sort().join(', ')}`,
    )
  }
  for (const [, component] of text.matchAll(NOT_MAIN)) {
    problems.push(`only Debian main is allowed, not ${component}`)
  }
  if (instructions.at(-1) !== 'USER node')
    problems.push('the Containerfile must end with "USER node"')
  return problems
}

/**
 * Publish commands hidden in a script or in a manifest's `scripts`: only the publish job of
 * release.yml may publish (ADR 0006, section 5).
 */
export function publishCommandsIn(path: string, content: string): string[] {
  if (path.endsWith('package.json')) {
    const scripts = (JSON.parse(content) as { scripts?: Record<string, string> }).scripts ?? {}
    return Object.entries(scripts)
      .filter(([, command]) => PUBLISH.test(command))
      .map(([key, command]) => `${path}: publish command found in scripts.${key}: "${command}"`)
  }
  return content
    .split('\n')
    .filter((line) => PUBLISH.test(line))
    .map((line) => `${path}: publish command found: "${line.trim()}"`)
}
