// SPDX-License-Identifier: CECILL-C
// Static rules for the workflows (ADR 0001, section 9, amended by ADR 0006, section 5), adapted
// from lugos. No YAML parser: lines, and jobs read by indentation, for the subset of YAML the
// workflows use. Only `release.yml` may publish, and only from its guarded `publish` job.

const USES = /^\s*-?\s*uses:\s*([^\s#]+)/gm
const PINNED_ACTION = /@[0-9a-f]{40}$/
const PUBLISH = /\b(?:npm|bun|pnpm|yarn)\s+(?:stage\s+)?publish\b|\bchangeset\s+publish\b/
/** The only publish command allowed, in the `publish` job of release.yml: a checked tarball. */
const ALLOWED_PUBLISH = /^npm publish \.\/[\w./${}-]+\.tgz(?:\s+--[a-z-]+(?:\s+[a-z]+)?)*$/
const RELEASE = 'release.yml'
const PUBLISH_JOB = 'publish'
const PUBLISH_GUARD = "inputs.publish && github.ref == 'refs/heads/main'"
const ID_TOKEN = /\bid-token:\s*write\b/
const NPM_ENVIRONMENT = /^\s*environment:\s*npm\s*$/
const NPM_TOKEN = /\bNPM_TOKEN\b/
// Outside the publish job of release.yml, the npm token is refused too.
const RELEASE_SECRETS = /\b(?:NODE_AUTH_TOKEN|TIPTAP_PRO_TOKEN)\b|registry\.tiptap\.dev/
const PINNED_IMAGE = /@sha256:[0-9a-f]{64}$/
// A publish token or a private Tiptap registry has no use in a CI that never publishes.
const FORBIDDEN_SECRETS = /\b(?:NPM_TOKEN|NODE_AUTH_TOKEN|TIPTAP_PRO_TOKEN)\b|registry\.tiptap\.dev/
// Every way an image is referenced here: registry URLs, *_IMAGE variables,
// `container:` and `image:` keys, and docker:// actions.
const IMAGE_REFERENCES = [
  /(?<![\w/])(docker\.io\/[^\s'"]+)/g,
  /\b[A-Z_]*IMAGE=['"]?([^'"\s]+)/g,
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

/** The lines of each top-level section (`on`, `jobs`, ...) and of each job, by indentation. */
function readSections(text: string): {
  sections: Map<string, string[]>
  jobs: { name: string; lines: string[] }[]
} {
  const sections = new Map<string, string[]>()
  const jobs: { name: string; lines: string[] }[] = []
  let section: string[] = []
  let inJobs = false
  let job: string[] | undefined
  for (const line of text.split('\n')) {
    const top = /^([A-Za-z_-]+):/.exec(line)
    if (top?.[1] !== undefined) {
      section = [line]
      sections.set(top[1], section)
      inJobs = top[1] === 'jobs'
      job = undefined
      continue
    }
    section.push(line)
    const jobKey = inJobs ? /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line) : null
    if (jobKey?.[1] !== undefined) {
      job = []
      jobs.push({ name: jobKey[1], lines: job })
    } else if (job !== undefined) {
      job.push(line)
    }
  }
  return { sections, jobs }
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
  const { sections, jobs } = readSections(text)
  const on = sections.get('on') ?? []
  const triggers = on.flatMap((line) => /^ {2}([a-z_]+):/.exec(line)?.[1] ?? [])
  if (triggers.length !== 1 || triggers[0] !== 'workflow_dispatch') {
    problems.push(`${RELEASE} must run on workflow_dispatch only`)
  }
  const input = blockOf(on, /^\s+publish:\s*$/)
  if (!input.includes('type: boolean') || !input.includes('default: false')) {
    problems.push(`${RELEASE} needs a boolean input "publish" that defaults to false`)
  }
  if ((sections.get('permissions') ?? [])[0]?.trim() !== 'permissions: {}') {
    problems.push(`${RELEASE} must set top-level permissions to {}`)
  }
  const publish = jobs.find(({ name }) => name === PUBLISH_JOB)?.lines ?? []
  if (!publish.some((line) => line.trim() === `if: ${PUBLISH_GUARD}`)) {
    problems.push(`job ${PUBLISH_JOB} must run only if ${PUBLISH_GUARD}`)
  }
  if (!publish.some((line) => NPM_ENVIRONMENT.test(line))) {
    problems.push(`job ${PUBLISH_JOB} must use the environment npm`)
  }
  const permissions = blockOf(publish, /^ {4}permissions:\s*$/)
  if (permissions.length !== 1 || !ID_TOKEN.test(permissions[0] ?? '')) {
    problems.push(`job ${PUBLISH_JOB} may only have the permission id-token: write`)
  }
  for (const { name, lines } of jobs) {
    for (const line of lines) {
      const isPublishJob = name === PUBLISH_JOB
      if (!isPublishJob && NPM_ENVIRONMENT.test(line)) {
        problems.push(`job ${name}: environment: npm is only for the ${PUBLISH_JOB} job`)
      }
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

/**
 * Checks one workflow file. `release.yml` follows the release rules (ADR 0006, section 5); every
 * other workflow runs on push and pull requests, runs the DCO check and never publishes.
 */
export function checkWorkflow(text: string, name = 'ci.yml'): string[] {
  if (name === RELEASE)
    return [...checkActionPins(text), ...checkRelease(text), ...checkImagePins(text)]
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
    if (NPM_ENVIRONMENT.test(line)) {
      problems.push(`environment: npm is only for the ${PUBLISH_JOB} job of ${RELEASE}`)
    }
  }
  if (!/^\s+push:/m.test(text) || !/^\s+pull_request:/m.test(text)) {
    problems.push('workflow must run on push and pull_request')
  }
  if (!text.includes('scripts/ci-local.sh dco')) {
    problems.push('workflow must run "scripts/ci-local.sh dco"')
  }
  return [...problems, ...checkImagePins(text)]
}

export const checkImagePins = (text: string): string[] => {
  const images = new Set(
    IMAGE_REFERENCES.flatMap((pattern) =>
      [...text.matchAll(pattern)].map((match) => match[1] ?? ''),
    ),
  )
  return [...images]
    .filter((image) => image !== '' && !PINNED_IMAGE.test(image))
    .map((image) => `image "${image}" is not pinned by digest`)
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
