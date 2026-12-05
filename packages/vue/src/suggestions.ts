// SPDX-License-Identifier: CECILL-C
// Suggestion controls (M5-T7: FR-VS1 to FR-VS4; ADR 0008, section 13), over core's
// `./suggestions`. An entry of its own, which the main entry never imports.
import type { Editor, Outcome } from '@belisama/core'
import { type SuggestionInfo, suggestionsOf } from '@belisama/core/suggestions'
import { markRaw, type ShallowRef, shallowReadonly, shallowRef } from 'vue'
import { sameJSON } from './json.ts'
import type { EditorBinding } from './state.ts'

/** What a review control does, each through one of core's commands. */
export type SuggestionAction = 'next' | 'previous' | 'apply' | 'ignore' | 'applyAll' | 'ignoreAll'

/** A held suggestion (core's `SuggestionInfo`) and whether `applySuggestion` would run on it now. */
export type SuggestionRow = SuggestionInfo & { readonly applicable: boolean }

/** What `useSuggestions` reads: plain values only. */
export type SuggestionReview = {
  /** The held suggestions, in document order. */
  readonly suggestions: readonly SuggestionRow[]
  /** The id of the suggestion the actions take when given no id, otherwise `null`. */
  readonly current: string | null
  /** For each action given no id, whether it would run now. */
  readonly can: Readonly<Record<SuggestionAction, boolean>>
}

export type SuggestionsOptions = {
  /** Whether a button gives the focus back to the editor after its action; `true` by default. */
  readonly focusEditor?: boolean
}

/** The props `buttonProps` gives a native `button`. */
export type SuggestionButtonProps = {
  readonly type: 'button'
  readonly 'aria-disabled': 'true' | 'false'
  readonly onMousedown: (event: MouseEvent) => void
  readonly onClick: () => void
}

/** What `useSuggestions` returns. */
export type SuggestionsHandle = {
  /** The review, replaced only when it changes; `undefined` before ready and after destroy. */
  readonly state: Readonly<ShallowRef<SuggestionReview | undefined>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor`. */
  readonly bind: EditorBinding
  /** Runs an action through `editor.run`; `'refused'` before the editor is ready. */
  run(action: SuggestionAction, id?: string): Outcome
  /** The props of a button that runs `action`, on the suggestion `id` or on the current one. */
  buttonProps(action: SuggestionAction, id?: string): SuggestionButtonProps
}

const COMMANDS: Readonly<Record<SuggestionAction, string>> = {
  next: 'nextSuggestion',
  previous: 'previousSuggestion',
  apply: 'applySuggestion',
  ignore: 'ignoreSuggestion',
  applyAll: 'applyAll',
  ignoreAll: 'ignoreAll',
}
const ACTIONS = Object.keys(COMMANDS) as SuggestionAction[]

function review(editor: Editor): SuggestionReview {
  const held = suggestionsOf(editor.view.state)
  const can = {} as Record<SuggestionAction, boolean>
  for (const action of ACTIONS) can[action] = editor.can(COMMANDS[action])
  return {
    suggestions: held.map((info) => ({
      ...info,
      applicable: editor.can('applySuggestion', info.id),
    })),
    current: held.find((info) => info.current)?.id ?? null,
    can,
  }
}

/**
 * Follows the suggestions an editor holds and runs core's review commands, for a Vue panel.
 * Spread `bind` on `BelisamaEditor`, whose options include core's `suggestions()` feature.
 */
export function useSuggestions(options: SuggestionsOptions = {}): SuggestionsHandle {
  const state = shallowRef<SuggestionReview>()
  const editor = shallowRef<Editor>()
  let detach: (() => void) | undefined
  const follow = (current: Editor) => {
    // A check made during a composition binds the current suggestion (core's README): only the
    // person's own calls may, so the review waits for the composition's end.
    if (current.view.composing) return
    const next = review(current)
    if (state.value === undefined || !sameJSON(state.value, next)) state.value = next
  }
  const run = (action: SuggestionAction, id?: string): Outcome => {
    const current = editor.value
    if (!current) return 'refused'
    return id === undefined ? current.run(COMMANDS[action]) : current.run(COMMANDS[action], id)
  }
  const available = (action: SuggestionAction, id?: string): boolean => {
    const current = state.value
    if (!current) return false
    if (id === undefined || (action !== 'apply' && action !== 'ignore')) return current.can[action]
    const row = current.suggestions.find((one) => one.id === id)
    return action === 'apply' ? row?.applicable === true : row !== undefined
  }
  return {
    state: shallowReadonly(state),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        editor.value = markRaw(current)
        // A composition may end with no new state: read the review again after its end.
        const { dom } = current.view
        const ended = () => queueMicrotask(() => editor.value === current && follow(current))
        dom.addEventListener('compositionend', ended)
        detach = () => dom.removeEventListener('compositionend', ended)
        follow(current)
      },
      onUpdate: follow,
      onDestroy: () => {
        detach?.()
        detach = undefined
        editor.value = undefined
        state.value = undefined
      },
    },
    run,
    buttonProps: (action, id) => {
      const enabled = available(action, id)
      return {
        type: 'button',
        // Not `disabled`: the button stays reachable, and is announced as unavailable.
        'aria-disabled': enabled ? 'false' : 'true',
        onMousedown: (event) => event.preventDefault(), // the editor keeps its selection
        onClick: () => {
          if (!enabled) return
          run(action, id)
          if (options.focusEditor !== false) editor.value?.view.focus()
        },
      }
    },
  }
}
