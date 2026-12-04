// SPDX-License-Identifier: CECILL-C
// The pure part of the load and interaction baseline (scripts/perf.ts, beads belisama-epe): the
// two emulated profiles, the statistics over runs, the Core Web Vitals computed from the raw
// performance entries a page recorded, the arguments, and the Markdown of the report. Tested on
// fixtures in scripts/test/perf.test.ts.

/** An emulated device and network, applied through CDP before each navigation. */
export type Profile = {
  /** Emulation.setCPUThrottlingRate: how many times slower the page's processor is. */
  readonly cpuSlowdown: number
  /** Network.emulateNetworkConditions: round-trip latency in ms, throughputs in bytes per second. */
  readonly latency: number
  readonly download: number
  readonly upload: number
  readonly viewport: {
    readonly width: number
    readonly height: number
    readonly deviceScaleFactor: number
    readonly mobile: boolean
  }
  readonly touch: boolean
}

const MEGABIT = (1024 * 1024) / 8
const KILOBIT = 1024 / 8

/**
 * `mobile` is Lighthouse's mobile setting (a slow 4G: 150 ms, 1.6 Mbit/s down, 750 kbit/s up, and
 * a 4× slower processor) on a 412 × 823 touch screen at 2.625 device pixels per CSS pixel;
 * `desktop` is Lighthouse's desktop one (40 ms, 10 Mbit/s, no slowdown) at 1350 × 940.
 */
export const PROFILES = {
  mobile: {
    cpuSlowdown: 4,
    latency: 150,
    download: 1.6 * MEGABIT,
    upload: 750 * KILOBIT,
    viewport: { width: 412, height: 823, deviceScaleFactor: 2.625, mobile: true },
    touch: true,
  },
  desktop: {
    cpuSlowdown: 1,
    latency: 40,
    download: 10 * MEGABIT,
    upload: 10 * MEGABIT,
    viewport: { width: 1350, height: 940, deviceScaleFactor: 1, mobile: false },
    touch: false,
  },
} as const satisfies Record<string, Profile>

export type ProfileName = keyof typeof PROFILES

export type Summary = {
  readonly median: number
  readonly min: number
  readonly max: number
  readonly n: number
}

/** The median of a non-empty list. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
}

/** Median, minimum and maximum of the values that exist; undefined if none does. */
export function summarise(values: readonly (number | undefined)[]): Summary | undefined {
  const present = values.filter((v): v is number => v !== undefined && !Number.isNaN(v))
  if (present.length === 0) return undefined
  return {
    median: median(present),
    min: Math.min(...present),
    max: Math.max(...present),
    n: present.length,
  }
}

export type LayoutShift = {
  readonly startTime: number
  readonly value: number
  readonly hadRecentInput: boolean
}

/**
 * Cumulative Layout Shift as Core Web Vitals defines it: the largest session window, a window
 * being shifts less than 1 s apart and spanning at most 5 s; a shift within 500 ms of an input
 * (`hadRecentInput`) is left out.
 */
export function cumulativeLayoutShift(shifts: readonly LayoutShift[]): number {
  let largest = 0
  let current = 0
  let first = Number.NEGATIVE_INFINITY
  let previous = Number.NEGATIVE_INFINITY
  for (const shift of [...shifts].sort((a, b) => a.startTime - b.startTime)) {
    if (shift.hadRecentInput) continue
    if (shift.startTime - previous < 1000 && shift.startTime - first < 5000) {
      current += shift.value
    } else {
      current = shift.value
      first = shift.startTime
    }
    previous = shift.startTime
    largest = Math.max(largest, current)
  }
  return largest
}

export type LongTask = { readonly startTime: number; readonly duration: number }

const QUIET_WINDOW = 5000
const BLOCKING_THRESHOLD = 50

/**
 * An approximation of Time to Interactive: from FCP, the end of the last long task before the
 * first 5 s without one (Lighthouse also requires at most two requests in flight, which these
 * pages, loaded once, meet); never before DOMContentLoaded.
 */
export function interactiveTime(
  tasks: readonly LongTask[],
  fcp: number,
  domContentLoaded: number,
): number {
  let cursor = fcp
  const after = tasks
    .filter((task) => task.startTime + task.duration > fcp)
    .sort((a, b) => a.startTime - b.startTime)
  for (const task of after) {
    if (task.startTime - cursor >= QUIET_WINDOW) break
    cursor = Math.max(cursor, task.startTime + task.duration)
  }
  return Math.max(cursor, domContentLoaded)
}

/**
 * Total Blocking Time: for each long task, the part between FCP and interactivity, minus 50 ms,
 * summed (Lighthouse clips a task that straddles FCP the same way).
 */
export function totalBlockingTime(tasks: readonly LongTask[], fcp: number, tti: number): number {
  let total = 0
  for (const task of tasks) {
    const start = Math.max(task.startTime, fcp)
    const end = Math.min(task.startTime + task.duration, tti)
    total += Math.max(0, end - start - BLOCKING_THRESHOLD)
  }
  return total
}

export type EventEntry = {
  readonly name: string
  readonly interactionId: number
  readonly duration: number
  readonly startTime: number
}

export type Interaction = {
  readonly id: number
  readonly startTime: number
  readonly duration: number
}

/** One latency per interaction: its longest Event Timing entry; entries of no interaction are left out. */
export function interactionLatencies(entries: readonly EventEntry[]): Interaction[] {
  const byId = new Map<number, Interaction>()
  for (const entry of entries) {
    if (entry.interactionId === 0) continue
    const known = byId.get(entry.interactionId)
    byId.set(entry.interactionId, {
      id: entry.interactionId,
      startTime: Math.min(known?.startTime ?? entry.startTime, entry.startTime),
      duration: Math.max(known?.duration ?? 0, entry.duration),
    })
  }
  return [...byId.values()].sort((a, b) => a.startTime - b.startTime)
}

/**
 * Interaction to Next Paint: the longest interaction, skipping one of the longest per 50
 * interactions; 0 when none reached the Event Timing threshold of 16 ms.
 */
export function interactionToNextPaint(latencies: readonly number[]): number {
  if (latencies.length === 0) return 0
  const sorted = [...latencies].sort((a, b) => b - a)
  return sorted[Math.min(sorted.length - 1, Math.floor(latencies.length / 50))] as number
}

/** Milliseconds below a second, seconds above. */
export function formatMs(value: number): string {
  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} s`
}

/** An interaction's latency: 0 means none of its entries reached the Event Timing threshold. */
export const formatLatency = (value: number): string => (value === 0 ? '< 16 ms' : formatMs(value))

export function formatBytes(value: number): string {
  return value < 1024 ? `${Math.round(value)} B` : `${(value / 1024).toFixed(1)} KiB`
}

/** A unitless value, such as a layout shift score. */
export const formatScore = (value: number): string => value.toFixed(3)

/** `median (min–max)`, the unit written once when both ends share it; `—` without a value. */
export function formatSummary(
  summary: Summary | undefined,
  format: (value: number) => string,
): string {
  if (summary === undefined) return '—'
  const middle = format(summary.median)
  const low = format(summary.min)
  const high = format(summary.max)
  if (low === high) return middle
  const unit = (text: string) => /\s(\S+)$/.exec(text)?.[1]
  const shared = !low.startsWith('<') && unit(low) !== undefined && unit(low) === unit(high)
  return `${middle} (${shared ? low.replace(/\s\S+$/, '') : low}–${high})`
}

export function markdownTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`
  return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n')
}

export type Arguments = {
  readonly runs: number
  readonly pages: readonly string[]
  readonly profiles: readonly ProfileName[]
  readonly json: boolean
  /** The attribution runs asked for, in this order (beads belisama-bpg). */
  readonly attribution: readonly Attribution[]
}

/**
 * `--trace`: a Chromium trace and the Event Timing phases of the typing; `--profile`: CPU profiles
 * of the load and of the typing; `--coverage`: the bytes by package and how many ran at load.
 */
export const ATTRIBUTIONS = ['trace', 'profile', 'coverage'] as const
export type Attribution = (typeof ATTRIBUTIONS)[number]

/**
 * `--runs N`, `--pages a,b`, `--profiles mobile,desktop` (also as `--name=value`), `--json`, and
 * the attribution flags `--trace`, `--profile` and `--coverage`.
 */
export function parseArguments(argv: readonly string[], pages: readonly string[]): Arguments {
  let runs = 5
  let chosen: readonly string[] = pages
  let profiles: readonly ProfileName[] = ['mobile', 'desktop']
  let json = false
  const asked = new Set<string>()
  const list = (value: string | undefined) => (value ?? '').split(',').filter(Boolean)
  for (let i = 0; i < argv.length; i++) {
    const [name, inline] = (argv[i] as string).split('=', 2) as [string, string | undefined]
    const value = () => inline ?? argv[++i]
    if (name === '--runs') {
      runs = Number(value())
      if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs takes a whole number ≥ 1')
    } else if (name === '--pages') {
      chosen = list(value())
      for (const page of chosen) {
        if (!pages.includes(page)) throw new Error(`unknown page "${page}" (${pages.join(', ')})`)
      }
    } else if (name === '--profiles') {
      const names = list(value())
      for (const profile of names) {
        if (!(profile in PROFILES)) throw new Error(`unknown profile "${profile}"`)
      }
      profiles = names as ProfileName[]
    } else if (name === '--json') {
      json = true
    } else if (ATTRIBUTIONS.some((flag) => name === `--${flag}`)) {
      asked.add(name.slice(2))
    } else {
      throw new Error(`unknown option "${name}"`)
    }
  }
  return {
    runs,
    pages: chosen,
    profiles,
    json,
    attribution: ATTRIBUTIONS.filter((a) => asked.has(a)),
  }
}
