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

export function guardComposition(
  view: EditorView,
  onSettled?: (settled: Settled) => void,
): CompositionGuard {
  const queue: Queued[] = []
  const flush = () => {
    while (!view.composing && queue.length > 0) {
      const { name, change } = queue.shift() as Queued
      // Run the change first: an optional call would skip its argument without a listener.
      const outcome: Outcome = change() ? 'done' : 'refused'
      onSettled?.({ name, outcome })
    }
  }
  // Registered after ProseMirror's own listener (the view exists already) and run in a
  // microtask, so `view.composing` is false and the composed text is in the state here.
  const onEnd = () => queueMicrotask(flush)
  view.dom.addEventListener('compositionend', onEnd)
  return {
    run(name, change) {
      if (!view.composing) return change() ? 'done' : 'refused'
      queue.push({ name, change })
      return 'queued'
    },
    destroy() {
      view.dom.removeEventListener('compositionend', onEnd)
      queue.length = 0
    },
  }
}
