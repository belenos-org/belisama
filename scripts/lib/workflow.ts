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
const RELEASE_TAG_CHECK = 'scripts/check-release-tag.sh'
const PUBLISH_GUARD = "inputs.publish && github.ref == 'refs/heads/main'"
const MAIN_GUARD = "github.ref == 'refs/heads/main'"
const ID_TOKEN = /\bid-token:\s*write\b/
const NPM_ENVIRONMENT = /^ {4}environment: npm\s*$/
const ANY_ENVIRONMENT = /^\s*environment\s*:/
const WRITE_ALL = /\bwrite-all\b/
/** A key at indentation 2: plain, or quoted, optionally followed by a comment. */
const KEY_AT_2 = /^ {2}(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+)):\s*(?:#.*)?$/
const PINNED_IMAGE = /@sha256:[0-9a-f]{64}$/
// A publish token or a private Tiptap registry has no use anywhere: the CI never publishes, and the
// publish job of release.yml authenticates by OIDC alone since trusted publishing is on (ADR 0006,
// section 6). A token is refused under any name that contains these, and so is npm authentication
// written by hand. Secret names are case-insensitive in GitHub Actions.
const FORBIDDEN_SECRETS =
  /NPM_TOKEN|NODE_AUTH_TOKEN|TIPTAP_PRO_TOKEN|_authToken|NPM_CONFIG_USERCONFIG|NPM_CONFIG__?AUTH|registry\.tiptap\.dev/i
/** Any secret: the publish job needs none, since OIDC gives it its identity. */
const ANY_SECRET = /\bsecrets\.[\w-]+/i
// Every way an image is referenced here, read on a line's shell words: registry addresses (a host
// with a dot, then a slash), *_IMAGE variables, `container:` and `image:` keys, and docker://
// actions. The image of each container command is read apart (commandImage).
const IMAGE_REFERENCES = [
  /(?<![\w/.@:$=-])((?:[a-z0-9-]+\.)+[a-z0-9-]+(?::\d+)?\/[^\s'"]+)/g,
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
  // A dispatch packs the head of main: its first run step checks that this commit carries the
  // tag of its version, so that later commits are never published under it (ADR 0006, section 7).
  const pack = jobs.find(({ name }) => name === 'pack')?.lines ?? []
  const firstRun = pack.map((line) => /^\s*-?\s*run:\s*(.*)$/.exec(line)?.[1]).find(Boolean)
  if (firstRun?.trim() !== RELEASE_TAG_CHECK) {
    problems.push(`job pack must run ${RELEASE_TAG_CHECK} before any other run step`)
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
      if (!isPublishJob && ID_TOKEN.test(line)) {
        problems.push(`job ${name}: id-token: write is only for the ${PUBLISH_JOB} job`)
      }
    }
  }
  for (const [key, lines] of sections) {
    if (key === 'jobs') continue
    for (const line of lines) {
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
    const secret = line.match(FORBIDDEN_SECRETS)
    if (secret) problems.push(`publish token or Tiptap registry found: "${secret[0]}"`)
    const any = line.match(ANY_SECRET)
    if (any) problems.push(`${RELEASE} needs no secret: "${any[0]}"`)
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

/** The lines of a shell text, each with its backslash-newline continuations joined. */
const logicalLines = (text: string): string[] => text.replace(/\\\n/g, ' ').split('\n')

const OPERATORS = new Set([';', '&', '|', '(', ')', '&&', '||', ';;'])

/**
 * The words of one shell line as the shell reads them: quotes removed, backslashes resolved, a
 * comment dropped; `;`, `&`, `|`, `&&`, `||`, `(` and `)` are words of their own. Enough for the
 * subset the scripts use; anything it cannot read ends the word where it stands.
 */
export function shellWords(line: string): string[] {
  const words: string[] = []
  let word = ''
  let started = false
  const push = () => {
    if (started) words.push(word)
    word = ''
    started = false
  }
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string
    if (/\s/.test(c)) {
      push()
    } else if (c === '#' && !started) {
      break
    } else if (';&|()'.includes(c)) {
      push()
      const pair = line[i + 1] === c && c !== '(' && c !== ')' ? c + c : c
      words.push(pair)
      i += pair.length - 1
    } else if (c === "'") {
      const close = line.indexOf("'", i + 1)
      const stop = close === -1 ? line.length : close
      word += line.slice(i + 1, stop)
      started = true
      i = stop
    } else if (c === '"') {
      started = true
      for (i++; i < line.length && line[i] !== '"'; i++) {
        if (line[i] === '\\' && '$`"\\'.includes(line[i + 1] ?? '')) i++
        word += line[i] ?? ''
      }
    } else if (c === '\\') {
      word += line[i + 1] ?? ''
      started = true
      i++
    } else {
      word += c
      started = true
    }
  }
  push()
  return words
}

/** The simple commands of a list of words, split at the operators. */
const simpleCommands = (words: readonly string[]): string[][] => {
  const commands: string[][] = [[]]
  for (const word of words) {
    if (OPERATORS.has(word)) commands.push([])
    else commands.at(-1)?.push(word)
  }
  return commands.filter((command) => command.length > 0)
}

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '}'])
const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/

/** The command name and its arguments, after keywords and leading assignments. */
const nameAndArguments = (command: readonly string[]): string[] => {
  let index = 0
  while (index < command.length) {
    const word = command[index] as string
    if (!KEYWORDS.has(word) && !ASSIGNMENT.test(word)) break
    index++
  }
  return command.slice(index)
}

const CONTAINER_COMMAND = /^(?:\$CONTAINER|\$\{CONTAINER\}|podman|docker)$/
// The options of `run` and `create` that take their value as the next word.
const OPTIONS_WITH_VALUE = new Set([
  ...['-v', '--volume', '-e', '--env', '-w', '--workdir', '--name', '-u', '--user', '--network'],
  ...['--net', '--mount', '--entrypoint', '--env-file', '-p', '--publish', '--security-opt'],
  ...['--cap-add', '--cap-drop', '--tmpfs', '--shm-size', '--platform', '--pull', '--label'],
  ...['-l', '--hostname', '-h', '--ulimit', '--userns', '--device', '--add-host', '--dns'],
])

/** The image a container command names: `run`'s and `create`'s image, `pull`'s, `build -t`'s. */
function commandImage(words: readonly string[]): string | undefined {
  const [name, subcommand, ...rest] = words
  // ci-local.sh's helper: `run <options> <image> <command...>`.
  if (name === 'run') return subcommand === undefined ? undefined : rest[0]
  if (name === undefined || !CONTAINER_COMMAND.test(name)) return undefined
  const args = subcommand === 'container' || subcommand === 'image' ? rest.slice(1) : rest
  const action = subcommand === 'container' || subcommand === 'image' ? rest[0] : subcommand
  if (action === 'build') {
    const tag = args.findIndex((word) => word === '-t' || word === '--tag')
    return tag === -1 ? undefined : args[tag + 1]
  }
  if (action !== 'run' && action !== 'create' && action !== 'pull') return undefined
  for (let index = 0; index < args.length; index++) {
    const word = args[index] as string
    // A bare expansion of another variable holds options (the helper's `$options`) or a
    // parameter (its `"$image"`), whose values are checked where the helper is called.
    const isOtherVariable = /^\$(?:\w+|\{\w+\}|@)$/.test(word) && !IMAGE_VARIABLE.test(word)
    if (!word.startsWith('-') && !isOtherVariable) return word
    if (OPTIONS_WITH_VALUE.has(word)) index++
  }
  return undefined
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
/** Commands that bind the variables named as their arguments (`read -r A E2E_TAG`). */
const BINDERS = new Set([
  ...['export', 'readonly', 'local', 'declare', 'typeset', 'read', 'for', 'select', 'unset'],
  ...['getopts', 'mapfile', 'readarray'],
])
/**
 * Whether one simple command binds E2E_TAG: an assignment anywhere in it (`export`, `env`, `eval`
 * and `let` included), a `${E2E_TAG:=…}` expansion, a binder naming it, `printf -v E2E_TAG`, or an
 * `eval` naming it otherwise than as an expansion.
 */
function bindsE2eTag(command: readonly string[]): boolean {
  if (command.some((word) => /^E2E_TAG\+?=|\$\{E2E_TAG:?=/.test(word))) return true
  const [name, ...rest] = nameAndArguments(command)
  if (name === 'printf') return rest.some((word, i) => word === 'E2E_TAG' && rest[i - 1] === '-v')
  if (name === 'eval') return rest.some((word) => /(?<![\w$]|\$\{)E2E_TAG\b/.test(word))
  return BINDERS.has(name ?? '') && rest.includes('E2E_TAG')
}
/** A reference to another image variable, whose own value is checked where it is assigned. */
const IMAGE_VARIABLE = /^\$(?:[A-Z][A-Z0-9_]*IMAGE|\{[A-Z][A-Z0-9_]*IMAGE\})$/
/** A registry host first: a name with a dot or a port, or localhost (no short-name resolution). */
const QUALIFIED = /^(?:localhost|[\w-]+(?:\.[\w-]+)+|[\w-]+:\d+)(?::\d+)?\//

/**
 * Every image the text names (registry addresses, *_IMAGE values, `container:` and `image:` keys,
 * docker:// actions, the image of each container command), read as the shell reads its words:
 * each must be pinned by digest and qualified with its registry, but for another image variable
 * and the end-to-end image, whose tag must be bound once, by E2E_TAG_LINE.
 */
export const checkImagePins = (text: string): string[] => {
  const lines = logicalLines(text)
  const words = lines.map(shellWords)
  const plain = words.map((line) => line.join(' '))
  const images = new Set<string>()
  for (const line of plain) {
    for (const pattern of IMAGE_REFERENCES) {
      for (const match of line.matchAll(pattern)) images.add(match[1] ?? '')
    }
  }
  for (const line of words) {
    for (const command of simpleCommands(line)) {
      const image = commandImage(nameAndArguments(command))
      if (image !== undefined) images.add(image)
    }
  }
  const binding = lines.filter((_, index) => simpleCommands(words[index] ?? []).some(bindsE2eTag))
  const bindings = words.reduce(
    (sum, line) => sum + simpleCommands(line).filter(bindsE2eTag).length,
    0,
  )
  const tagged = bindings === 1 && binding[0]?.trim() === E2E_TAG_LINE
  const problems =
    bindings > 0 && !tagged ? [`E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`] : []
  for (const image of images) {
    if (image === '' || IMAGE_VARIABLE.test(image) || (tagged && image === E2E_IMAGE)) continue
    if (!PINNED_IMAGE.test(image)) problems.push(`image "${image}" is not pinned by digest`)
    if (!image.includes('$') && !QUALIFIED.test(image)) {
      problems.push(`image "${image}" is not qualified with a registry`)
    }
  }
  return problems
}
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: shell and Containerfile syntax

/** The stages of ci-local.sh that may reach the network (AGENTS.md; ADR 0001, section 9). */
const NETWORK_STAGES = new Set(['install', 'lock'])

/**
 * Only `install` and `lock` have network (ci-local.sh's header): outside their bodies, every
 * container run or create, direct or through the `run` helper, names `--network=none` literally;
 * no other container command but `image inspect` runs; no stage calls install or lock; no other
 * variable names the container command; and no network option but `--network=none` appears.
 */
export function checkOfflineStages(script: string): string[] {
  const problems: string[] = []
  let stage = 'top level'
  for (const line of logicalLines(script)) {
    const opens = /^([A-Za-z_]\w*)\(\)\s*\{/.exec(line)
    if (opens?.[1] !== undefined) {
      stage = opens[1]
      continue
    }
    if (/^\}/.test(line)) {
      stage = 'top level'
      continue
    }
    const words = shellWords(line)
    const where = `${stage === 'top level' ? 'top level' : stage}`
    for (const word of words.flatMap((w) => w.split(/\s+/))) {
      if (/^--net(?:work)?(?:=|$)/.test(word) && word !== '--network=none') {
        problems.push(`${where}: only --network=none is allowed, not "${word}"`)
      }
    }
    for (const command of simpleCommands(words)) {
      const alias = command.find(
        (word) =>
          ASSIGNMENT.test(word) && /\$\{?CONTAINER\b/.test(word) && !/^CONTAINER=/.test(word),
      )
      if (alias !== undefined) {
        problems.push(`${where}: the container command may only be named CONTAINER: "${alias}"`)
      }
      if (NETWORK_STAGES.has(stage) || stage === 'run') continue
      const [name, ...rest] = nameAndArguments(command)
      const shown = [name, ...rest].map((word) => (word === '' ? "''" : word)).join(' ')
      if (name === undefined) continue
      if (NETWORK_STAGES.has(name) && stage !== 'top level') {
        problems.push(`${where}: calls ${name}, which has network`)
      }
      const offline = (options: readonly string[]) =>
        options.flatMap((w) => w.split(/\s+/)).includes('--network=none')
      if (name === 'run' && rest.length > 0 && !offline(rest.slice(0, 1))) {
        problems.push(`${where}: "${shown}" runs a container without --network=none`)
      }
      if (!CONTAINER_COMMAND.test(name)) continue
      const action = rest[0] === 'container' ? rest[1] : rest[0]
      if (rest[0] === 'image' && rest[1] === 'inspect') continue
      if (action === 'run' || action === 'create') {
        if (!offline(rest)) {
          problems.push(`${where}: "${shown}" runs a container without --network=none`)
        }
      } else {
        problems.push(`${where}: "${shown}" is allowed in install and lock only`)
      }
    }
  }
  return problems
}

// biome-ignore-start lint/suspicious/noTemplateCurlyInString: Containerfile syntax
const ONE_FROM = 'the Containerfile must have exactly one FROM, "FROM ${NODE_IMAGE}"'
const NODE_IMAGE_ARG =
  'the Containerfile must declare "ARG NODE_IMAGE", without a default, before FROM'
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: Containerfile syntax
const SNAPSHOT =
  /^https?:\/\/snapshot\.debian\.org\/archive\/debian(?:-security)?\/(\d{8}T\d{6}Z)\/?$/
const NOT_MAIN = /(?<![\w-])(contrib|non-free-firmware|non-free)(?![\w-])/g
// One-line sources: `deb [options] uri suite component...`, inside quotes or not.
const ONE_LINE_SOURCE =
  /(?<![\w./+-])deb(?:-src)?[ \t]+(?:\[([^\]\n]*)\][ \t]+)?([^\s'"]+)(?:[ \t]+[^\s'"\\]+)*/g
// deb822 sources: the URIs field, whatever file it is written to.
const DEB822_URIS = /(?<![\w-])URIs:[ \t]*([^'"\n]+)/g
// An address of any scheme: `x://`, and the apt schemes that need no slashes.
const ADDRESS = /(?<![\w+.-])(?:[a-z][a-z0-9+.-]*:\/\/|(?:file|cdrom|mirror(?:\+\w+)?):)[^\s'"]*/g
const INSECURE =
  /(?<![\w-])(trusted=yes|allow-insecure=yes|allow-weak=yes|allow-downgrade-to-insecure=yes|--allow-unauthenticated|--allow-insecure-repositories|AllowUnauthenticated|AllowInsecureRepositories|AllowWeakRepositories|AllowDowngradeToInsecureRepositories)/g

/**
 * The end-to-end Containerfile (ADR 0007, section 1): built FROM the pinned Node image passed as
 * a build argument, so that its digest lives in ci-local.sh only; every apt source — each `deb`
 * and `deb-src` line and each deb822 `URIs` field — on snapshot.debian.org at one timestamp,
 * Debian main only, signatures checked, the base image's own sources removed before
 * `apt-get update`; no other address of any scheme; run as the unprivileged node user.
 */
export function checkContainerfile(text: string): string[] {
  const problems: string[] = []
  const instructions = text
    .replace(/\\\n/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
  const body = instructions.join('\n')
  const isFrom = (line: string) => /^from\b/i.test(line)
  const froms = instructions.filter(isFrom)
  // biome-ignore lint/suspicious/noTemplateCurlyInString: Containerfile syntax
  if (froms.length !== 1 || froms[0] !== 'FROM ${NODE_IMAGE}') problems.push(ONE_FROM)
  const from = instructions.findIndex(isFrom)
  const args = instructions.filter((line) => /^arg\s+NODE_IMAGE\b/i.test(line))
  const arg = instructions.indexOf('ARG NODE_IMAGE')
  if (args.length !== 1 || arg === -1 || (from !== -1 && arg > from)) problems.push(NODE_IMAGE_ARG)
  const timestamps = new Set<string>()
  const sources = [
    ...[...body.matchAll(ONE_LINE_SOURCE)].map((match) => match[2] ?? ''),
    ...[...body.matchAll(DEB822_URIS)].flatMap((match) => (match[1] ?? '').trim().split(/\s+/)),
  ]
  for (const uri of sources) {
    const timestamp = SNAPSHOT.exec(uri)?.[1]
    if (timestamp === undefined) {
      problems.push(`apt source "${uri}" is not snapshot.debian.org at a timestamp`)
    } else {
      timestamps.add(timestamp)
    }
  }
  for (const [address] of body.matchAll(ADDRESS)) {
    if (!sources.includes(address) && SNAPSHOT.exec(address) === null) {
      problems.push(`address "${address}" is not snapshot.debian.org at a timestamp`)
    } else if (!sources.includes(address)) {
      timestamps.add(SNAPSHOT.exec(address)?.[1] ?? '')
    }
  }
  if (timestamps.size > 1) {
    problems.push(
      `the snapshot sources must share one timestamp, not ${[...timestamps].sort().join(', ')}`,
    )
  }
  for (const [, component] of body.matchAll(NOT_MAIN)) {
    problems.push(`only Debian main is allowed, not ${component}`)
  }
  for (const [option] of body.matchAll(INSECURE)) {
    problems.push(`apt must check signatures: "${option}" is refused`)
  }
  const update = body.search(/\bapt(?:-get)?\s+update\b/)
  const removed = body.search(/\brm\s+-r?f\s+\/etc\/apt\/sources\.list\.d\/\*/)
  if (update !== -1 && (removed === -1 || removed > update)) {
    problems.push('the Containerfile must remove /etc/apt/sources.list.d/* before apt-get update')
  }
  if (instructions.at(-1) !== 'USER node')
    problems.push('the Containerfile must end with "USER node"')
  return problems
}

/**
 * Publish commands and publish tokens hidden in a script or in a manifest's `scripts`: only the
 * publish job of release.yml may publish, and it needs no token (ADR 0006, sections 5 and 6).
 */
export function publishCommandsIn(path: string, content: string): string[] {
  const problems: string[] = []
  const read = (command: string, where: string) => {
    if (PUBLISH.test(command)) problems.push(`${path}: publish command found${where}: "${command}"`)
    const secret = command.match(FORBIDDEN_SECRETS)
    if (secret)
      problems.push(`${path}: publish token or Tiptap registry found${where}: "${secret[0]}"`)
  }
  if (path.endsWith('package.json')) {
    const scripts = (JSON.parse(content) as { scripts?: Record<string, string> }).scripts ?? {}
    for (const [key, command] of Object.entries(scripts)) read(command, ` in scripts.${key}`)
  } else {
    for (const line of content.split('\n')) read(line.trim(), '')
  }
  return problems
}
