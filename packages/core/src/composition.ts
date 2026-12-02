// SPDX-License-Identifier: CECILL-C
// IME safety (AGENTS.md principle 9; ADR 0003, section 5): no programmatic change while a
// composition is in progress. Changes requested meanwhile are queued and run, in request order,
// after `compositionend` and after ProseMirror has read the composed text.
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
const COMPOSITION_EXITS = [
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
  // A queued change may run another one through the guard (runCommand): that one runs at once,
  // as part of it, and the changes queued after it wait for their turn.
  let flushing = false
  const flush = () => {
    if (flushing) return
    flushing = true
    try {
      while (!view.composing && queue.length > 0) {
        const { name, change } = queue.shift() as Queued
        // Run the change first: an optional call would skip its argument without a listener.
        const outcome: Outcome = change() ? 'done' : 'refused'
        onSettled?.({ name, outcome })
      }
    } finally {
      flushing = false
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
      if (view.composing) {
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
