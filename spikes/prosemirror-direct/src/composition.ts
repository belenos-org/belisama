// SPDX-License-Identifier: CECILL-C
// IME safety (AGENTS.md principle 9): no programmatic change while a composition is in progress.
// Changes requested meanwhile are queued and run, in order, after `compositionend` and after
// ProseMirror has read the composed text.
import type { EditorView } from 'prosemirror-view'

// feature: ime
export type Outcome = 'done' | 'queued' | 'refused'

export type CompositionGuard = {
  /** Runs `change` now, or queues it until the composition ends. */
  run(change: () => boolean): Outcome
  destroy(): void
}

export function guardComposition(view: EditorView): CompositionGuard {
  const queue: Array<() => boolean> = []
  const flush = () => {
    while (!view.composing && queue.length > 0) queue.shift()?.()
  }
  // Registered after ProseMirror's own listener, so `view.composing` is already false here.
  const onEnd = () => queueMicrotask(flush)
  view.dom.addEventListener('compositionend', onEnd)
  return {
    run(change) {
      if (!view.composing) return change() ? 'done' : 'refused'
      queue.push(change)
      return 'queued'
    },
    destroy() {
      view.dom.removeEventListener('compositionend', onEnd)
      queue.length = 0
    },
  }
}
