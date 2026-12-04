// SPDX-License-Identifier: CECILL-C
// The pure part of the load and interaction baseline (scripts/perf.ts, beads belisama-epe): the
// statistics, the Core Web Vitals computed from raw performance entries, the arguments and the
// report's Markdown. Deterministic fixtures; no browser.
import { describe, expect, it } from 'vitest'
import {
  cumulativeLayoutShift,
  formatBytes,
  formatLatency,
  formatMs,
  formatSummary,
  interactionLatencies,
  interactionToNextPaint,
  interactiveTime,
  markdownTable,
  median,
  PROFILES,
  parseArguments,
  summarise,
  totalBlockingTime,
} from '../lib/perf.ts'

describe('median and summarise', () => {
  it('takes the middle value, or the mean of the two middle values', () => {
    expect(median([5, 1, 3])).toBe(3)
    expect(median([4, 1, 3, 2])).toBe(2.5)
  })

  it('summarises the median, minimum, maximum and count, leaving out missing values', () => {
    expect(summarise([30, 10, undefined, 20, Number.NaN])).toEqual({
      median: 20,
      min: 10,
      max: 30,
      n: 3,
    })
  })

  it('has no summary without a value', () => {
    expect(summarise([])).toBeUndefined()
    expect(summarise([undefined])).toBeUndefined()
  })
})

describe('cumulativeLayoutShift', () => {
  it('is the largest session window: shifts less than 1 s apart, within 5 s', () => {
    const shifts = [
      { startTime: 100, value: 0.05, hadRecentInput: false },
      { startTime: 900, value: 0.05, hadRecentInput: false },
      // more than 1 s after the previous shift: a new window
      { startTime: 2500, value: 0.08, hadRecentInput: false },
    ]
    expect(cumulativeLayoutShift(shifts)).toBeCloseTo(0.1)
  })

  it('closes a window after 5 s even if the shifts keep coming', () => {
    const shifts = Array.from({ length: 12 }, (_, i) => ({
      startTime: i * 900,
      value: 0.01,
      hadRecentInput: false,
    }))
    // 0, 900, ..., 4500 fit in the first 5 s window (6 shifts); 5400 starts the next one.
    expect(cumulativeLayoutShift(shifts)).toBeCloseTo(0.06)
  })

  it('leaves out the shifts that follow an input', () => {
    const shifts = [
      { startTime: 100, value: 0.3, hadRecentInput: true },
      { startTime: 200, value: 0.02, hadRecentInput: false },
    ]
    expect(cumulativeLayoutShift(shifts)).toBeCloseTo(0.02)
  })

  it('is 0 without a shift', () => {
    expect(cumulativeLayoutShift([])).toBe(0)
  })
})

describe('interactiveTime and totalBlockingTime', () => {
  const tasks = [
    { startTime: 50, duration: 200 }, // straddles FCP at 100
    { startTime: 400, duration: 120 },
    { startTime: 1000, duration: 60 },
    // after a quiet window of 5 s: not before interactivity
    { startTime: 7000, duration: 300 },
  ]

  it('is the end of the last long task before the first 5 s quiet window after FCP', () => {
    expect(interactiveTime(tasks, 100, 0)).toBe(1060)
  })

  it('is FCP, or DOMContentLoaded if later, without a long task', () => {
    expect(interactiveTime([], 100, 0)).toBe(100)
    expect(interactiveTime([], 100, 300)).toBe(300)
  })

  it('sums the part of each long task over 50 ms between FCP and interactivity', () => {
    // 250 - 100 = 150 after FCP → 100; 120 → 70; 60 → 10; the task at 7000 is after TTI.
    expect(totalBlockingTime(tasks, 100, 1060)).toBe(180)
  })

  it('is 0 without a long task', () => {
    expect(totalBlockingTime([], 100, 100)).toBe(0)
  })
})

describe('interactions', () => {
  const entries = [
    { name: 'keydown', interactionId: 7, duration: 24, startTime: 10 },
    { name: 'keyup', interactionId: 7, duration: 40, startTime: 30 },
    { name: 'pointerover', interactionId: 0, duration: 200, startTime: 50 },
    { name: 'click', interactionId: 9, duration: 56, startTime: 400 },
  ]

  it('takes the longest entry of each interaction, and leaves out entries of no interaction', () => {
    expect(interactionLatencies(entries)).toEqual([
      { id: 7, startTime: 10, duration: 40 },
      { id: 9, startTime: 400, duration: 56 },
    ])
  })

  it('INP is the longest interaction under 50 interactions, then skips one per 50', () => {
    expect(interactionToNextPaint([40, 56, 16])).toBe(56)
    const many = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(interactionToNextPaint(many)).toBe(98)
  })

  it('INP is 0 when no interaction lasted 16 ms (the Event Timing threshold)', () => {
    expect(interactionToNextPaint([])).toBe(0)
  })
})

describe('formatting', () => {
  it('writes milliseconds, seconds, bytes and shifts readably', () => {
    expect(formatMs(12.4)).toBe('12 ms')
    expect(formatMs(1234)).toBe('1.23 s')
    expect(formatMs(0)).toBe('0 ms')
    // An interaction faster than 16 ms leaves no Event Timing entry.
    expect(formatLatency(0)).toBe('< 16 ms')
    expect(formatLatency(24)).toBe('24 ms')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(45_678)).toBe('44.6 KiB')
  })

  it('writes a summary as its median and its range', () => {
    expect(formatSummary({ median: 1500, min: 1400, max: 1700, n: 5 }, formatMs)).toBe(
      '1.50 s (1.40–1.70 s)',
    )
    expect(formatSummary({ median: 30, min: 30, max: 30, n: 5 }, formatMs)).toBe('30 ms')
    expect(formatSummary({ median: 0, min: 0, max: 24, n: 5 }, formatLatency)).toBe(
      '< 16 ms (< 16 ms–24 ms)',
    )
    expect(formatSummary(undefined, formatMs)).toBe('—')
  })

  it('writes a Markdown table', () => {
    expect(
      markdownTable(
        ['Page', 'LCP'],
        [
          ['core', '1.2 s'],
          ['demo', '2 s'],
        ],
      ),
    ).toBe(['| Page | LCP |', '| --- | --- |', '| core | 1.2 s |', '| demo | 2 s |'].join('\n'))
  })
})

describe('profiles and arguments', () => {
  it('mobile is a slow 4G with a 4× slower processor on a 412 × 823 touch screen', () => {
    expect(PROFILES.mobile).toMatchObject({
      cpuSlowdown: 4,
      latency: 150,
      download: (1.6 * 1024 * 1024) / 8,
      upload: (750 * 1024) / 8,
      viewport: { width: 412, height: 823, deviceScaleFactor: 2.625, mobile: true },
      touch: true,
    })
    expect(PROFILES.desktop).toMatchObject({
      cpuSlowdown: 1,
      latency: 40,
      download: (10 * 1024 * 1024) / 8,
      viewport: { width: 1350, height: 940, deviceScaleFactor: 1, mobile: false },
      touch: false,
    })
  })

  it('runs 5 times every page in both profiles by default', () => {
    expect(parseArguments([], ['demo', 'core'])).toEqual({
      runs: 5,
      pages: ['demo', 'core'],
      profiles: ['mobile', 'desktop'],
      json: false,
      attribution: [],
    })
  })

  it('reads --runs, --pages, --profiles and --json', () => {
    expect(
      parseArguments(
        ['--runs', '3', '--pages', 'core', '--profiles=desktop', '--json'],
        ['demo', 'core'],
      ),
    ).toEqual({ runs: 3, pages: ['core'], profiles: ['desktop'], json: true, attribution: [] })
  })

  it('reads the attribution flags --trace, --profile and --coverage (beads belisama-bpg)', () => {
    expect(parseArguments(['--coverage', '--trace', '--profile'], ['demo']).attribution).toEqual([
      'trace',
      'profile',
      'coverage',
    ])
  })

  it('refuses an unknown page, profile or option, and a run count below 1', () => {
    expect(() => parseArguments(['--pages', 'nope'], ['demo'])).toThrow('unknown page "nope"')
    expect(() => parseArguments(['--profiles', 'tv'], ['demo'])).toThrow('unknown profile "tv"')
    expect(() => parseArguments(['--fast'], ['demo'])).toThrow('unknown option "--fast"')
    expect(() => parseArguments(['--runs', '0'], ['demo'])).toThrow('--runs')
  })
})
