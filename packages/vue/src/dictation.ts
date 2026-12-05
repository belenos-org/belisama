// SPDX-License-Identifier: CECILL-C
// Dictation controls (M5-T7: FR-VD1 to FR-VD3; ADR 0008, section 13), over core's `./dictation`.
// The host captures and recognises speech; this only hands its text to the editor. An entry of
// its own, which the main entry never imports.
import type { Editor, Outcome } from '@belisama/core'
import { type DictationController, dictation } from '@belisama/core/dictation'
import {
  getCurrentScope,
  markRaw,
  onScopeDispose,
  type ShallowRef,
  shallowReadonly,
  shallowRef,
} from 'vue'

/** The listeners `useDictation` needs on `BelisamaEditor`: spread them on the component. */
export type DictationBinding = {
  readonly onReady: (editor: Editor) => void
  readonly onDestroy: () => void
}

/** What `useDictation` returns. Each call returns core's `Outcome`. */
export type DictationHandle = {
  /**
   * Whether a dictation started by `start` is held. It stays `true` when core ends the dictation
   * by itself (a new document, another dictation started on the editor): calls are then refused
   * until the next `start`.
   */
  readonly active: Readonly<ShallowRef<boolean>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor`. */
  readonly bind: DictationBinding
  /**
   * Starts a dictation at the selection of this moment, replacing the one held: `'refused'` before
   * ready and in a read-only editor, `'queued'` during a composition (it starts at its end).
   */
  start(): Outcome
  /** Shows words not final yet at the insertion point; the document does not change. */
  interim(text: string): Outcome
  /** Inserts a final phrase, as one undo step. */
  commit(text: string): Outcome
  /** Hides the interim words. */
  cancel(): Outcome
  /** Ends the dictation. */
  stop(): Outcome
}

/**
 * Drives core's dictation from Vue. Spread `bind` on `BelisamaEditor`, whose options include
 * core's `dictationFeature()`. The dictation ends with the editor, and when the scope that called
 * `useDictation` (a component) is disposed.
 */
export function useDictation(): DictationHandle {
  const active = shallowRef(false)
  const editor = shallowRef<Editor>()
  let controller: DictationController | undefined
  const release = () => {
    const held = controller
    controller = undefined
    active.value = false
    return held
  }
  if (getCurrentScope()) onScopeDispose(() => void release()?.destroy())
  const call = (use: (held: DictationController) => Outcome): Outcome =>
    controller ? use(controller) : 'refused'
  return {
    active: shallowReadonly(active),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        editor.value = markRaw(current)
      },
      onDestroy: () => {
        release()?.destroy()
        editor.value = undefined
      },
    },
    start: () => {
      const current = editor.value
      // core's dictation() does not return its start's outcome: a read-only editor takes no
      // dictation, and during a composition core starts it once the composition has ended.
      if (!current?.view.editable) return 'refused'
      controller = dictation(current) // supersedes the one held
      active.value = true
      return current.view.composing ? 'queued' : 'done'
    },
    interim: (text) => call((held) => held.interim(text)),
    commit: (text) => call((held) => held.commit(text)),
    cancel: () => call((held) => held.cancel()),
    stop: () => release()?.destroy() ?? 'refused',
  }
}
