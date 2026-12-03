// SPDX-License-Identifier: CECILL-C
// IME safety (AGENTS.md principle 9; ADR 0003, section 5): no programmatic change while a
// composition is in progress. Changes requested meanwhile are queued and run, in request order,
// after `compositionend` and after ProseMirror has read the composed text. A change requested while
// that queue is replayed (by the host, from a callback) is queued after it, not run at once; the
// one exception is a change that the running one requests before it has dispatched anything (its own
// `runCommand`), which runs at once, as part of it. A queued change that throws is settled
// `refused`, the queue goes on, and the first error is thrown afterwards in a microtask.
import type { EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

/** What a programmatic change did: applied, waiting for a composition to end, or refused. */
export type Outcome = 'done' | 'queued' | 'refused'

export type Settled = { name: string; outcome: Outcome }

type Queued = { name: string; change: () => boolean }

export type CompositionGuard = {
  /**
   * Runs `change` now, or queues it until the composition ends. `change` returns whether it
   * applied; it re-checks its own preconditions, since a queued change runs on a later state.
   */
  run(name: string, change: () => boolean): Outcome
  /** Drops the queue and stops listening. */
  destroy(): void
}

/**
 * Events after which ProseMirror may have left a composition: `compositionend`, and the events
 * on which prosemirror-view ends one without it (a key, an input or a pointer outside of it).
 */
export const COMPOSITION_EXITS = [
  'compositionend',
  'keydown',
  'beforeinput',
  'mousedown',
  'touchstart',
  'contextmenu',
]

export function guardComposition(
  view: EditorView,
  onSettled?: (settled: Settled) => void,
): CompositionGuard {
  const queue: Queued[] = []
  let flushing = false
  /** While a queued change runs: the state it started from, until it dispatches. */
  let start: EditorState | undefined
  const flush = () => {
    if (flushing) return
    flushing = true
    const errors: unknown[] = []
    try {
      while (!view.composing && queue.length > 0) {
        const { name, change } = queue.shift() as Queued
        start = view.state
        let applied = false
        try {
          applied = change()
        } catch (error) {
          errors.push(error) // refused; the queue goes on
        } finally {
          start = undefined
        }
        try {
          onSettled?.({ name, outcome: applied ? 'done' : 'refused' })
        } catch (error) {
          errors.push(error)
        }
      }
    } finally {
      flushing = false
    }
    // Thrown apart, after the queue: never into an unrelated caller that happened to flush it.
    if (errors.length > 0) {
      queueMicrotask(() => {
        throw errors[0]
      })
    }
  }
  // Registered after ProseMirror's own listeners (the view exists already) and run in a
  // microtask, so `view.composing` is up to date and the composed text is in the state here.
  const onExit = () => {
    if (queue.length > 0) queueMicrotask(flush)
  }
  for (const type of COMPOSITION_EXITS) view.dom.addEventListener(type, onExit)
  return {
    run(name, change) {
      if (view.composing || (flushing && start !== view.state)) {
        queue.push({ name, change })
        return 'queued'
      }
      flush() // changes queued earlier run first: request order is kept
      return change() ? 'done' : 'refused'
    },
    destroy() {
      for (const type of COMPOSITION_EXITS) view.dom.removeEventListener(type, onExit)
      queue.length = 0
    },
  }
}
