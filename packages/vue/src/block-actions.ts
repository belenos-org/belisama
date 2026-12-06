// SPDX-License-Identifier: CECILL-C
// The block handle and the block actions menu (M6-T18: FR-VB1 to FR-VB4; ADR 0008, section 14),
// over core's `./block-actions` (ADR 0009, sections 4 and 5). core keeps their state, their ARIA
// attributes and the block commands; this renders them unchanged, forwards the menu's keys and
// moves the focus. An entry of its own, which the main entry never imports.
import { ConfigurationError, type Editor, type Feature } from '@belisama/core'
import {
  type BlockActionsController,
  type BlockActionsOptions,
  type BlockMenuItemState,
  type BlockMenuState,
  blockActions,
  blockActionsFeature,
  type HandleState,
} from '@belisama/core/block-actions'
import {
  defineComponent,
  h,
  markRaw,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  type PropType,
  type ShallowRef,
  type SlotsType,
  shallowReadonly,
  shallowRef,
  type VNodeChild,
  watch,
} from 'vue'

/** What `useBlockActions` takes: core's options, except the two callbacks it handles itself. */
export type UseBlockActionsOptions = Omit<BlockActionsOptions, 'onHandle' | 'onMenu'>

/** The listeners `useBlockActions` needs on `BelisamaEditor`: spread them on the component. */
export type BlockActionsBinding = {
  readonly onReady: (editor: Editor) => void
  readonly onDestroy: () => void
}

/** What `useBlockActions` returns. */
export type BlockActionsHandle = {
  /** core's `blockActionsFeature`, for the editor's `options.features`; one editor only. */
  readonly feature: Feature
  /** The handle's state (core's `onHandle`): `null` when there is no handle to show. */
  readonly handle: Readonly<ShallowRef<HandleState | null>>
  /** The menu's state; `undefined` until the editor is ready and again once it is destroyed. */
  readonly menu: Readonly<ShallowRef<BlockMenuState | undefined>>
  /** core's controller (`open`, `move`, `select`, `close`…), from ready until destroyed. */
  readonly actions: Readonly<ShallowRef<BlockActionsController | undefined>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor`. */
  readonly bind: BlockActionsBinding
  /** The handle's props: core's attributes, a button's role and focus, and its listeners. */
  handleProps(): Record<string, unknown>
  /** The menu's props: core's attributes and the listener that forwards its keys. */
  menuProps(): Record<string, unknown>
  /** An item's props: its attributes, unchanged, and the click that chooses it. */
  itemProps(item: BlockMenuItemState): Record<string, unknown>
}

/** The keys that open the menu from its handle, and whether they make the last item active. */
const OPENING: Readonly<Record<string, boolean>> = {
  Enter: false,
  ' ': false,
  ArrowDown: false,
  ArrowUp: true,
}

/**
 * The block handle's and the actions menu's logic without their look. Put `feature` in the
 * options of one `BelisamaEditor` and spread `bind` on it.
 */
export function useBlockActions(options: UseBlockActionsOptions = {}): BlockActionsHandle {
  const handle = shallowRef<HandleState | null>(null)
  const menu = shallowRef<BlockMenuState>()
  const actions = shallowRef<BlockActionsController>()
  const editor = shallowRef<Editor>()
  const feature = blockActionsFeature({
    ...options,
    // core may report a handle before the editor is ready, and a last null as it is destroyed
    onHandle: (state) => {
      handle.value = state
    },
    onMenu: (state) => {
      menu.value = state
    },
  })
  /** Opens the menu on the handle's block, on its first or last item, or closes it. */
  const toggle = (last: boolean) => {
    const held = actions.value
    if (!held) return
    if (held.state().open) held.close()
    else if (held.open(handle.value?.index) && last) held.move('last')
  }
  return {
    feature,
    handle: shallowReadonly(handle),
    menu: shallowReadonly(menu),
    actions: shallowReadonly(actions),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        let held: BlockActionsController
        try {
          held = blockActions(current)
        } catch {
          throw new ConfigurationError(
            'useBlockActions: give the editor its feature, options: { features: [actions.feature] }',
          )
        }
        editor.value = markRaw(current)
        actions.value = markRaw(held)
        menu.value = held.state()
      },
      onDestroy: () => {
        editor.value = undefined
        actions.value = undefined
        menu.value = undefined // core reports the handle's last null itself
      },
    },
    handleProps: () => ({
      ...handle.value?.attributes,
      // Not a native button: Firefox starts no drag from a <button> (ADR 0009, section 5).
      role: 'button',
      tabindex: 0,
      onClick: () => toggle(false),
      onKeydown: (event: KeyboardEvent) => {
        const last = OPENING[event.key]
        if (last === undefined || event.ctrlKey || event.altKey || event.metaKey) return
        event.preventDefault()
        toggle(last)
      },
      onDragstart: (event: DragEvent) => actions.value?.startDrag(event),
      onDragend: (event: DragEvent) => {
        actions.value?.endDrag()
        // After a drop the writer's place is the text, where the moved block stays marked.
        if (event.dataTransfer?.dropEffect !== 'none') editor.value?.view.focus()
      },
      onPointerenter: () => actions.value?.preview(true),
      onPointerleave: () => actions.value?.preview(false),
      onFocus: () => actions.value?.preview(true),
      onBlur: () => actions.value?.preview(false),
    }),
    menuProps: () => ({
      ...menu.value?.attributes,
      // A press between the items or on an unavailable one would take the focus out of the menu.
      onMousedown: (event: MouseEvent) => {
        const item = (event.target as Element | null)?.closest?.('[role="menuitem"]')
        if (!item || item.getAttribute('aria-disabled') === 'true') event.preventDefault()
      },
      onKeydown: (event: KeyboardEvent) => {
        if (actions.value?.keydown(event)) event.preventDefault()
      },
    }),
    itemProps: (item) => ({
      ...item.attributes,
      onClick: () => actions.value?.select(item.id),
    }),
  }
}

/**
 * The default block handle: unstyled, it renders the handle's props on a `div` while there is a
 * handle state, and its default slot (an icon) as its content. The host places it beside its
 * block, from `actions.handle.value.rect`, in the editor's inline-start gutter.
 */
export const BelisamaBlockHandle = defineComponent({
  name: 'BelisamaBlockHandle',
  props: { actions: { type: Object as PropType<BlockActionsHandle>, required: true } },
  slots: Object as SlotsType<{ default: Record<string, never> }>,
  setup(props, { slots }) {
    return (): VNodeChild =>
      props.actions.handle.value ? h('div', props.actions.handleProps(), slots.default?.({})) : null
  },
})

/**
 * The default block actions menu: unstyled, it renders the open menu as a `div` of `div` items
 * keyed by id, focuses the active item after each state, and closes at a pointer press outside it
 * and its handle. Slot: `item` (`{ item }`) for an item's content, its label by default.
 */
export const BelisamaBlockMenu = defineComponent({
  name: 'BelisamaBlockMenu',
  props: { actions: { type: Object as PropType<BlockActionsHandle>, required: true } },
  slots: Object as SlotsType<{ item: { item: BlockMenuItemState } }>,
  setup(props, { slots }) {
    const element = shallowRef<HTMLElement>()
    const outside = (event: Event) => {
      const target = event.target as Node | null
      const id = props.actions.handle.value?.attributes.id
      const handle = id === undefined ? null : element.value?.ownerDocument.getElementById(id)
      if (element.value?.contains(target) || handle?.contains(target)) return
      props.actions.actions.value?.close()
    }
    let listening: Document | undefined
    const listen = (on: Document | undefined) => {
      listening?.removeEventListener('pointerdown', outside, true)
      listening = on
      listening?.addEventListener('pointerdown', outside, true)
    }
    const activeId = () => {
      const state = props.actions.menu.value
      return state?.open ? state.items[state.active]?.attributes.id : undefined
    }
    // The active item takes the focus when the menu opens and each time the arrows move it, also
    // when the host renders this component once the menu is already open.
    const follow = () => {
      const id = activeId()
      listen(id === undefined ? undefined : element.value?.ownerDocument)
      if (id === undefined) return
      for (const item of element.value?.children ?? []) {
        if (item.id === id) (item as HTMLElement).focus()
      }
    }
    watch(activeId, follow, { flush: 'post' })
    onMounted(follow)
    onActivated(follow)
    // Removed or kept aside while open, the menu closes: core gives the focus back to the editor.
    const leave = () => {
      listen(undefined)
      if (props.actions.menu.value?.open) props.actions.actions.value?.close()
    }
    onDeactivated(leave)
    onBeforeUnmount(leave)
    return (): VNodeChild => {
      const { actions } = props
      const state = actions.menu.value
      if (!state?.open) return null
      return h(
        'div',
        { ...actions.menuProps(), ref: element },
        state.items.map((item) =>
          h(
            'div',
            { key: item.id, ...actions.itemProps(item) },
            slots.item ? slots.item({ item }) : item.label,
          ),
        ),
      )
    }
  },
})
