// SPDX-License-Identifier: CECILL-C
// The block actions menu of @belisama/core/block-actions (ADR 0009, section 4): the headless state
// of an APG menu button's menu, its keys, and its items, which run the block commands or the host's
// commands by name. The host renders it and focuses the item whose `tabindex` is `0`; closing it
// gives the focus back to the editor, where block mode stays on its block.
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { FeatureContext } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import type { Strings } from './strings.ts'

/** A host's item: its label, and a command that the menu runs as `editor.run(command, ...args)`. */
export type BlockMenuItem = {
  readonly id: string
  readonly label: string
  readonly command: string
  readonly args?: readonly unknown[]
}

export type BlockMenuItemState = {
  readonly id: string
  readonly label: string
  /** `!editor.can(command, ...args)`: the item stays focusable and does nothing. */
  readonly disabled: boolean
  /** Its default key for the platform, in `aria-keyshortcuts` notation, or `null`. */
  readonly shortcut: string | null
  /** `role`, `id`, `tabindex`, `aria-disabled` and `aria-keyshortcuts`, for the host to set. */
  readonly attributes: Readonly<Record<string, string>>
}

/** What `onMenu` receives and `state()` returns. */
export type BlockMenuState = {
  readonly open: boolean
  /** The block's index among the top-level nodes, from 0, and their count. */
  readonly index: number
  readonly count: number
  /** The index of the active item, the one the host focuses. */
  readonly active: number
  readonly items: readonly BlockMenuItemState[]
  /** `role`, `id`, `aria-labelledby` (the handle's id, with a handle) and `aria-label`. */
  readonly attributes: Readonly<Record<string, string>>
}

export type BlockMenuOptions = {
  /** Called with the menu state on every change while it is open, and when it closes. */
  readonly onMenu?: (state: BlockMenuState) => void
  /** The host's items, after Move up, Move down, Duplicate, Delete and Select block. */
  readonly items?: readonly BlockMenuItem[]
}

/** What `blockActions(editor)` gives the host's menu. */
export type BlockMenuController = {
  /** Enters block mode on the block at `index`, or the current block, and opens the menu. */
  open(index?: number): boolean
  state(): BlockMenuState
  /** Moves the active item, wrapping. */
  move(to: 'next' | 'prev' | 'first' | 'last'): void
  /** Closes the menu, runs the item `id` or the active one, and focuses the editor. */
  select(id?: string): boolean
  /** Closes the menu and focuses the editor, block mode kept. */
  close(): void
  /** The menu's keys, forwarded by the host; `true` when the key was handled. */
  keydown(event: KeyboardEvent): boolean
}

/** What the block commands give the menu. */
export type MenuDeps = {
  readonly blockIndex: (state: EditorState) => number
  /** Whether block mode is on: the menu stays open only while it is. */
  readonly mode: (state: EditorState) => boolean
  readonly select: (index?: unknown) => Command
  /** Whether the default keys are bound, so that the items show them. */
  readonly keys: boolean
  /** Whether the host renders a handle, which then names the menu. */
  readonly handle: boolean
}

type Item = BlockMenuItem & { readonly key?: string }
type Menu = { readonly open: boolean; readonly active: number }
type Spec = {
  readonly items: readonly Item[]
  readonly context: FeatureContext
  readonly deps: MenuDeps
}

const KEY = new PluginKey<Menu>('belisama-block-menu')
const CLOSED: Menu = { open: false, active: 0 }
const MOVES: Readonly<Record<string, 'next' | 'prev' | 'first' | 'last'>> = {
  ArrowDown: 'next',
  ArrowUp: 'prev',
  Home: 'first',
  End: 'last',
}
/** The default items: id, label, command and default key. */
const DEFAULTS: readonly (readonly [string, keyof Strings, string, string])[] = [
  ['moveUp', 'blockMoveUp', 'moveBlockUp', 'Mod-Shift-ArrowUp'],
  ['moveDown', 'blockMoveDown', 'moveBlockDown', 'Mod-Shift-ArrowDown'],
  ['duplicate', 'blockDuplicate', 'duplicateBlock', 'Mod-Shift-d'],
  ['delete', 'blockDelete', 'deleteBlock', 'Delete'],
  ['select', 'blockSelect', 'selectBlock', 'Escape'],
]

/** Whether the actions menu is open: the handle's `aria-expanded`. */
export const menuOpen = (state: EditorState): boolean => KEY.getState(state)?.open === true

/** Throws a `ConfigurationError` when a host item's id is a default item's or given twice. */
export function checkItems(items: readonly BlockMenuItem[] = []): void {
  const ids = [...DEFAULTS.map(([id]) => id), ...items.map((item) => item.id)]
  const twice = ids.find((id, at) => ids.indexOf(id) !== at)
  if (twice !== undefined) {
    throw new ConfigurationError(`blockActionsFeature: the item "${twice}" is given twice`)
  }
}

/** A prosemirror-keymap binding in `aria-keyshortcuts` notation, Mod resolved as keymap does. */
function platformKeys(binding: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|[oa]d)/.test(navigator.platform)
  return binding
    .split('-')
    .map((part) => {
      if (part === 'Mod') return mac ? 'Meta' : 'Control'
      return part.length === 1 ? part.toUpperCase() : part
    })
    .join('+')
}

const specOf = (state: EditorState) => (KEY.get(state) as Plugin<Menu>).spec as Spec
const set = (view: EditorView, menu: Menu) =>
  view.dispatch(view.state.tr.setMeta(KEY, menu).setMeta('addToHistory', false))

/** Enters block mode on the block, then opens the menu on its first item; not while composing. */
const openMenu =
  (select: MenuDeps['select'], index?: unknown): Command =>
  (state, dispatch, view) => {
    if (!view || view.composing || !select(index)(state, undefined, view)) return false
    if (dispatch) {
      select(index)(state, dispatch, view)
      set(view, { open: true, active: 0 })
    }
    return true
  }

/** Shift-F10 and ContextMenu, the keys of a focused item's context menu, open the menu. */
export const menuKeys = (select: MenuDeps['select']): Record<string, Command> => ({
  'Shift-F10': openMenu(select),
  ContextMenu: openMenu(select),
})

function stateOf(view: EditorView): BlockMenuState {
  const { state } = view
  const { items, context, deps } = specOf(state)
  const { open, active } = KEY.getState(state) ?? CLOSED
  const count = state.doc.childCount
  const index = deps.blockIndex(state)
  const id = `${context.idPrefix}-block-menu`
  return {
    open,
    index,
    count,
    active,
    items: items.map((item, at) => {
      const disabled = !context.can(item.command, ...(item.args ?? []))
      // A default key that the host frees or rebinds is not advertised.
      const { key } = item
      const shortcut = key !== undefined && !context.hostKey(key) ? platformKeys(key) : null
      const attributes = {
        role: 'menuitem',
        id: `${id}-${item.id}`,
        tabindex: at === active ? '0' : '-1',
        ...(disabled && { 'aria-disabled': 'true' }),
        ...(shortcut !== null && { 'aria-keyshortcuts': shortcut }),
      }
      return { id: item.id, label: item.label, disabled, shortcut, attributes }
    }),
    attributes: {
      role: 'menu',
      id,
      // aria-labelledby wins; aria-label names the menu when the handle is not in the page.
      ...(deps.handle && { 'aria-labelledby': `${context.idPrefix}-block-handle` }),
      'aria-label': context.strings.blockActionsLabel(index + 1, count),
    },
  }
}

const changed = ({ disabled, shortcut }: BlockMenuItemState) => [disabled, shortcut]

/** The menu's state, pushed to `onMenu`; the browser's context menu is prevented while it is open. */
export function menuPlugin(
  context: FeatureContext,
  options: BlockMenuOptions,
  deps: MenuDeps,
): Plugin<Menu> {
  const { strings } = context
  const items: Item[] = [
    ...DEFAULTS.map(([id, label, command, key]) => ({
      id,
      label: strings[label] as string,
      command,
      ...(deps.keys && { key }),
    })),
    ...(options.items ?? []),
  ]
  return new Plugin<Menu>({
    key: KEY,
    items,
    context,
    deps,
    state: {
      init: () => CLOSED,
      // The menu closes when block mode ends, so that it never acts on another block.
      apply: (tr, menu, _before, after) => {
        const next: Menu = tr.getMeta(KEY) ?? menu
        return next.open && !deps.mode(after) ? CLOSED : next
      },
    },
    view(view) {
      // Shift-F10 and ContextMenu may also open the browser's menu, over the host's menu: it is
      // prevented on the whole document, not only the editor, while the actions menu is open.
      const doc = view.dom.ownerDocument
      const prevent = (event: Event) => event.preventDefault()
      const listen = (open: boolean) =>
        open
          ? doc.addEventListener('contextmenu', prevent, true)
          : doc.removeEventListener('contextmenu', prevent, true)
      // The last state pushed: an update dispatched inside another one (block mode ending on
      // read-only) sees the same change twice and pushes it once.
      let last: string | undefined
      const push = (state: BlockMenuState) => {
        const { open, index, count, active, items } = state
        const key = JSON.stringify([open, index, count, active, items.map(changed)])
        if (key === last) return
        last = key
        options.onMenu?.(state)
      }
      return {
        update(view, previous) {
          if (view.state === previous || !(menuOpen(view.state) || menuOpen(previous))) return
          listen(menuOpen(view.state))
          push(stateOf(view))
          // Closed by the end of block mode: the focus, in the menu, goes back as with close().
          if (!menuOpen(view.state) && !view.hasFocus()) view.focus()
        },
        destroy: () => listen(false),
      }
    },
  })
}

/** The menu controller of a view whose state has `menuPlugin`. */
export function menuController(view: EditorView): BlockMenuController {
  const spec = () => specOf(view.state)
  const close = () => {
    if (!menuOpen(view.state)) return
    set(view, CLOSED)
    view.focus()
  }
  const move = (to: 'next' | 'prev' | 'first' | 'last') => {
    const { open, active } = KEY.getState(view.state) ?? CLOSED
    if (!open) return
    const count = spec().items.length
    const moved = { first: 0, last: count - 1, next: active + 1, prev: active + count - 1 }[to]
    set(view, { open, active: moved % count })
  }
  const select = (id?: string) => {
    const state = stateOf(view)
    const at = id === undefined ? state.active : state.items.findIndex((item) => item.id === id)
    const item = spec().items[at]
    if (!state.open || !item || state.items[at]?.disabled) return false
    set(view, CLOSED)
    const outcome = spec().context.run(item.command, ...(item.args ?? []))
    view.focus()
    return outcome !== 'refused'
  }
  return {
    open: (index) => openMenu(spec().deps.select, index)(view.state, view.dispatch, view),
    state: () => stateOf(view),
    move,
    select,
    close,
    keydown(event) {
      if (!menuOpen(view.state) || event.altKey || event.ctrlKey || event.metaKey) return false
      const to = MOVES[event.key]
      if (to) move(to)
      else if (event.key === 'Enter' || event.key === ' ') select()
      else if (event.key === 'Escape' || event.key === 'Tab') close()
      else return false
      return true
    },
  }
}
