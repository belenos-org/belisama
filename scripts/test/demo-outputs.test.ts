// SPDX-License-Identifier: CECILL-C
// The demo's output panels (beads belisama-i43, option 1 of docs/reports/performance.md,
// "Attribution"): a panel is built only while it is open, and while the document changes it is
// refreshed after a pause. The schedule is injected: no clock, no timer, no DOM.
import { describe, expect, it } from 'vitest'
import { type OutputView, outputs, type Schedule } from '../../demo/outputs.ts'

/** A schedule that runs nothing by itself: `fire()` plays the pending call, as its delay would. */
function manual() {
  const pending: { run: () => void; delay: number }[] = []
  const schedule: Schedule = (run, delay) => {
    const entry = { run, delay }
    pending.push(entry)
    return () => {
      const at = pending.indexOf(entry)
      if (at >= 0) pending.splice(at, 1)
    }
  }
  const fire = () => {
    for (const entry of pending.splice(0)) entry.run()
  }
  return { schedule, pending, fire }
}

/** A panel that records what it was shown and whether it was marked stale. */
function view(name: string, open = false) {
  const log: string[] = []
  const panel: OutputView & { open: boolean; log: string[] } = {
    name,
    open,
    log,
    stale: () => log.push('stale'),
    show: (text) => log.push(`show ${text}`),
  }
  return panel
}

function setup(open: boolean[]) {
  const clock = manual()
  const views = open.map((one, index) => view(`P${index}`, one))
  let version = 0
  const renders: string[] = []
  const render = (name: string) => {
    renders.push(name)
    return `${name}@${version}`
  }
  const controller = outputs(views, render, { schedule: clock.schedule, pause: 300 })
  const change = () => {
    version += 1
    controller.changed()
  }
  return { clock, views, renders, controller, change }
}

describe('demo outputs (belisama-i43)', () => {
  it('belisama-i43-1: a closed panel is never built, and no refresh is scheduled while all are closed', () => {
    const { clock, views, renders, controller, change } = setup([false, false])
    controller.flush()
    change()
    change()
    expect(clock.pending).toEqual([])
    controller.flush()
    expect(renders).toEqual([])
    expect(views[0]?.log).toEqual(['stale'])
  })

  it('belisama-i43-2: opening a panel builds it at once, with the current document', () => {
    const { renders, views, controller, change } = setup([false, false])
    change()
    const first = views[0]
    if (!first) throw new Error('no view')
    first.open = true
    controller.flush()
    expect(renders).toEqual(['P0'])
    expect(first.log).toEqual(['stale', 'show P0@1'])
    controller.flush() // fresh: nothing to build again
    expect(renders).toEqual(['P0'])
  })

  it('belisama-i43-3: while typing, an open panel refreshes once, after a pause in the changes', () => {
    const { clock, renders, views, controller, change } = setup([true, false])
    controller.flush()
    expect(renders).toEqual(['P0'])
    change()
    change()
    change()
    expect(renders).toEqual(['P0']) // nothing during the typing
    expect(clock.pending.map(({ delay }) => delay)).toEqual([300]) // one pending refresh, restarted
    expect(views[0]?.log.at(-1)).toBe('stale')
    clock.fire()
    expect(renders).toEqual(['P0', 'P0'])
    expect(views[0]?.log.at(-1)).toBe('show P0@3')
    expect(views[1]?.log).toEqual(['stale']) // the closed one stays unbuilt
  })

  it('belisama-i43-4: a flush (blur, or opening a panel) refreshes the open panels now and cancels the pending one', () => {
    const { clock, renders, controller, change } = setup([true, true])
    controller.flush()
    change()
    controller.flush()
    expect(renders).toEqual(['P0', 'P1', 'P0', 'P1'])
    expect(clock.pending).toEqual([])
  })

  it('belisama-i43-5: a panel marks itself stale once per change of fresh content, not on every change', () => {
    const { views, controller, change } = setup([true])
    controller.flush()
    change()
    change()
    expect(views[0]?.log).toEqual(['stale', 'show P0@0', 'stale'])
  })
})
