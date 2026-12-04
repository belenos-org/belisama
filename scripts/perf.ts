// SPDX-License-Identifier: CECILL-C
// Usage: node scripts/perf.ts [--runs N] [--pages demo,core,...] [--profiles mobile,desktop] [--json]
// The load and interaction baseline (beads belisama-epe; docs/reports/performance.md), run by
// `scripts/ci-local.sh perf` in the end-to-end image, offline. It measures, it does not gate:
// timings depend on the host. A local HTTP server (node:http, gzip like a production static host)
// serves dist/ on 127.0.0.1, so that navigation timing is real HTTP; each run starts a fresh
// headless Chromium (scripts/lib/cdp.ts) with its cache disabled, emulates a profile
// (scripts/lib/perf.ts), loads a page, waits for a 5 s quiet window, reads the load metrics, then
// plays scripted interactions with real CDP input events and reads their Event Timing entries.
// The pure computations live in scripts/lib/perf.ts; the page records raw entries only.
import { readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { type Browser, type CdpEvent, launch } from './lib/cdp.ts'
import { clickEvents, contentTypeOf, keyEvents, touchEvents } from './lib/page.ts'
import {
  cumulativeLayoutShift,
  type EventEntry,
  formatBytes,
  formatLatency,
  formatMs,
  formatScore,
  formatSummary,
  interactionLatencies,
  interactionToNextPaint,
  interactiveTime,
  type LayoutShift,
  type LongTask,
  markdownTable,
  PROFILES,
  type Profile,
  type ProfileName,
  parseArguments,
  type Summary,
  summarise,
  totalBlockingTime,
} from './lib/perf.ts'

const ROOT = fileURLToPath(new URL('../dist/', import.meta.url))
const PAGES = {
  demo: 'demo/index.html',
  core: 'perf/core.html',
  'core+blocks': 'perf/blocks.html',
  'core+tables': 'perf/tables.html',
  'core+markdown': 'perf/markdown.html',
} as const
type PageName = keyof typeof PAGES

/** Quiet window after the load, as Lighthouse's TTI; the wait is bounded. */
const QUIET = 5000
const SETTLE_BOUND = 30_000
/** Time given to the page to report the Event Timing entries of the last input. */
const FLUSH = 500

// ─── the static server ──────────────────────────────────────────────────────────────────────────

/** Serves `root` on 127.0.0.1, gzipped when the browser accepts it, never cached. */
async function serve(root: string): Promise<{ readonly origin: string; readonly server: Server }> {
  const base = resolve(root)
  const zipped = new Map<string, Buffer>()
  const server = createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)
    const path = resolve(base, name.replace(/^\/+/, ''))
    let body: Buffer | undefined
    try {
      body =
        path.startsWith(`${base}${sep}`) && statSync(path).isFile() ? readFileSync(path) : undefined
    } catch {
      body = undefined
    }
    if (body === undefined) {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end()
      return
    }
    const gzip = /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''))
    if (gzip && !zipped.has(path)) zipped.set(path, gzipSync(body, { level: 9 }))
    const out = gzip ? (zipped.get(path) as Buffer) : body
    response
      .writeHead(200, {
        'Content-Type': contentTypeOf(path),
        'Content-Length': out.length,
        'Cache-Control': 'no-store',
        ...(gzip && { 'Content-Encoding': 'gzip' }),
      })
      .end(out)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server }
}

// ─── what the page records ──────────────────────────────────────────────────────────────────────

/** Runs before every document: buffers the raw entries the metrics are computed from. */
const OBSERVERS = `(() => {
  const s = { lcp: [], shifts: [], tasks: [], events: [], paints: [] }
  const watch = (type, push, extra) => {
    try {
      new PerformanceObserver((list) => { for (const e of list.getEntries()) push(e) })
        .observe({ type, buffered: true, ...extra })
    } catch {}
  }
  watch('largest-contentful-paint', (e) => s.lcp.push({ startTime: e.startTime, size: e.size,
    element: e.element ? e.element.tagName.toLowerCase() : '' }))
  watch('layout-shift', (e) => s.shifts.push({ startTime: e.startTime, value: e.value,
    hadRecentInput: e.hadRecentInput }))
  watch('longtask', (e) => s.tasks.push({ startTime: e.startTime, duration: e.duration }))
  watch('event', (e) => s.events.push({ name: e.name, interactionId: e.interactionId,
    duration: e.duration, startTime: e.startTime }), { durationThreshold: 16 })
  watch('paint', (e) => s.paints.push({ name: e.name, startTime: e.startTime }))
  Object.defineProperty(window, '__perf', { value: s })
})()`

/** Resolves once the load has ended and no long task has run for QUIET ms, or after the bound. */
const SETTLE = `new Promise((done) => {
  const start = performance.now()
  const tick = () => {
    const nav = performance.getEntriesByType('navigation')[0]
    const loaded = nav ? nav.loadEventEnd : 0
    const last = Math.max(loaded, ...__perf.tasks.map((t) => t.startTime + t.duration))
    const now = performance.now()
    if (loaded > 0 && now - last >= ${QUIET}) done('quiet')
    else if (now - start > ${SETTLE_BOUND}) done('bounded')
    else setTimeout(tick, 200)
  }
  tick()
})`

type Recorded = {
  readonly lcp: readonly { startTime: number; size: number; element: string }[]
  readonly shifts: readonly LayoutShift[]
  readonly tasks: readonly LongTask[]
  readonly events: readonly EventEntry[]
  readonly paints: readonly { name: string; startTime: number }[]
}
type Navigation = {
  readonly startTime: number
  readonly responseStart: number
  readonly responseEnd: number
  readonly domContentLoadedEventEnd: number
  readonly loadEventEnd: number
}

// ─── the scripted interactions ──────────────────────────────────────────────────────────────────

const INTERACTIONS = ['type', 'slash', 'tab', 'checkbox'] as const
type InteractionName = (typeof INTERACTIONS)[number]

/** Puts the caret at the end of the first element matching `selector` (no input event). */
const caretAt = (selector: string) => `(() => {
  const target = document.querySelector(${JSON.stringify(selector)})
  if (target === null) return false
  target.scrollIntoView({ block: 'center' })
  target.closest('[contenteditable=true]').focus()
  const range = document.createRange()
  range.selectNodeContents(target)
  range.collapse(false)
  const selection = getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  return new Promise((done) => requestAnimationFrame(() => setTimeout(() => done(true), 50)))
})()`

const LAST_PARAGRAPH = '.ProseMirror > p:last-of-type'
const BODY_CELL = '.ProseMirror table td p'
const TASK_BOX = '.ProseMirror li[data-checked] > .belisama-task > input'

type Session = {
  send<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>): Promise<T>
  evaluate<T = unknown>(expression: string): Promise<T>
}

async function press(session: Session, key: string): Promise<void> {
  for (const params of keyEvents(key)) await session.send('Input.dispatchKeyEvent', params)
}

/**
 * Plays one scripted interaction; false when the page has nothing to play it on (no table, no
 * task) or when it did not have its effect (the menu did not open, the box did not change).
 */
async function play(session: Session, name: InteractionName, touch: boolean): Promise<boolean> {
  switch (name) {
    case 'type': {
      if (!(await session.evaluate<boolean>(caretAt(LAST_PARAGRAPH)))) return false
      for (const key of 'word ') await press(session, key)
      return session.evaluate<boolean>(
        `document.querySelector(${JSON.stringify(LAST_PARAGRAPH)}).textContent.includes('word')`,
      )
    }
    case 'slash': {
      // After `type`: the caret follows a space, where `/` opens the menu.
      await press(session, '/')
      const opened = await session.evaluate<boolean>(
        "document.querySelectorAll('[role=listbox] [role=option]').length > 0",
      )
      await press(session, 'Escape')
      return opened
    }
    case 'tab': {
      if (!(await session.evaluate<boolean>(caretAt(BODY_CELL)))) return false
      await press(session, 'Tab')
      return session.evaluate<boolean>(
        `getSelection().anchorNode?.parentElement?.closest('td, th') !== document.querySelector(${JSON.stringify(BODY_CELL)}).closest('td')`,
      )
    }
    case 'checkbox': {
      const before = await session.evaluate<{
        x: number
        y: number
        checked: boolean
      } | null>(`(() => {
        const box = document.querySelector(${JSON.stringify(TASK_BOX)})
        if (box === null) return null
        box.scrollIntoView({ block: 'center' })
        const r = box.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, checked: box.checked }
      })()`)
      if (before === null) return false
      if (touch) {
        for (const params of touchEvents(before.x, before.y)) {
          await session.send('Input.dispatchTouchEvent', params)
        }
      } else {
        for (const params of clickEvents(before)) {
          await session.send('Input.dispatchMouseEvent', params)
        }
      }
      return session.evaluate<boolean>(
        `new Promise((done) => setTimeout(() => done(document.querySelector(${JSON.stringify(TASK_BOX)}).checked !== ${before.checked}), 100))`,
      )
    }
  }
}

// ─── one run ────────────────────────────────────────────────────────────────────────────────────

type Run = {
  readonly ttfb: number
  /** When the last byte of the HTML arrived: where the emulated latency shows (not in TTFB). */
  readonly html: number
  readonly fcp: number | undefined
  readonly lcp: number | undefined
  readonly lcpElement: string
  readonly cls: number
  readonly tbt: number | undefined
  readonly tti: number | undefined
  /** The longest task of the load (0 without a task over 50 ms), before or after FCP. */
  readonly longestTask: number
  readonly inp: number
  readonly jsTransferred: number
  readonly jsDecoded: number
  readonly scriptDuration: number
  readonly taskDuration: number
  readonly settled: string
  /** The longest interaction of each scripted step; undefined when the step was not played. */
  readonly interactions: Partial<Record<InteractionName, number>>
  readonly problems: readonly string[]
}

async function attach(browser: Browser): Promise<{ session: Session; sessionId: string }> {
  const { targetInfos } = await browser.send<{ targetInfos: { targetId: string; type: string }[] }>(
    'Target.getTargets',
  )
  const target = targetInfos.find(({ type }) => type === 'page')
  if (target === undefined) throw new Error('the browser has no page')
  const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: true,
  })
  const send = <T>(method: string, params: Record<string, unknown> = {}) =>
    browser.send<T>(method, params, sessionId)
  const evaluate = async <T>(expression: string): Promise<T> => {
    const reply = await send<{
      result: { value?: unknown }
      exceptionDetails?: { text?: string; exception?: { description?: string } }
    }>('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    const failure = reply.exceptionDetails
    if (failure !== undefined) {
      throw new Error(`evaluate failed: ${failure.exception?.description ?? failure.text}`)
    }
    return reply.result.value as T
  }
  return { session: { send, evaluate }, sessionId }
}

async function measure(url: string, profile: Profile): Promise<Run> {
  const browser = await launch({ timeout: 60_000 })
  try {
    const { session, sessionId } = await attach(browser)
    const { send, evaluate } = session
    const scripts = new Map<string, { transferred: number; decoded: number }>()
    const decoded = new Map<string, number>()
    const problems: string[] = []
    browser.on((event: CdpEvent) => {
      if (event.sessionId !== sessionId) return
      if (event.method === 'Runtime.exceptionThrown') {
        const details = event.params.exceptionDetails as
          | { text?: string; exception?: { description?: string } }
          | undefined
        problems.push(`exception: ${details?.exception?.description ?? details?.text}`)
      }
      const id = String(event.params.requestId)
      if (event.method === 'Network.responseReceived' && event.params.type === 'Script') {
        scripts.set(id, { transferred: 0, decoded: 0 })
      } else if (event.method === 'Network.dataReceived') {
        decoded.set(id, (decoded.get(id) ?? 0) + Number(event.params.dataLength))
      } else if (event.method === 'Network.loadingFinished' && scripts.has(id)) {
        scripts.set(id, {
          transferred: Number(event.params.encodedDataLength),
          decoded: decoded.get(id) ?? 0,
        })
      }
    })
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Network.enable')
    await send('Performance.enable')
    await send('Network.setCacheDisabled', { cacheDisabled: true })
    await send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.latency,
      downloadThroughput: profile.download,
      uploadThroughput: profile.upload,
    })
    await send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown })
    await send('Emulation.setDeviceMetricsOverride', { ...profile.viewport })
    await send('Emulation.setTouchEmulationEnabled', {
      enabled: profile.touch,
      ...(profile.touch && { maxTouchPoints: 5 }),
    })
    await send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVERS })

    const loaded = browser.waitForEvent('Page.loadEventFired', { sessionId, timeout: 60_000 })
    const { errorText } = await send<{ errorText?: string }>('Page.navigate', { url })
    if (errorText !== undefined) throw new Error(`cannot open ${url}: ${errorText}`)
    await loaded
    const settled = await evaluate<string>(SETTLE)
    const { metrics } = await send<{ metrics: { name: string; value: number }[] }>(
      'Performance.getMetrics',
    )
    const metric = (name: string) => metrics.find((m) => m.name === name)?.value ?? Number.NaN
    const navigation = await evaluate<Navigation>(
      "performance.getEntriesByType('navigation')[0].toJSON()",
    )
    const atLoad = await evaluate<Recorded>('__perf')

    const windows: { name: InteractionName; from: number; to: number }[] = []
    for (const name of INTERACTIONS) {
      const from = await evaluate<number>('performance.now()')
      const played = await play(session, name, profile.touch)
      const to = await evaluate<number>('performance.now()')
      if (played) windows.push({ name, from, to })
      else problems.push(`${name}: not played`)
    }
    await evaluate(`new Promise((done) => setTimeout(done, ${FLUSH}))`)
    const atEnd = await evaluate<Recorded>('__perf')

    const fcp = atLoad.paints.find((p) => p.name === 'first-contentful-paint')?.startTime
    const tti =
      fcp === undefined
        ? undefined
        : interactiveTime(atLoad.tasks, fcp, navigation.domContentLoadedEventEnd)
    const latencies = interactionLatencies(atEnd.events)
    const interactions: Partial<Record<InteractionName, number>> = {}
    for (const { name, from, to } of windows) {
      const inside = latencies.filter((l) => l.startTime >= from && l.startTime <= to)
      interactions[name] = Math.max(0, ...inside.map((l) => l.duration))
    }
    const lastLcp = atLoad.lcp.at(-1)
    const sum = (key: 'transferred' | 'decoded') =>
      [...scripts.values()].reduce((total, script) => total + script[key], 0)
    return {
      ttfb: navigation.responseStart - navigation.startTime,
      html: navigation.responseEnd - navigation.startTime,
      fcp,
      lcp: lastLcp?.startTime,
      lcpElement: lastLcp?.element ?? '',
      cls: cumulativeLayoutShift(atEnd.shifts),
      tbt:
        fcp === undefined || tti === undefined
          ? undefined
          : totalBlockingTime(atLoad.tasks, fcp, tti),
      tti,
      longestTask: Math.max(0, ...atLoad.tasks.map((t) => t.duration)),
      inp: interactionToNextPaint(latencies.map((l) => l.duration)),
      jsTransferred: sum('transferred'),
      jsDecoded: sum('decoded'),
      scriptDuration: metric('ScriptDuration') * 1000,
      taskDuration: metric('TaskDuration') * 1000,
      settled,
      interactions,
      problems,
    }
  } finally {
    await browser.close()
  }
}

// ─── the report ─────────────────────────────────────────────────────────────────────────────────

type Row = { readonly page: PageName; readonly profile: ProfileName; readonly runs: readonly Run[] }

const of = (runs: readonly Run[], pick: (run: Run) => number | undefined): Summary | undefined =>
  summarise(runs.map(pick))

function loadTable(rows: readonly Row[]): string {
  return markdownTable(
    [
      'Page',
      'Profile',
      'TTFB',
      'HTML',
      'FCP',
      'LCP',
      'CLS',
      'TBT',
      'TTI≈',
      'Longest task',
      'JS gzip',
      'JS',
      'Script',
      'Tasks',
    ],
    rows.map(({ page, profile, runs }) => [
      page,
      profile,
      formatSummary(
        of(runs, (r) => r.ttfb),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.html),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.fcp),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.lcp),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.cls),
        formatScore,
      ),
      formatSummary(
        of(runs, (r) => r.tbt),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.tti),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.longestTask),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.jsTransferred),
        formatBytes,
      ),
      formatSummary(
        of(runs, (r) => r.jsDecoded),
        formatBytes,
      ),
      formatSummary(
        of(runs, (r) => r.scriptDuration),
        formatMs,
      ),
      formatSummary(
        of(runs, (r) => r.taskDuration),
        formatMs,
      ),
    ]),
  )
}

function interactionTable(rows: readonly Row[]): string {
  return markdownTable(
    ['Page', 'Profile', 'INP', ...INTERACTIONS],
    rows.map(({ page, profile, runs }) => [
      page,
      profile,
      formatSummary(
        of(runs, (r) => r.inp),
        formatLatency,
      ),
      ...INTERACTIONS.map((name) =>
        formatSummary(
          of(runs, (r) => r.interactions[name]),
          formatLatency,
        ),
      ),
    ]),
  )
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2), Object.keys(PAGES))
  const { origin, server } = await serve(ROOT)
  const rows: Row[] = []
  try {
    for (const page of options.pages as PageName[]) {
      for (const profile of options.profiles) {
        const runs: Run[] = []
        for (let i = 0; i < options.runs; i++) {
          const run = await measure(`${origin}/${PAGES[page]}`, PROFILES[profile])
          runs.push(run)
          const notes = [run.settled === 'quiet' ? '' : run.settled, ...run.problems].filter(
            Boolean,
          )
          console.error(
            `perf: ${page} ${profile} run ${i + 1}/${options.runs}: LCP ${formatMs(run.lcp ?? Number.NaN)}, INP ${formatLatency(run.inp)}${notes.length ? ` (${notes.join('; ')})` : ''}`,
          )
        }
        rows.push({ page, profile, runs })
      }
    }
  } finally {
    server.close()
  }
  const version = await chromiumVersion()
  console.log(`## Load (median, min–max of ${options.runs} runs; ${version})\n`)
  console.log(loadTable(rows))
  console.log(`\n## Interactions (median, min–max of ${options.runs} runs)\n`)
  console.log(interactionTable(rows))
  const elements = rows.map(
    ({ page, profile, runs }) =>
      `${page}/${profile}: ${[...new Set(runs.map((r) => r.lcpElement))].join(', ')}`,
  )
  console.log(`\nLCP elements: ${elements.join('; ')}`)
  if (options.json) console.log(`\n${JSON.stringify(rows)}`)
}

async function chromiumVersion(): Promise<string> {
  const browser = await launch()
  try {
    const { product } = await browser.send<{ product: string }>('Browser.getVersion')
    return product
  } finally {
    await browser.close()
  }
}

await main()
