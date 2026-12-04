// SPDX-License-Identifier: CECILL-C
// The pure part of the cost attribution (scripts/perf.ts --trace, --profile and --coverage; beads
// belisama-bpg): source maps, bytes by package, coverage, CPU profiles, traces and Event Timing
// phases. Deterministic fixtures; no browser.
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  byteBreakdown,
  type CpuProfile,
  decodeMappings,
  executedMask,
  generatedSpans,
  inclusiveTime,
  interactionPhases,
  mainThread,
  mergeShares,
  originalAt,
  packageOf,
  profileTimes,
  segmentsAt,
  spanOf,
  traceBreakdown,
  traceCategory,
} from '../lib/attribution.ts'

describe('decodeMappings', () => {
  it('decodes Base64 VLQ segments, relative to the previous ones, line by line', () => {
    // AAAA: [0, 0, 0, 0]; IAAI: column +4, source col +4; ;: next line, column back to 0;
    // ACCD: source +1, line +1, column −1 (from 4 to 3); gBAAA: column 16.
    expect(decodeMappings('AAAA,IAAI;ACCD,gBAAA')).toEqual([
      [
        [0, 0, 0, 0],
        [4, 0, 0, 4],
      ],
      [
        [0, 1, 1, 3],
        [16, 1, 1, 3],
      ],
    ])
  })

  it('keeps segments without a source, and empty lines', () => {
    expect(decodeMappings('A;;CAAA')).toEqual([[[0]], [], [[1, 0, 0, 0]]])
  })

  it('refuses a character outside Base64', () => {
    expect(() => decodeMappings('A*')).toThrow(/Base64/)
  })
})

describe('generatedSpans and originalAt', () => {
  const code = 'abcdef\nghij'
  // Line 0: a–c from source 0, d–f from source 1; line 1: g unmapped, h–j from source 0.
  const lines = decodeMappings('AAAA,GCAA;CDAA')

  it('cuts the generated code into spans, each attributed to a source or to none (−1)', () => {
    expect(generatedSpans(code, lines)).toEqual([
      { start: 0, end: 3, source: 0 },
      { start: 3, end: 7, source: 1 },
      { start: 7, end: 8, source: -1 },
      { start: 8, end: 11, source: 0 },
    ])
  })

  it('finds the original position of a generated line and column', () => {
    expect(originalAt(lines, 0, 4)).toEqual({ source: 1, line: 0, column: 0 })
    expect(originalAt(lines, 1, 0)).toBeUndefined()
    expect(originalAt(lines, 1, 2)).toEqual({ source: 0, line: 0, column: 0 })
    expect(originalAt(lines, 5, 0)).toBeUndefined()
  })
})

describe('packageOf', () => {
  it('names a dependency by its package, belisama by package and module, the rest by path', () => {
    expect(
      packageOf('../../node_modules/.bun/entities@8.1.0/node_modules/entities/dist/decode.js'),
    ).toBe('entities')
    expect(packageOf('../../node_modules/.bun/@lugos/x@1/node_modules/@lugos/x/a.js')).toBe(
      '@lugos/x',
    )
    expect(packageOf('../../packages/core/dist/markdown.js')).toBe('core/markdown')
    expect(packageOf('../../packages/blocks/src/code-block.ts')).toBe('blocks/code-block')
    expect(packageOf('../../demo/main.ts')).toBe('demo/main')
    expect(packageOf(undefined)).toBe('(unmapped)')
  })
})

describe('executedMask', () => {
  it('lets the innermost range decide, as V8 block coverage does', () => {
    const mask = executedMask(10, [
      { ranges: [{ startOffset: 0, endOffset: 10, count: 1 }] },
      {
        ranges: [
          { startOffset: 2, endOffset: 8, count: 0 },
          { startOffset: 4, endOffset: 6, count: 3 },
        ],
      },
    ])
    expect([...mask]).toEqual([1, 1, 0, 0, 1, 1, 0, 0, 1, 1])
  })
})

describe('byteBreakdown', () => {
  it('sums the bytes of each group, alone and marginal in gzip, and the share executed', () => {
    const code = 'aaaaaaaabbbb'
    const spans = [
      { start: 0, end: 8, source: 0 },
      { start: 8, end: 12, source: 1 },
    ]
    const executed = Uint8Array.from([1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1])
    const shares = byteBreakdown(code, spans, (source) => (source === 0 ? 'a' : 'b'), executed)
    const zipped = (text: string) => gzipSync(text, { level: 9 }).length
    expect(shares).toEqual([
      {
        group: 'a',
        bytes: 8,
        gzipAlone: zipped('aaaaaaaa'),
        gzipMarginal: zipped(code) - zipped('bbbb'),
        executed: 2,
      },
      {
        group: 'b',
        bytes: 4,
        gzipAlone: zipped('bbbb'),
        gzipMarginal: zipped(code) - zipped('aaaaaaaa'),
        executed: 4,
      },
    ])
  })

  it('counts UTF-8 bytes, sorts the largest group first, and leaves executed out without a mask', () => {
    const shares = byteBreakdown(
      'éab',
      [
        { start: 0, end: 1, source: 0 },
        { start: 1, end: 3, source: 1 },
      ],
      String,
    )
    expect(shares.map((s) => [s.group, s.bytes, s.executed])).toEqual([
      ['0', 2, undefined],
      ['1', 2, undefined],
    ])
  })
})

describe('profileTimes', () => {
  // root → a (group A) → b (group B); root → (garbage collector). Times in microseconds.
  const profile: CpuProfile = {
    nodes: [
      { id: 1, callFrame: { functionName: '(root)', url: '', lineNumber: -1, columnNumber: -1 } },
      { id: 2, callFrame: { functionName: 'a', url: 'x.js', lineNumber: 0, columnNumber: 0 } },
      { id: 3, callFrame: { functionName: 'b', url: 'x.js', lineNumber: 0, columnNumber: 9 } },
      {
        id: 4,
        callFrame: {
          functionName: '(garbage collector)',
          url: '',
          lineNumber: -1,
          columnNumber: -1,
        },
      },
    ].map((node, i) => ({
      ...node,
      ...(i === 0 && { children: [2, 4] }),
      ...(i === 1 && { children: [3] }),
    })),
    startTime: 1000,
    endTime: 9000,
    samples: [2, 3, 3, 4, 2],
    // Sample i lasts until sample i + 1: 1000 µs each, the last one nothing.
    timeDeltas: [0, 1000, 1000, 1000, 1000],
  }
  const describeNode = (node: CpuProfile['nodes'][number]) =>
    node.callFrame.url === ''
      ? { group: node.callFrame.functionName, label: node.callFrame.functionName }
      : {
          group: node.callFrame.functionName.toUpperCase(),
          label: `x:${node.callFrame.functionName}`,
        }

  it('gives self time by group, inclusive time by group and by function, in milliseconds', () => {
    const times = profileTimes(profile, describeNode)
    expect(times.total).toBe(4)
    expect(Object.fromEntries(times.self)).toEqual({ A: 1, B: 2, '(garbage collector)': 1 })
    expect(Object.fromEntries(times.inclusiveByGroup)).toEqual({
      A: 3,
      B: 2,
      '(garbage collector)': 1,
    })
    expect(times.inclusiveByLabel.get('x:a')).toBe(3)
    expect(times.inclusiveByLabel.has('(root)')).toBe(false)
  })

  it('keeps only the samples inside a window of the profile clock', () => {
    // Samples at 1000, 2000, 3000, 4000, 5000 µs; the window keeps the 2nd and 3rd.
    const times = profileTimes(profile, describeNode, { from: 1500, to: 3500 })
    expect(Object.fromEntries(times.self)).toEqual({ B: 2 })
  })
})

describe('traces', () => {
  const meta = (pid: number, tid: number, name: string) => ({
    name: 'thread_name',
    ph: 'M',
    ts: 0,
    pid,
    tid,
    args: { name },
  })
  const x = (name: string, ts: number, dur: number, args?: Record<string, unknown>) => ({
    name,
    ph: 'X',
    ts,
    dur,
    pid: 1,
    tid: 7,
    ...(args && { args }),
  })

  it('finds the renderer main thread with the most events', () => {
    const events = [
      meta(1, 7, 'CrRendererMain'),
      meta(2, 3, 'CrRendererMain'),
      meta(1, 8, 'Compositor'),
      x('Layout', 0, 1),
      x('Paint', 2, 1),
      { ...x('Layout', 0, 1), pid: 2, tid: 3 },
    ]
    expect(mainThread(events)).toEqual({ pid: 1, tid: 7 })
  })

  it('classifies events into script, style, layout, paint, gc and other', () => {
    expect(
      [
        'EventDispatch',
        'v8.callFunction',
        'UpdateLayoutTree',
        'Layout',
        'Paint',
        'Commit',
        'MinorGC',
        'RunTask',
      ].map(traceCategory),
    ).toEqual(['script', 'script', 'style', 'layout', 'paint', 'paint', 'gc', 'other'])
  })

  it('splits the main thread at each key down, and sums exclusive time by category', () => {
    const key = { data: { type: 'keydown' } }
    const events = [
      meta(1, 7, 'CrRendererMain'),
      x('RunTask', 1000, 5000),
      x('EventDispatch', 1000, 4000, key),
      x('FunctionCall', 1500, 2000),
      x('Layout', 2000, 500),
      x('RunTask', 12_000, 3000),
      x('UpdateLayoutTree', 12_000, 1000),
      x('Paint', 13_000, 1000),
      x('RunTask', 20_000, 2000),
      x('EventDispatch', 20_000, 2000, key),
      { name: 'Paint', ph: 'X', ts: 20_000, dur: 1000, pid: 1, tid: 8 },
    ]
    const segments = segmentsAt(
      events,
      mainThread(events),
      (e) =>
        e.name === 'EventDispatch' &&
        (e.args?.data as { type?: string } | undefined)?.type === 'keydown',
    )
    expect(segments.map(traceBreakdown)).toEqual([
      { script: 3.5, style: 1, layout: 0.5, paint: 1, gc: 0, other: 2 },
      { script: 2, style: 0, layout: 0, paint: 0, gc: 0, other: 0 },
    ])
  })

  it('sums the inclusive time of the outermost events of a name, and the span of a segment', () => {
    const events = [
      x('RunTask', 1000, 5000),
      x('RunMicrotasks', 2000, 3000),
      x('RunMicrotasks', 2500, 1000),
      x('RunMicrotasks', 9000, 500),
    ]
    expect(inclusiveTime(events, 'RunMicrotasks')).toBe(3.5)
    expect(spanOf(events)).toBe(8.5)
    expect(spanOf([])).toBe(0)
  })

  it('pairs begin and end events', () => {
    const events = [
      { name: 'Layout', ph: 'B', ts: 0, pid: 1, tid: 7 },
      { name: 'Layout', ph: 'E', ts: 2000, pid: 1, tid: 7 },
    ]
    expect(traceBreakdown(segmentsAt(events, { pid: 1, tid: 7 }, () => true)[0] ?? [])).toEqual({
      script: 0,
      style: 0,
      layout: 2,
      paint: 0,
      gc: 0,
      other: 0,
    })
  })
})

describe('interactionPhases', () => {
  it('splits each interaction into input delay, processing and presentation delay', () => {
    const entries = [
      {
        name: 'keydown',
        interactionId: 5,
        startTime: 100,
        duration: 48,
        processingStart: 104,
        processingEnd: 120,
      },
      {
        name: 'keypress',
        interactionId: 5,
        startTime: 100,
        duration: 48,
        processingStart: 121,
        processingEnd: 130,
      },
      {
        name: 'keyup',
        interactionId: 5,
        startTime: 180,
        duration: 16,
        processingStart: 181,
        processingEnd: 182,
      },
      {
        name: 'pointermove',
        interactionId: 0,
        startTime: 50,
        duration: 24,
        processingStart: 50,
        processingEnd: 60,
      },
    ]
    // The interaction's frame is that of its longest entry; keyup is a later frame, left out.
    expect(interactionPhases(entries)).toEqual([
      { id: 5, startTime: 100, duration: 48, inputDelay: 4, processing: 26, presentation: 18 },
    ])
  })
})

describe('mergeShares (2026-12-04: the demo is split into chunks)', () => {
  it('demo-lazy-md-9: adds up the shares of a group found in several scripts, the largest first', () => {
    const a = { group: 'a', bytes: 4, gzipAlone: 3, gzipMarginal: 2, executed: 1 }
    const b = { group: 'b', bytes: 6, gzipAlone: 5, gzipMarginal: 4, executed: 3 }
    expect(mergeShares([a, b, { ...a, bytes: 5 }])).toEqual([
      { group: 'a', bytes: 9, gzipAlone: 6, gzipMarginal: 4, executed: 2 },
      b,
    ])
    expect(mergeShares([{ group: 'c', bytes: 1, gzipAlone: 1, gzipMarginal: 1 }])).toEqual([
      { group: 'c', bytes: 1, gzipAlone: 1, gzipMarginal: 1 },
    ])
  })
})
