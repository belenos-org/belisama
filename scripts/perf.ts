// SPDX-License-Identifier: CECILL-C
// Usage: node scripts/perf.ts [--runs N] [--pages demo,core,...] [--profiles mobile,desktop] [--json]
//          [--trace] [--profile] [--coverage]
// The load and interaction baseline (beads belisama-epe; docs/reports/performance.md), run by
// `scripts/ci-local.sh perf` in the end-to-end image, offline. It measures, it does not gate:
// timings depend on the host. A local HTTP server (node:http, gzip like a production static host)
// serves dist/ on 127.0.0.1, so that navigation timing is real HTTP; each run starts a fresh
// headless Chromium (scripts/lib/cdp.ts) with its cache disabled, emulates a profile
// (scripts/lib/perf.ts), loads a page, waits for a 5 s quiet window, reads the load metrics, then
// plays scripted interactions with real CDP input events and reads their Event Timing entries.
// The JavaScript bytes are those loaded by the end of the load; on the demo, the time from a click
// on the Markdown panel to its content is measured last (2026-12-04: that panel loads on demand).
// The pure computations live in scripts/lib/perf.ts; the page records raw entries only.
// With --trace, --profile or --coverage, it attributes the costs instead (beads belisama-bpg;
// pure part in scripts/lib/attribution.ts): a Chromium trace of the typing with the Event Timing
// phases of its longest key, CPU profiles of the load and of the typing mapped through the
// bundles' unlinked source maps, or the bytes of each bundle by package and how many ran at load.
import { readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  type Breakdown,
  type ByteShare,
  byteBreakdown,
  CATEGORIES,
  type CpuProfile,
  decodeMappings,
  executedMask,
  type FrameInfo,
  generatedSpans,
  inclusiveTime,
  interactionPhases,
  mainThread,
  mergeShares,
  originalAt,
  type Phases,
  type ProfileTimes,
  packageOf,
  profileTimes,
  type Span,
  segmentsAt,
  spanOf,
  type TimedEventEntry,
  type TraceEvent,
  traceBreakdown,
} from './lib/attribution.ts'
import { type Browser, type CdpEvent, launch } from './lib/cdp.ts'
import { clickEvents, contentTypeOf, keyEvents, touchEvents } from './lib/page.ts'
import {
  type Attribution,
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
    duration: e.duration, startTime: e.startTime, processingStart: e.processingStart,
    processingEnd: e.processingEnd }), { durationThreshold: 16 })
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
  readonly events: readonly (EventEntry & TimedEventEntry)[]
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
const WORD = 'word '
const BODY_CELL = '.ProseMirror table td p'
const TASK_BOX = '.ProseMirror li[data-checked] > .belisama-task > input'

type Session = {
  send<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>): Promise<T>
  evaluate<T = unknown>(expression: string): Promise<T>
}

async function press(session: Session, key: string): Promise<void> {
  for (const params of keyEvents(key)) await session.send('Input.dispatchKeyEvent', params)
}

/** Types the scripted word where the caret is, and checks that it arrived. */
async function typeWord(session: Session): Promise<boolean> {
  for (const key of WORD) await press(session, key)
  return session.evaluate<boolean>(
    `document.querySelector(${JSON.stringify(LAST_PARAGRAPH)}).textContent.includes('word')`,
  )
}

/**
 * Plays one scripted interaction; false when the page has nothing to play it on (no table, no
 * task) or when it did not have its effect (the menu did not open, the box did not change).
 */
async function play(session: Session, name: InteractionName, touch: boolean): Promise<boolean> {
  switch (name) {
    case 'type': {
      if (!(await session.evaluate<boolean>(caretAt(LAST_PARAGRAPH)))) return false
      return typeWord(session)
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

/**
 * Opens the demo's Markdown panel (built on demand since 2026-12-04, option A of the maintainer):
 * arms a probe that records the click on its summary (the event's time) and the moment its content
 * replaces the loading state, then gives the summary's centre; null on a page without that panel.
 */
const MARKDOWN_PANEL = `(() => {
  const details = [...document.querySelectorAll('.outputs details')]
    .find((one) => one.querySelector('summary')?.textContent === 'Markdown')
  if (!details) return null
  details.scrollIntoView({ block: 'center' })
  const pre = details.querySelector('pre')
  const probe = { clicked: undefined, shown: undefined }
  Object.defineProperty(window, '__panel', { value: probe })
  details.addEventListener('click', (event) => { probe.clicked = event.timeStamp }, { capture: true, once: true })
  new MutationObserver((_, observer) => {
    if (pre.hasAttribute('aria-busy') || pre.textContent === '') return
    probe.shown = performance.now()
    observer.disconnect()
  }).observe(pre, { attributes: true, childList: true, characterData: true, subtree: true })
  const box = details.querySelector('summary').getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
})()`
/** The time from the click to the content, in ms, once shown; null after 10 s. */
const PANEL_SHOWN = `new Promise((done) => {
  const start = performance.now()
  const tick = () => {
    if (__panel.shown !== undefined && __panel.clicked !== undefined) done(__panel.shown - __panel.clicked)
    else if (performance.now() - start > 10000) done(null)
    else setTimeout(tick, 20)
  }
  tick()
})`

/** Clicks (or taps) the demo's Markdown summary; its time to content, or undefined. */
async function markdownPanel(
  session: Session,
  touch: boolean,
  problems: string[],
): Promise<number | undefined> {
  const at = await session.evaluate<{ x: number; y: number } | null>(MARKDOWN_PANEL)
  if (at === null) return undefined
  if (touch) {
    for (const params of touchEvents(at.x, at.y)) {
      await session.send('Input.dispatchTouchEvent', params)
    }
  } else {
    for (const params of clickEvents(at)) await session.send('Input.dispatchMouseEvent', params)
  }
  const shown = await session.evaluate<number | null>(PANEL_SHOWN)
  if (shown === null) problems.push('markdown panel: no content after 10 s')
  return shown ?? undefined
}

// ─── the attribution (beads belisama-bpg) ───────────────────────────────────────────────────────

/** The CPU profiler's sampling interval, in microseconds (V8's default is 1000). */
const SAMPLING = 100
/** The trace of the typing: the DevTools timeline (tasks, events, style, layout, paint) and V8. */
const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'v8.execute',
  'v8',
]

type ScriptCoverage = {
  readonly url: string
  readonly functions: readonly {
    readonly ranges: readonly { startOffset: number; endOffset: number; count: number }[]
  }[]
}
type Times = {
  readonly total: number
  readonly self: Record<string, number>
  readonly inclusiveByGroup: Record<string, number>
  readonly inclusiveByLabel: Record<string, number>
}
/**
 * One key of the typing on the main thread (trace): its time by category, its busy total, the
 * time of its microtasks (where ProseMirror reads the DOM change and dispatches), and its span
 * from the key down to the end of its last task (the frame included).
 */
type KeyCost = Breakdown & { busy: number; microtasks: number; span: number }
const KEY_COSTS = ['span', 'busy', 'microtasks', ...CATEGORIES] as const

function keyCost(events: readonly TraceEvent[]): KeyCost {
  const breakdown = traceBreakdown(events)
  return {
    ...breakdown,
    busy: CATEGORIES.reduce((sum, c) => sum + breakdown[c], 0),
    microtasks: inclusiveTime(events, 'RunMicrotasks'),
    span: spanOf(events),
  }
}

type AttributionRun = {
  /** --trace: the phases of the longest key, and the main thread's time by category. */
  phases?: Phases | undefined
  keys?: number
  heaviest?: KeyCost | undefined
  mean?: KeyCost
  /** --profile: the load, and the typing per key, in milliseconds. */
  load?: Times
  typing?: Times
  /** --coverage: the bytes of the page's bundle by package, and those that ran at load. */
  bytes?: ByteShare[]
  /** --coverage: the scripts loaded at start-up, each gzipped (level 9), added up. */
  gzip?: number
}

/** A served bundle with its unlinked source map (scripts/build-demo.ts, build-perf.ts). */
type Bundle = {
  readonly code: string
  readonly spans: readonly Span[]
  readonly lines: ReturnType<typeof decodeMappings>
  readonly sources: readonly string[]
  readonly text: (source: number) => readonly string[]
  readonly groupOf: (source: number) => string
}
const bundles = new Map<string, Bundle | undefined>()

function bundleFor(url: string): Bundle | undefined {
  const path = /^http:\/\/127\.0\.0\.1:\d+\/(.+\.js)$/.exec(url)?.[1]
  if (path === undefined) return undefined
  if (!bundles.has(path)) {
    let bundle: Bundle | undefined
    try {
      const code = readFileSync(resolve(ROOT, path), 'utf8')
      const map = JSON.parse(readFileSync(resolve(ROOT, `${path}.map`), 'utf8')) as {
        sources: string[]
        sourcesContent?: (string | null)[]
        mappings: string
      }
      const lines = decodeMappings(map.mappings)
      const texts = new Map<number, string[]>()
      bundle = {
        code,
        lines,
        spans: generatedSpans(code, lines),
        sources: map.sources,
        text: (source) => {
          if (!texts.has(source))
            texts.set(source, (map.sourcesContent?.[source] ?? '').split('\n'))
          return texts.get(source) as string[]
        },
        groupOf: (source) => packageOf(map.sources[source]),
      }
    } catch {
      bundle = undefined
    }
    bundles.set(path, bundle)
  }
  return bundles.get(path)
}

/** A profile node's group (package) and label (package, original line and its start). */
function describeFrame(node: CpuProfile['nodes'][number]): FrameInfo {
  const { functionName, url, lineNumber, columnNumber } = node.callFrame
  if (url === '') {
    const special = functionName.startsWith('(')
    return {
      group: special ? functionName : '(native)',
      label: special ? functionName : `(native) ${functionName || 'anonymous'}`,
    }
  }
  const bundle = bundleFor(url)
  const at = bundle && originalAt(bundle.lines, lineNumber, columnNumber)
  if (bundle === undefined) return { group: url, label: `${url}:${lineNumber + 1}` }
  // The bundle's own function (an IIFE), or an ES module's unmapped top level.
  if (at === undefined) return { group: '(bundle top level)', label: '(bundle top level)' }
  const group = bundle.groupOf(at.source)
  const line = (bundle.text(at.source)[at.line] ?? '').trim().slice(0, 60)
  return { group, label: `${group}:${at.line + 1} ${line}` }
}

/** The times as records, divided by `per` (the keys typed, for the typing). */
function timesOf(times: ProfileTimes, per = 1): Times {
  const record = (map: Map<string, number>) =>
    Object.fromEntries([...map].map(([key, ms]) => [key, ms / per]))
  return {
    total: times.total / per,
    self: record(times.self),
    inclusiveByGroup: record(times.inclusiveByGroup),
    inclusiveByLabel: record(times.inclusiveByLabel),
  }
}

const isKeyDown = (event: TraceEvent) =>
  event.name === 'EventDispatch' &&
  (event.args?.data as { type?: string } | undefined)?.type === 'keydown'

/** The trace events of the page while `act` runs. */
async function traced(
  browser: Browser,
  session: Session,
  sessionId: string,
  act: () => Promise<void>,
): Promise<TraceEvent[]> {
  const events: TraceEvent[] = []
  const stop = browser.on((event) => {
    if (event.sessionId === sessionId && event.method === 'Tracing.dataCollected') {
      events.push(...(event.params.value as TraceEvent[]))
    }
  })
  await session.send('Tracing.start', {
    traceConfig: { includedCategories: TRACE_CATEGORIES },
    transferMode: 'ReportEvents',
  })
  await act()
  const complete = browser.waitForEvent('Tracing.tracingComplete', { sessionId, timeout: 60_000 })
  await session.send('Tracing.end')
  await complete
  stop()
  return events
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
  /** The scripts loaded by the end of the load (the quiet window), before any interaction. */
  readonly jsTransferred: number
  readonly jsDecoded: number
  /** The demo's Markdown panel, from the click to its content (ms); undefined on other pages. */
  readonly markdownPanel: number | undefined
  readonly scriptDuration: number
  readonly taskDuration: number
  readonly settled: string
  /** The longest interaction of each scripted step; undefined when the step was not played. */
  readonly interactions: Partial<Record<InteractionName, number>>
  readonly problems: readonly string[]
  /** What an attribution run (--trace, --profile, --coverage) found. */
  readonly attribution?: AttributionRun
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

async function measure(url: string, profile: Profile, mode?: Attribution): Promise<Run> {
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
    const attribution: AttributionRun = {}
    if (mode === 'profile' || mode === 'coverage') await send('Profiler.enable')
    if (mode === 'profile') {
      await send('Profiler.setSamplingInterval', { interval: SAMPLING })
      await send('Profiler.start')
    } else if (mode === 'coverage') {
      await send('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
    }

    const loaded = browser.waitForEvent('Page.loadEventFired', { sessionId, timeout: 60_000 })
    const { errorText } = await send<{ errorText?: string }>('Page.navigate', { url })
    if (errorText !== undefined) throw new Error(`cannot open ${url}: ${errorText}`)
    await loaded
    const settled = await evaluate<string>(SETTLE)
    if (mode === 'profile') {
      const { profile: load } = await send<{ profile: CpuProfile }>('Profiler.stop')
      attribution.load = timesOf(profileTimes(load, describeFrame))
    } else if (mode === 'coverage') {
      const { result } = await send<{ result: ScriptCoverage[] }>('Profiler.takePreciseCoverage')
      // The demo's entry and its start-up chunk (ES modules with code splitting since 2026-12-04).
      attribution.bytes = mergeShares(
        result.flatMap((script) => {
          const bundle = bundleFor(script.url)
          if (bundle === undefined) return []
          attribution.gzip = (attribution.gzip ?? 0) + gzipSync(bundle.code, { level: 9 }).length
          const mask = executedMask(bundle.code.length, script.functions)
          return byteBreakdown(bundle.code, bundle.spans, (i) => bundle.groupOf(i), mask)
        }),
      )
    }
    const { metrics } = await send<{ metrics: { name: string; value: number }[] }>(
      'Performance.getMetrics',
    )
    const metric = (name: string) => metrics.find((m) => m.name === name)?.value ?? Number.NaN
    const navigation = await evaluate<Navigation>(
      "performance.getEntriesByType('navigation')[0].toJSON()",
    )
    const atLoad = await evaluate<Recorded>('__perf')
    const sum = (key: 'transferred' | 'decoded') =>
      [...scripts.values()].reduce((total, script) => total + script[key], 0)
    // At start-up: a script that an interaction loads later (the Markdown panel's) is not counted.
    const jsTransferred = sum('transferred')
    const jsDecoded = sum('decoded')

    const windows: { name: InteractionName; from: number; to: number }[] = []
    // An attribution run plays the typing only, instrumented, with the caret placed beforehand.
    for (const name of mode === 'trace' || mode === 'profile'
      ? (['type'] as const)
      : INTERACTIONS) {
      const instrumented = mode === 'trace' || mode === 'profile'
      if (instrumented && !(await evaluate<boolean>(caretAt(LAST_PARAGRAPH)))) {
        problems.push(`${name}: not played`)
        continue
      }
      const from = await evaluate<number>('performance.now()')
      let played = false
      if (mode === 'trace') {
        const events = await traced(browser, session, sessionId, async () => {
          played = await typeWord(session)
        })
        const segments = segmentsAt(events, mainThread(events), isKeyDown).map(keyCost)
        attribution.keys = segments.length
        attribution.heaviest = segments.reduce<KeyCost | undefined>(
          (a, b) => (a === undefined || b.busy > a.busy ? b : a),
          undefined,
        )
        attribution.mean = Object.fromEntries(
          KEY_COSTS.map((c) => [c, segments.reduce((sum, b) => sum + b[c], 0) / segments.length]),
        ) as KeyCost
      } else if (mode === 'profile') {
        await send('Profiler.start')
        played = await typeWord(session)
        const { profile: typing } = await send<{ profile: CpuProfile }>('Profiler.stop')
        attribution.typing = timesOf(profileTimes(typing, describeFrame), WORD.length)
      } else {
        played = await play(session, name, profile.touch)
      }
      const to = await evaluate<number>('performance.now()')
      if (played) windows.push({ name, from, to })
      else problems.push(`${name}: not played`)
    }
    await evaluate(`new Promise((done) => setTimeout(done, ${FLUSH}))`)
    const atEnd = await evaluate<Recorded>('__perf')
    // After the interactions' entries are read: the panel's click does not count in INP.
    const panel =
      mode === undefined ? await markdownPanel(session, profile.touch, problems) : undefined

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
      jsTransferred,
      jsDecoded,
      markdownPanel: panel,
      scriptDuration: metric('ScriptDuration') * 1000,
      taskDuration: metric('TaskDuration') * 1000,
      settled,
      interactions,
      problems,
      ...(mode === 'trace' && {
        attribution: {
          ...attribution,
          phases: interactionPhases(
            atEnd.events.filter((e) =>
              windows.some((w) => e.startTime >= w.from && e.startTime <= w.to),
            ),
          ).reduce<Phases | undefined>(
            (a, b) => (a === undefined || b.duration > a.duration ? b : a),
            undefined,
          ),
        },
      }),
      ...((mode === 'profile' || mode === 'coverage') && { attribution }),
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
    ['Page', 'Profile', 'INP', ...INTERACTIONS, 'Markdown panel'],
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
      formatSummary(
        of(runs, (r) => r.markdownPanel),
        formatMs,
      ),
    ]),
  )
}

// ─── the attribution report ─────────────────────────────────────────────────────────────────────

const attributed = (runs: readonly Run[], pick: (a: AttributionRun) => number | undefined) =>
  summarise(runs.map((r) => (r.attribution === undefined ? undefined : pick(r.attribution))))
const ms = (summary: Summary | undefined) => formatSummary(summary, formatTenths)
const formatTenths = (value: number) => `${value.toFixed(1)} ms`
/** A label inside a Markdown table cell. */
const cell = (text: string) => `\`${text.replaceAll('`', "'").replaceAll('|', '\\|')}\``

function traceReport(rows: readonly Row[]): string {
  const phases = markdownTable(
    ['Page', 'Profile', 'Longest key', 'Input delay', 'Processing', 'Presentation'],
    rows.map(({ page, profile, runs }) => [
      page,
      profile,
      ms(attributed(runs, (a) => a.phases?.duration)),
      ms(attributed(runs, (a) => a.phases?.inputDelay)),
      ms(attributed(runs, (a) => a.phases?.processing)),
      ms(attributed(runs, (a) => a.phases?.presentation)),
    ]),
  )
  const breakdown = (which: 'heaviest' | 'mean') =>
    markdownTable(
      ['Page', 'Profile', ...KEY_COSTS],
      rows.map(({ page, profile, runs }) => [
        page,
        profile,
        ...KEY_COSTS.map((c) => ms(attributed(runs, (a) => a[which]?.[c]))),
      ]),
    )
  return [
    '### Event Timing phases of the longest key\n',
    phases,
    '\n### Main thread, the heaviest key (trace, exclusive time by category)\n',
    breakdown('heaviest'),
    '\n### Main thread, mean per key\n',
    breakdown('mean'),
  ].join('\n')
}

/** The keys of the records, by decreasing median, the first `count`. */
function topKeys(
  runs: readonly Run[],
  pick: (a: AttributionRun) => Record<string, number> | undefined,
  count: number,
): string[] {
  const keys = new Set(
    runs.flatMap((r) => Object.keys((r.attribution && pick(r.attribution)) ?? {})),
  )
  const middle = (key: string) => attributed(runs, (a) => pick(a)?.[key] ?? 0)?.median ?? 0
  return [...keys].sort((a, b) => middle(b) - middle(a)).slice(0, count)
}

function profileReport(rows: readonly Row[]): string {
  return rows
    .map(({ page, profile, runs }) => {
      const groups = topKeys(runs, (a) => a.typing?.self, 14)
      const loadGroups = topKeys(runs, (a) => a.load?.self, 14)
      const value = (
        pick: (a: AttributionRun) => Record<string, number> | undefined,
        key: string,
      ) => ms(attributed(runs, (a) => pick(a)?.[key] ?? 0))
      return [
        `### ${page}, ${profile}: the typing, per key (CPU profile, ${SAMPLING} µs sampling)\n`,
        `Sampled per key, idle left out: ${ms(attributed(runs, (a) => (a.typing ? a.typing.total - (a.typing.self['(idle)'] ?? 0) : undefined)))}.\n`,
        markdownTable(
          ['Group', 'Self', 'On the stack'],
          groups.map((g) => [
            cell(g),
            value((a) => a.typing?.self, g),
            value((a) => a.typing?.inclusiveByGroup, g),
          ]),
        ),
        '',
        markdownTable(
          ['Function (original line)', 'On the stack'],
          topKeys(runs, (a) => a.typing?.inclusiveByLabel, 25).map((l) => [
            cell(l),
            value((a) => a.typing?.inclusiveByLabel, l),
          ]),
        ),
        `\n### ${page}, ${profile}: the load (CPU profile until the quiet window)\n`,
        `Sampled, idle left out: ${ms(attributed(runs, (a) => (a.load ? a.load.total - (a.load.self['(idle)'] ?? 0) : undefined)))}.\n`,
        markdownTable(
          ['Group', 'Self', 'On the stack'],
          loadGroups.map((g) => [
            cell(g),
            value((a) => a.load?.self, g),
            value((a) => a.load?.inclusiveByGroup, g),
          ]),
        ),
        '',
        markdownTable(
          ['Function (original line)', 'On the stack'],
          topKeys(runs, (a) => a.load?.inclusiveByLabel, 25).map((l) => [
            cell(l),
            value((a) => a.load?.inclusiveByLabel, l),
          ]),
        ),
      ].join('\n')
    })
    .join('\n\n')
}

function coverageReport(rows: readonly Row[]): string {
  return rows
    .map(({ page, profile, runs }) => {
      const shares = runs[0]?.attribution?.bytes ?? []
      const sum = (pick: (s: ByteShare) => number) => shares.reduce((t, s) => t + pick(s), 0)
      const percent = (part: number, whole: number) =>
        whole === 0 ? '—' : `${Math.round((100 * part) / whole)} %`
      const line = (name: string, s: Omit<ByteShare, 'group'>) => [
        name,
        formatBytes(s.bytes),
        formatBytes(s.gzipAlone),
        formatBytes(s.gzipMarginal),
        `${formatBytes(s.executed ?? 0)} (${percent(s.executed ?? 0, s.bytes)})`,
      ]
      return [
        `### ${page}, ${profile}: bytes by package and coverage at load\n`,
        markdownTable(
          ['Group', 'Minified', 'gzip alone', 'gzip marginal', 'Ran at load'],
          [
            ...shares.filter((s) => s.bytes >= 256).map((s) => line(cell(s.group), s)),
            line('all scripts at load', {
              bytes: sum((s) => s.bytes),
              gzipAlone: runs[0]?.attribution?.gzip ?? 0,
              gzipMarginal: sum((s) => s.gzipMarginal),
              executed: sum((s) => s.executed ?? 0),
            }),
          ],
        ),
      ].join('\n')
    })
    .join('\n\n')
}

async function attribute(
  options: ReturnType<typeof parseArguments>,
  origin: string,
): Promise<void> {
  for (const mode of options.attribution) {
    const rows: Row[] = []
    // Bytes and coverage do not depend on the run: one run is enough.
    const count = mode === 'coverage' ? 1 : options.runs
    for (const page of options.pages as PageName[]) {
      for (const profile of options.profiles) {
        const runs: Run[] = []
        for (let i = 0; i < count; i++) {
          const run = await measure(`${origin}/${PAGES[page]}`, PROFILES[profile], mode)
          runs.push(run)
          console.error(
            `perf --${mode}: ${page} ${profile} run ${i + 1}/${count}: INP ${formatLatency(run.inp)}${run.problems.length ? ` (${run.problems.join('; ')})` : ''}`,
          )
        }
        rows.push({ page, profile, runs })
      }
    }
    const title = {
      trace: 'Trace of the typing',
      profile: 'CPU profiles',
      coverage: 'Bytes and coverage',
    }
    console.log(`\n## ${title[mode]} (median, min–max of ${count} run(s))\n`)
    console.log(
      mode === 'trace'
        ? traceReport(rows)
        : mode === 'profile'
          ? profileReport(rows)
          : coverageReport(rows),
    )
    if (options.json) console.log(`\n${JSON.stringify(rows)}`)
  }
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2), Object.keys(PAGES))
  const { origin, server } = await serve(ROOT)
  if (options.attribution.length > 0) {
    try {
      await attribute(options, origin)
    } finally {
      server.close()
    }
    return
  }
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
