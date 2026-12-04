// SPDX-License-Identifier: CECILL-C
// The pure part of the cost attribution (beads belisama-bpg; docs/reports/performance.md,
// "Attribution"), used by scripts/perf.ts with --trace, --profile and --coverage: a source-map
// decoder (the bundles are minified, their names mangled), the bytes of a bundle by package (raw,
// gzip alone, gzip marginal, executed at load), the executed mask of V8 block coverage, the self
// and inclusive times of a CPU profile, the exclusive time of a Chromium trace by category, and
// the phases of an interaction from its Event Timing entries. Tested on fixtures in
// scripts/test/attribution.test.ts; only node:zlib, so that it runs under Node and Bun.
import { gzipSync } from 'node:zlib'

// ─── source maps ────────────────────────────────────────────────────────────────────────────────

/** A decoded segment: [generated column] or [generated column, source, line, column] (0-based). */
export type Segment = readonly [number] | readonly [number, number, number, number]

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** The `mappings` of a source map (version 3), one array of segments per generated line. */
export function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = []
  let line: Segment[] = []
  let source = 0
  let original = 0
  let column = 0
  let fields: number[] = []
  let value = 0
  let shift = 0
  const flush = () => {
    if (fields.length === 0) return
    const generated = (line.length === 0 ? 0 : (line.at(-1) as Segment)[0]) + (fields[0] as number)
    if (fields.length >= 4) {
      source += fields[1] as number
      original += fields[2] as number
      column += fields[3] as number
      line.push([generated, source, original, column])
    } else {
      line.push([generated])
    }
    fields = []
  }
  for (const char of mappings) {
    if (char === ',' || char === ';') {
      flush()
      if (char === ';') {
        lines.push(line)
        line = []
      }
      continue
    }
    const digit = BASE64.indexOf(char)
    if (digit < 0) throw new Error(`mappings: "${char}" is not Base64`)
    value += (digit & 31) << shift
    if (digit & 32) {
      shift += 5
      continue
    }
    fields.push(value & 1 ? -(value >>> 1) : value >>> 1)
    value = 0
    shift = 0
  }
  flush()
  lines.push(line)
  return lines
}

/** A run of generated code, as UTF-16 offsets, from one source (−1: none). */
export type Span = { readonly start: number; readonly end: number; readonly source: number }

/** Cuts the generated code into spans; adjacent spans of one source are merged. */
export function generatedSpans(code: string, lines: readonly (readonly Segment[])[]): Span[] {
  const spans: Span[] = []
  const push = (start: number, end: number, source: number) => {
    if (end <= start) return
    const last = spans.at(-1)
    if (last !== undefined && last.source === source && last.end === start) {
      spans[spans.length - 1] = { start: last.start, end, source }
    } else {
      spans.push({ start, end, source })
    }
  }
  let offset = 0
  for (const [index, segments] of lines.entries()) {
    const newline = code.indexOf('\n', offset)
    const end = newline < 0 || index === lines.length - 1 ? code.length : newline + 1
    let at = offset
    let source = -1
    for (const segment of segments) {
      push(at, offset + segment[0], source)
      at = offset + segment[0]
      source = segment.length === 4 ? segment[1] : -1
    }
    push(at, end, source)
    offset = end
    if (offset >= code.length) break
  }
  return spans
}

/** The original position of a generated line and column (0-based), from its segment. */
export function originalAt(
  lines: readonly (readonly Segment[])[],
  line: number,
  column: number,
): { source: number; line: number; column: number } | undefined {
  let found: Segment | undefined
  for (const segment of lines[line] ?? []) {
    if (segment[0] > column) break
    found = segment
  }
  return found?.length === 4 ? { source: found[1], line: found[2], column: found[3] } : undefined
}

/** A dependency by its package name, belisama by package and module, anything else by path. */
export function packageOf(source: string | undefined): string {
  if (source === undefined) return '(unmapped)'
  const dependency = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source)
  if (dependency !== null) return dependency[1] as string
  const own = /packages\/([^/]+)\/(?:dist|src)\/(.+)\.[jt]s$/.exec(source)
  if (own !== null) return `${own[1]}/${own[2]}`
  return source.replace(/^(\.\.\/)+/, '').replace(/\.[jt]s$/, '')
}

// ─── bytes and coverage ─────────────────────────────────────────────────────────────────────────

export type CoverageRange = {
  readonly startOffset: number
  readonly endOffset: number
  readonly count: number
}

/** 1 for each UTF-16 offset that ran, 0 otherwise: the innermost (shortest) range decides. */
export function executedMask(
  length: number,
  functions: readonly { readonly ranges: readonly CoverageRange[] }[],
): Uint8Array {
  const mask = new Uint8Array(length)
  const ranges = functions
    .flatMap((f) => f.ranges)
    .sort((a, b) => b.endOffset - b.startOffset - (a.endOffset - a.startOffset))
  for (const range of ranges) {
    mask.fill(range.count > 0 ? 1 : 0, range.startOffset, Math.min(range.endOffset, length))
  }
  return mask
}

export type ByteShare = {
  readonly group: string
  /** UTF-8 bytes of the minified code. */
  readonly bytes: number
  /** The group's code gzipped on its own (level 9): an upper bound of its compressed cost. */
  readonly gzipAlone: number
  /** gzip(bundle) − gzip(bundle without the group): what removing it would save. */
  readonly gzipMarginal: number
  /** UTF-8 bytes that ran, when a coverage mask is given. */
  readonly executed?: number
}

const gzip = (text: string) => gzipSync(text, { level: 9 }).length
const utf8 = (text: string) => Buffer.byteLength(text, 'utf8')

/**
 * The shares of several scripts (the demo's entry and its chunks, since 2026-12-04) by group, a
 * group found in several scripts added up, the largest first. The sums of gzip alone and marginal
 * are per script: an approximation of the group's cost across scripts.
 */
export function mergeShares(shares: readonly ByteShare[]): ByteShare[] {
  const merged = new Map<string, ByteShare>()
  for (const share of shares) {
    const seen = merged.get(share.group)
    if (seen === undefined) {
      merged.set(share.group, share)
      continue
    }
    const executed =
      seen.executed === undefined && share.executed === undefined
        ? undefined
        : (seen.executed ?? 0) + (share.executed ?? 0)
    merged.set(share.group, {
      group: share.group,
      bytes: seen.bytes + share.bytes,
      gzipAlone: seen.gzipAlone + share.gzipAlone,
      gzipMarginal: seen.gzipMarginal + share.gzipMarginal,
      ...(executed !== undefined && { executed }),
    })
  }
  return [...merged.values()].sort((a, b) => b.bytes - a.bytes)
}

/** The bundle's bytes by group (largest first), with gzip alone and marginal, and executed bytes. */
export function byteBreakdown(
  code: string,
  spans: readonly Span[],
  groupOf: (source: number) => string,
  executed?: Uint8Array,
): ByteShare[] {
  const groups = new Map<string, Span[]>()
  for (const span of spans) {
    const group = groupOf(span.source)
    groups.set(group, [...(groups.get(group) ?? []), span])
  }
  const whole = gzip(code)
  const shares = [...groups].map(([group, own]): ByteShare => {
    const text = own.map((s) => code.slice(s.start, s.end)).join('')
    const others = spans
      .filter((s) => groupOf(s.source) !== group)
      .map((s) => code.slice(s.start, s.end))
      .join('')
    let ran = 0
    if (executed !== undefined) {
      for (const span of own) {
        let start = -1
        for (let i = span.start; i <= span.end; i++) {
          const on = i < span.end && executed[i] === 1
          if (on && start < 0) start = i
          if (!on && start >= 0) {
            ran += utf8(code.slice(start, i))
            start = -1
          }
        }
      }
    }
    return {
      group,
      bytes: utf8(text),
      gzipAlone: gzip(text),
      gzipMarginal: whole - gzip(others),
      ...(executed !== undefined && { executed: ran }),
    }
  })
  return shares.sort((a, b) => b.bytes - a.bytes)
}

// ─── CPU profiles ───────────────────────────────────────────────────────────────────────────────

export type CallFrame = {
  readonly functionName: string
  readonly url: string
  readonly lineNumber: number
  readonly columnNumber: number
}
/** The Profiler domain's profile: times in microseconds of the trace clock. */
export type CpuProfile = {
  readonly nodes: readonly {
    readonly id: number
    readonly callFrame: CallFrame
    readonly children?: readonly number[]
  }[]
  readonly startTime: number
  readonly endTime: number
  readonly samples: readonly number[]
  readonly timeDeltas: readonly number[]
}
export type FrameInfo = { readonly group: string; readonly label: string }
export type ProfileTimes = {
  /** Milliseconds sampled, root excluded. */
  readonly total: number
  /** Self time by group of the sampled frame. */
  readonly self: Map<string, number>
  /** Time with the group on the stack, counted once per sample. */
  readonly inclusiveByGroup: Map<string, number>
  /** Time with the function on the stack, counted once per sample. */
  readonly inclusiveByLabel: Map<string, number>
}

/**
 * Self and inclusive times, in milliseconds; a sample lasts until the next one. `window` keeps the
 * samples taken inside it, in microseconds of the profile's clock.
 */
export function profileTimes(
  profile: CpuProfile,
  describe: (node: CpuProfile['nodes'][number]) => FrameInfo,
  window?: { readonly from: number; readonly to: number },
): ProfileTimes {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]))
  const parent = new Map<number, number>()
  for (const node of profile.nodes)
    for (const child of node.children ?? []) parent.set(child, node.id)
  const info = new Map(profile.nodes.map((node) => [node.id, describe(node)]))
  const times: ProfileTimes = {
    total: 0,
    self: new Map(),
    inclusiveByGroup: new Map(),
    inclusiveByLabel: new Map(),
  }
  const add = (map: Map<string, number>, key: string, ms: number) =>
    map.set(key, (map.get(key) ?? 0) + ms)
  let total = 0
  let at = profile.startTime
  for (const [i, id] of profile.samples.entries()) {
    at += profile.timeDeltas[i] ?? 0
    const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000
    if (window !== undefined && (at < window.from || at > window.to)) continue
    const leaf = byId.get(id)
    if (leaf === undefined || !parent.has(id)) continue
    total += ms
    add(times.self, (info.get(id) as FrameInfo).group, ms)
    const groups = new Set<string>()
    const labels = new Set<string>()
    for (let node: number | undefined = id; node !== undefined && parent.has(node); ) {
      const frame = info.get(node) as FrameInfo
      groups.add(frame.group)
      labels.add(frame.label)
      node = parent.get(node)
    }
    for (const group of groups) add(times.inclusiveByGroup, group, ms)
    for (const label of labels) add(times.inclusiveByLabel, label, ms)
  }
  return { ...times, total }
}

// ─── traces ─────────────────────────────────────────────────────────────────────────────────────

/** A Chromium trace event (Trace Event Format); times in microseconds. */
export type TraceEvent = {
  readonly name: string
  readonly ph: string
  readonly ts: number
  readonly dur?: number
  readonly pid: number
  readonly tid: number
  readonly args?: Record<string, unknown>
}
export type Thread = { readonly pid: number; readonly tid: number }

/** The renderer main thread (`CrRendererMain`) that has the most events. */
export function mainThread(events: readonly TraceEvent[]): Thread | undefined {
  const mains = events.filter(
    (e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain',
  )
  const count = (t: Thread) => events.filter((e) => e.pid === t.pid && e.tid === t.tid).length
  return mains.map((e) => ({ pid: e.pid, tid: e.tid })).sort((a, b) => count(b) - count(a))[0]
}

export const CATEGORIES = ['script', 'style', 'layout', 'paint', 'gc', 'other'] as const
export type Category = (typeof CATEGORIES)[number]
export type Breakdown = Record<Category, number>

const SCRIPT = new Set([
  'EventDispatch',
  'FunctionCall',
  'TimerFire',
  'FireAnimationFrame',
  'FireIdleCallback',
  'RunMicrotasks',
  'EvaluateScript',
  'CompileScript',
  'CompileCode',
  'OptimizeCode',
  'XHRReadyStateChange',
])
const STYLE = new Set(['UpdateLayoutTree', 'RecalculateStyles', 'ParseAuthorStyleSheet'])
const LAYOUT = new Set(['Layout', 'UpdateLayout'])
const PAINT = new Set([
  'PrePaint',
  'Paint',
  'PaintImage',
  'Layerize',
  'UpdateLayer',
  'UpdateLayerTree',
  'Commit',
  'CompositeLayers',
  'RasterTask',
  'Decode Image',
])

/** The category of a main-thread trace event, by name. */
export function traceCategory(name: string): Category {
  if (/GC|garbage/i.test(name)) return 'gc'
  if (SCRIPT.has(name) || /^v8\./i.test(name)) return 'script'
  if (STYLE.has(name)) return 'style'
  if (LAYOUT.has(name)) return 'layout'
  if (PAINT.has(name)) return 'paint'
  return 'other'
}

type Complete = TraceEvent & { readonly dur: number }

/** The complete events of one thread, begin and end events paired, in start order. */
function completeEvents(events: readonly TraceEvent[], thread: Thread): Complete[] {
  const open: TraceEvent[] = []
  const complete: Complete[] = []
  for (const e of events) {
    if (e.pid !== thread.pid || e.tid !== thread.tid) continue
    if (e.ph === 'X' && e.dur !== undefined) complete.push(e as Complete)
    else if (e.ph === 'B') open.push(e)
    else if (e.ph === 'E') {
      const index = open.findLastIndex((b) => b.name === e.name)
      const begin = open.splice(index < 0 ? open.length : index, 1)[0]
      if (begin !== undefined) complete.push({ ...begin, ph: 'X', dur: e.ts - begin.ts })
    }
  }
  return complete.sort((a, b) => a.ts - b.ts || b.dur - a.dur)
}

/**
 * The complete events of `thread`, cut into segments: each starts with the top-level task that
 * contains an event for which `isStart` holds, and runs until the next one; the events before the
 * first start are left out.
 */
export function segmentsAt(
  events: readonly TraceEvent[],
  thread: Thread | undefined,
  isStart: (event: TraceEvent) => boolean,
): TraceEvent[][] {
  if (thread === undefined) return []
  const segments: TraceEvent[][] = []
  let current: TraceEvent[] = []
  let top = 0
  let topEnd = Number.NEGATIVE_INFINITY
  for (const e of completeEvents(events, thread)) {
    if (e.ts >= topEnd) {
      top = current.length
      topEnd = e.ts + e.dur
    }
    current.push(e)
    if (isStart(e)) {
      const moved = current.splice(top)
      if (segments.length > 0) segments[segments.length - 1] = current
      segments.push(moved)
      current = moved
      top = 0
    }
  }
  return segments
}

/** Exclusive time by category, in milliseconds, of complete events of one thread. */
export function traceBreakdown(events: readonly TraceEvent[]): Breakdown {
  const breakdown: Breakdown = { script: 0, style: 0, layout: 0, paint: 0, gc: 0, other: 0 }
  const ordered = completeEvents(events, events[0] ?? { pid: 0, tid: 0 })
  const stack: { end: number; category: Category; self: number }[] = []
  const close = (until: number) => {
    while (stack.length > 0 && (stack.at(-1) as { end: number }).end <= until) {
      const done = stack.pop() as { category: Category; self: number }
      breakdown[done.category] += done.self / 1000
    }
  }
  for (const e of ordered) {
    close(e.ts)
    const top = stack.at(-1)
    const end = e.ts + e.dur
    if (top !== undefined) top.self -= Math.min(end, top.end) - e.ts
    stack.push({ end, category: traceCategory(e.name), self: e.dur })
  }
  close(Number.POSITIVE_INFINITY)
  return breakdown
}

/** The inclusive time, in milliseconds, of the events named `name` not nested in one another. */
export function inclusiveTime(events: readonly TraceEvent[], name: string): number {
  let total = 0
  let end = Number.NEGATIVE_INFINITY
  for (const e of completeEvents(events, events[0] ?? { pid: 0, tid: 0 })) {
    if (e.name !== name || e.ts < end) continue
    total += e.dur
    end = e.ts + e.dur
  }
  return total / 1000
}

/** From the start of the first event to the end of the last, in milliseconds. */
export function spanOf(events: readonly TraceEvent[]): number {
  const complete = completeEvents(events, events[0] ?? { pid: 0, tid: 0 })
  if (complete.length === 0) return 0
  const start = Math.min(...complete.map((e) => e.ts))
  return (Math.max(...complete.map((e) => e.ts + e.dur)) - start) / 1000
}

// ─── Event Timing ───────────────────────────────────────────────────────────────────────────────

export type TimedEventEntry = {
  readonly name: string
  readonly interactionId: number
  readonly startTime: number
  readonly duration: number
  readonly processingStart: number
  readonly processingEnd: number
}
export type Phases = {
  readonly id: number
  readonly startTime: number
  readonly duration: number
  /** From the input to the first handler. */
  readonly inputDelay: number
  /** From the first handler to the end of the last, in the interaction's frame. */
  readonly processing: number
  /** From the end of the handlers to the next paint. */
  readonly presentation: number
}

/**
 * The phases of each interaction, as web-vitals' attribution build splits them: the frame is that
 * of the interaction's longest entry, and the entries that end in it (within 8 ms, the API's
 * rounding) give the processing.
 */
export function interactionPhases(entries: readonly TimedEventEntry[]): Phases[] {
  const byId = new Map<number, TimedEventEntry[]>()
  for (const e of entries) {
    if (e.interactionId !== 0) byId.set(e.interactionId, [...(byId.get(e.interactionId) ?? []), e])
  }
  return [...byId]
    .map(([id, all]) => {
      const longest = all.reduce((a, b) => (b.duration > a.duration ? b : a))
      const end = longest.startTime + longest.duration
      const frame = all.filter((e) => Math.abs(e.startTime + e.duration - end) <= 8)
      const start = Math.min(...frame.map((e) => e.startTime))
      const first = Math.min(...frame.map((e) => e.processingStart))
      const last = Math.max(...frame.map((e) => e.processingEnd))
      return {
        id,
        startTime: start,
        duration: longest.duration,
        inputDelay: first - start,
        processing: last - first,
        presentation: Math.max(0, end - last),
      }
    })
    .sort((a, b) => a.startTime - b.startTime)
}
