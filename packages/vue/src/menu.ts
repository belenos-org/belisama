// SPDX-License-Identifier: CECILL-C
// The slash menu (M3-T6: FR-VU6; ADR 0008, section 11): its logic as a composable, and a default,
// unstyled renderer. core keeps the menu's state, its keys and the editable area's ARIA; this file
// only renders `MenuState` with its attributes unchanged and chooses through `editor.menu.select`.
import type { Editor, MenuItem, MenuState, Outcome } from '@belisama/core'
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
  watch,
} from 'vue'

/** Where the `/` is, in viewport coordinates (`view.coordsAtPos`): where to place the listbox. */
export type MenuAnchor = {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** The listeners `useSlashMenu` needs on `BelisamaEditor`: spread them on the component. */
export type SlashMenuBinding = {
  readonly onReady: (editor: Editor) => void
  readonly onMenu: (state: MenuState) => void
  readonly onUpdate: (editor: Editor) => void
  readonly onDestroy: () => void
}

/** What `useSlashMenu` returns. */
export type SlashMenuHandle = {
  /** The menu's state; `undefined` until the editor is ready and again once it is destroyed. */
  readonly state: Readonly<ShallowRef<MenuState | undefined>>
  /** Where the `/` is while the menu is open, otherwise `null`. */
  readonly anchor: Readonly<ShallowRef<MenuAnchor | null>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor` (with other bindings, through Vue's `mergeProps`). */
  readonly bind: SlashMenuBinding
  /** Chooses an entry through `editor.menu.select`; `'refused'` before the editor is ready. */
  select(id: string): Outcome
  /** The listbox's props: `MenuState.attributes`, unchanged. */
  listProps(): Record<string, string>
  /** An option's props: its attributes, unchanged, and the listeners that choose it. */
  optionProps(item: MenuItem): Record<string, unknown>
}

const keepFocus = (event: MouseEvent) => event.preventDefault()

/**
 * The slash menu's logic without its look: its state, where to place it, and the props that keep
 * core's ARIA mapping on a listbox of any markup.
 */
export function useSlashMenu(): SlashMenuHandle {
  const state = shallowRef<MenuState>()
  const anchor = shallowRef<MenuAnchor | null>(null)
  const editor = shallowRef<Editor>()
  // Measured in onUpdate, which core calls after every state, once ProseMirror has scrolled the
  // selection into view: the coordinates are then the ones the writer sees.
  const measure = (current: Editor) => {
    const menu = state.value
    if (!menu?.open || menu.from === null) {
      anchor.value = null
      return
    }
    const { left, right, top, bottom } = current.view.coordsAtPos(menu.from)
    const old = anchor.value
    if (old?.left !== left || old.right !== right || old.top !== top || old.bottom !== bottom) {
      anchor.value = { left, right, top, bottom }
    }
  }
  const select = (id: string): Outcome => editor.value?.menu.select(id) ?? 'refused'
  return {
    state: shallowReadonly(state),
    anchor: shallowReadonly(anchor),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        editor.value = markRaw(current)
        state.value = current.menu.state()
        measure(current)
      },
      onMenu: (menu) => {
        state.value = menu // the anchor follows in onUpdate, which core calls after onMenu
      },
      onUpdate: measure,
      onDestroy: () => {
        editor.value = undefined
        state.value = undefined
        anchor.value = null
      },
    },
    select,
    listProps: () => ({ ...state.value?.attributes }),
    optionProps: (item) => ({
      ...item.attributes,
      onMousedown: keepFocus, // the focus stays in the editable area
      onClick: () => select(item.id), // a tap gives a click too
    }),
  }
}

/**
 * The default slash menu: unstyled, it renders the handle's state while the menu is open, as a
 * `ul` listbox of `li` options keyed by item id, so that the same elements stay while it is open.
 * Slots: `option` (`{ item }`) for an option's content, `empty` after the listbox with no result.
 */
export const BelisamaSlashMenu = defineComponent({
  name: 'BelisamaSlashMenu',
  props: { menu: { type: Object as PropType<SlashMenuHandle>, required: true } },
  slots: Object as SlotsType<{ option: { item: MenuItem }; empty: Record<string, never> }>,
  setup(props, { slots }) {
    const list = shallowRef<HTMLElement>()
    // The active option is brought into view when it changes, once the DOM shows it.
    watch(
      () => {
        const state = props.menu.state.value
        return state?.open ? state.items.find((item) => item.active)?.attributes.id : undefined
      },
      (id) => {
        if (!id || !list.value) return
        for (const option of list.value.children) {
          if (option.id === id) option.scrollIntoView({ block: 'nearest' })
        }
      },
      { flush: 'post' },
    )
    return (): VNodeChild => {
      const state = props.menu.state.value
      if (!state?.open) return null
      const { menu } = props
      const options = state.items.map((item) =>
        h(
          'li',
          { key: item.id, ...menu.optionProps(item) },
          slots.option ? slots.option({ item }) : item.label,
        ),
      )
      // The listbox stays rendered with no result: the editable area's aria-controls names it.
      return [
        h('ul', { ...menu.listProps(), ref: list }, options),
        state.items.length === 0 && slots.empty ? slots.empty({}) : null,
      ]
    }
  },
})
