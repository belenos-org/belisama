// SPDX-License-Identifier: CECILL-C
// The selection toolbar (M6-T18: FR-VB5; ADR 0008, section 14), over core's `selectionInfo` (ADR
// 0009, section 6): shown over a selection while the editor has the focus. Its buttons are for the
// pointer and touch: they keep the focus in the editor and are no tab stops, since the formatting
// toolbar and the shortcuts are the keyboard's path.
import { type Editor, type Outcome, type SelectionInfo, selectionInfo } from '@belisama/core'
import {
  defineComponent,
  h,
  markRaw,
  type PropType,
  type ShallowRef,
  type SlotsType,
  shallowReadonly,
  shallowRef,
  type VNodeChild,
} from 'vue'
import { sameJSON } from './json.ts'
import type { CommandCall, EditorBinding } from './state.ts'

/** What a selection toolbar shows: core's `selectionInfo`, and what each of its commands can do. */
export type SelectionToolbarState<K extends string> = SelectionInfo & {
  /** For each key of `commands`, whether its call would apply now. */
  readonly can: Readonly<Record<K, boolean>>
}

/** What `useSelectionToolbar` returns. */
export type SelectionToolbarHandle<K extends string> = {
  /**
   * The selection while the editor has the focus and the selection is not empty, replaced only
   * when it changes; otherwise `null`.
   */
  readonly state: Readonly<ShallowRef<SelectionToolbarState<K> | null>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor`. */
  readonly bind: EditorBinding
  /** Runs a command through `editor.run`; `'refused'` before the editor is ready. */
  run(name: string, ...args: unknown[]): Outcome
  /**
   * A native `button`'s props for the command `key`: no tab stop, the editor's focus and
   * selection kept at a press, `aria-disabled` when it cannot run, and a click that runs it.
   */
  buttonProps(key: K): Record<string, unknown>
}

const keepFocus = (event: MouseEvent) => event.preventDefault()

/**
 * Follows the selection for a floating toolbar. `commands` names the calls its buttons offer, such
 * as `{ bold: ['toggleStrong'], link: ['setLink', href] }`. The host places it from `state.rect`.
 */
export function useSelectionToolbar<K extends string>(
  commands: Readonly<Record<K, CommandCall>>,
): SelectionToolbarHandle<K> {
  const state = shallowRef<SelectionToolbarState<K> | null>(null)
  const editor = shallowRef<Editor>()
  const read = () => {
    const current = editor.value
    let next: SelectionToolbarState<K> | null = null
    if (current?.view.hasFocus()) {
      const info = selectionInfo(current)
      if (info.rect !== null) {
        const can = {} as Record<K, boolean>
        for (const key of Object.keys(commands) as K[]) {
          const [name, ...args] = commands[key]
          can[key] = current.can(name, ...args)
        }
        next = { ...info, can }
      }
    }
    if (next === null || state.value === null || !sameJSON(state.value, next)) state.value = next
  }
  // core's onUpdate does not fire when the focus leaves: the editable area's own events do.
  const hide = () => {
    state.value = null
  }
  const run = (name: string, ...args: unknown[]): Outcome =>
    editor.value?.run(name, ...args) ?? 'refused'
  return {
    state: shallowReadonly(state),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        editor.value = markRaw(current)
        current.view.dom.addEventListener('focus', read)
        current.view.dom.addEventListener('blur', hide)
        read()
      },
      onUpdate: read,
      onDestroy: () => {
        editor.value?.view.dom.removeEventListener('focus', read)
        editor.value?.view.dom.removeEventListener('blur', hide)
        editor.value = undefined
        state.value = null
      },
    },
    run,
    buttonProps: (key) => {
      const [name, ...args] = commands[key]
      const can = state.value?.can[key] ?? false // read from the state, so a render follows it
      return {
        type: 'button',
        tabindex: -1,
        'aria-disabled': can ? undefined : 'true',
        onMousedown: keepFocus,
        onClick: () => run(name, ...args), // core refuses what cannot run
      }
    },
  }
}

/**
 * The default selection toolbar: an unstyled `div` with the role `toolbar` and the name `label`,
 * rendered while there is a selection to act on, with its buttons from the default slot
 * (`{ state }`). The host places it over the selection, from `state.rect`.
 */
export const BelisamaSelectionToolbar = defineComponent({
  name: 'BelisamaSelectionToolbar',
  props: {
    toolbar: { type: Object as PropType<SelectionToolbarHandle<string>>, required: true },
    label: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default: { state: SelectionToolbarState<string> } }>,
  setup(props, { slots }) {
    return (): VNodeChild => {
      const state = props.toolbar.state.value
      if (!state) return null
      return h('div', { role: 'toolbar', 'aria-label': props.label }, slots.default?.({ state }))
    }
  },
})
