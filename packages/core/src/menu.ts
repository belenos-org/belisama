// SPDX-License-Identifier: CECILL-C
// The headless slash menu (ADR 0003, section 6): its state, keys, selection, the attributes of the
// editable area and the announcements. The host or an adapter renders the listbox.
import { closeHistory } from 'prosemirror-history'
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from 'prosemirror-state'
import { StepMap } from 'prosemirror-transform'
import type { EditorView } from 'prosemirror-view'
import type { Definition } from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import type { Strings } from './strings.ts'

export type MenuItem = {
  readonly id: string
  readonly label: string
  /** The entry's icon id, for the renderer. */
  readonly icon: string | undefined
  readonly active: boolean
  /** `id`, `class`, `role` and `aria-selected`, for the option element. */
  readonly attributes: Readonly<Record<string, string>>
}

export type MenuState = {
  readonly open: boolean
  /** The text typed after `/`. */
  readonly query: string
  /** The document position of `/` while open, to place the listbox. */
  readonly from: number | null
  /** The matching entries, in registration order. */
  readonly items: readonly MenuItem[]
  /** `id`, `class`, `role` and `aria-label`, for the listbox element. */
  readonly attributes: Readonly<Record<string, string>>
}

type Entry = {
  readonly id: string
  readonly label: string
  readonly icon: string | undefined
  readonly search: readonly string[]
  readonly command: Command
  readonly when: ((state: EditorState) => boolean) | undefined
}

type Internal = {
  /** The entries listed on the state where the menu opened; computed when it opens. */
  readonly entries?: readonly Entry[]
  readonly from: number | null
  readonly query: string
  readonly matches: readonly Entry[]
  readonly active: number
}

type Meta = { open: number } | { close: true; selected?: true } | { active: number }

const CLOSED: Internal = Object.freeze({ from: null, query: '', matches: [], active: -1 })
const key = new PluginKey<Internal>('belisama-menu')

/** Case and accents ignored (FR-L2). */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const isCode = (state: EditorState, pos: number) => {
  const $pos = state.doc.resolve(pos)
  const marks = state.storedMarks ?? $pos.marks()
  return Boolean($pos.parent.type.spec.code) || marks.some((mark) => mark.type.spec.code)
}

/** `/` opens the menu at the start of a text block or after white space, outside code (FR-L1). */
function opensAt(state: EditorState, pos: number): boolean {
  const $pos = state.doc.resolve(pos)
  // Not in code, nor in an isolating textblock such as a caption (ADR 0004, section 5).
  if (!$pos.parent.isTextblock || $pos.parent.type.spec.isolating || isCode(state, pos))
    return false
  const before = $pos.parent.textBetween(0, $pos.parentOffset, undefined, '\n')
  return before === '' || /\s$/.test(before)
}

/**
 * Whether a node between the caret's textblock and its nearest isolating ancestor, that one
 * included, can take one more block beside its child on the caret's path: a quote's body can, a
 * table cell that holds one paragraph cannot.
 */
function holdsBlocks({ selection: { $from }, schema }: EditorState): boolean {
  const blocks = Object.values(schema.nodes).filter((type) => type.isInGroup('block'))
  for (let depth = $from.depth - 1; depth > 0; depth--) {
    const [node, at] = [$from.node(depth), $from.index(depth)]
    if (blocks.some((type) => [at, at + 1].some((i) => node.canReplaceWith(i, i, type))))
      return true
    if (node.type.spec.isolating) return false
  }
  return true
}

/** The entry's label for these strings; a configuration error when it fails or gives no text. */
function labelOf(
  name: string,
  id: string,
  label: string | ((strings: Readonly<Strings>) => string),
  strings: Readonly<Strings>,
): string {
  let text: unknown
  try {
    text = typeof label === 'function' ? label(strings) : label
  } catch (error) {
    throw new ConfigurationError(
      `${name}: the label of the slash entry "${id}" failed: ${(error as Error).message}`,
      { cause: error },
    )
  }
  if (typeof text !== 'string' || text === '') {
    throw new ConfigurationError(`${name}: the label of the slash entry "${id}" must give a text`)
  }
  return text
}

export type MenuOptions = {
  readonly definitions: readonly Definition[]
  readonly strings: Readonly<Strings>
  readonly idPrefix: string
  readonly onMenu: ((state: MenuState) => void) | undefined
  readonly announce: (text: string) => void
}

export type Menu = {
  readonly plugin: Plugin
  state(view: EditorView): MenuState
  /** Removes `/query` and runs the entry, in one transaction that starts an undo step (FR-L4). */
  select(view: EditorView, id: string): boolean
  close(view: EditorView): void
}

export function slashMenu(options: MenuOptions): Menu {
  const { strings, idPrefix } = options
  const entries: Entry[] = options.definitions.flatMap((definition) =>
    definition.kind === 'node'
      ? (definition.slash ?? []).map((entry) => {
          const label = labelOf(definition.name, entry.id, entry.label, strings)
          return {
            id: entry.id,
            label,
            icon: entry.icon,
            search: [label, ...(entry.keywords ?? [])].map(fold),
            command: entry.command,
            when: entry.when,
          }
        })
      : [],
  )
  const listboxId = `${idPrefix}-menu`
  const optionId = (id: string) => `${idPrefix}-option-${id}`

  /** The menu after a change: `/` still at `from`, the caret after it in the same text block. */
  const follow = (value: Internal, from: number, state: EditorState): Internal => {
    const { selection, doc } = state
    if (!selection.empty || from + 1 > selection.head) return CLOSED
    const $from = doc.resolve(from)
    if (!$from.sameParent(selection.$head) || doc.textBetween(from, from + 1) !== '/') return CLOSED
    const query = doc.textBetween(from + 1, selection.head, undefined, '\n')
    if (/^\s|\n/.test(query)) return CLOSED
    if (value.from !== null && query === value.query) {
      return from === value.from ? value : { ...value, from }
    }
    const folded = fold(query)
    const listed = value.entries ?? entries.filter((e) => e.when?.(state) ?? holdsBlocks(state))
    const matches = listed.filter((entry) => entry.search.some((text) => text.includes(folded)))
    return { entries: listed, from, query, matches, active: matches.length > 0 ? 0 : -1 }
  }

  const internal = (state: EditorState): Internal => key.getState(state) ?? CLOSED
  const send = (view: EditorView, meta: Meta) => view.dispatch(view.state.tr.setMeta(key, meta))

  const select = (view: EditorView, id: string): boolean => {
    const { from, matches } = internal(view.state)
    const entry = matches.find((candidate) => candidate.id === id)
    if (from === null || !entry) return false
    const { state } = view
    const { head } = state.selection
    let inner: Transaction | undefined
    const applies = entry.command(
      state.apply(state.tr.delete(from, head)),
      (tr) => {
        inner = tr
      },
      view,
    )
    if (!applies || !inner) return false
    const tr = state.tr.delete(from, head)
    for (const step of inner.steps) tr.step(step)
    if (inner.selectionSet) tr.setSelection(inner.selection.map(tr.doc, StepMap.empty))
    if (inner.storedMarksSet) tr.setStoredMarks(inner.storedMarks)
    view.dispatch(closeHistory(tr).setMeta(key, { close: true, selected: true }).scrollIntoView())
    return true
  }

  const publicState = (value: Internal): MenuState => ({
    open: value.from !== null,
    query: value.query,
    from: value.from,
    items: value.matches.map((entry, index) => ({
      id: entry.id,
      label: entry.label,
      icon: entry.icon,
      active: index === value.active,
      attributes: {
        id: optionId(entry.id),
        class: 'belisama-menu-option',
        role: 'option',
        'aria-selected': String(index === value.active),
      },
    })),
    attributes: {
      id: listboxId,
      class: 'belisama-menu',
      role: 'listbox',
      'aria-label': strings.menuLabel,
    },
  })

  const plugin = new Plugin<Internal>({
    key,
    state: {
      init: () => CLOSED,
      apply(tr, value, _before, state) {
        const meta = tr.getMeta(key) as Meta | undefined
        if (meta && 'close' in meta) return CLOSED
        if (meta && 'open' in meta) return follow(CLOSED, meta.open, state)
        if (value.from === null) return value
        const next = follow(value, tr.mapping.map(value.from), state)
        return meta && 'active' in meta && next.from !== null
          ? { ...next, active: meta.active }
          : next
      },
    },
    // What is typed after a selection starts a new undo step too (FR-L4).
    appendTransaction: (transactions, _before, state) =>
      transactions.some(
        (tr) => (tr.getMeta(key) as Meta | undefined) && 'selected' in tr.getMeta(key),
      )
        ? closeHistory(state.tr)
        : null,
    props: {
      handleTextInput(view, from, _to, text, insert) {
        if (text !== '/' || view.composing || !opensAt(view.state, from)) return false
        view.dispatch(insert().setMeta(key, { open: from }))
        return true
      },
      handleKeyDown(view, event) {
        const { from, matches, active } = internal(view.state)
        const composing = event.isComposing || event.keyCode === 229 || view.composing
        const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        if (from === null || composing || modified) return false
        if (event.key === 'Escape') {
          send(view, { close: true })
          return true
        }
        if (matches.length === 0) return false
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const next =
            event.key === 'ArrowDown'
              ? Math.min(active + 1, matches.length - 1)
              : Math.max(active - 1, 0)
          if (next !== active) send(view, { active: next })
          return true
        }
        if (event.key === 'Enter') {
          select(view, (matches[active] as Entry).id)
          return true
        }
        return false
      },
      handleDOMEvents: {
        blur(view) {
          // Only a real loss of focus closes the menu: a blur may fire while the focus stays.
          if (internal(view.state).from !== null && !view.hasFocus()) send(view, { close: true })
          return false
        },
      },
      attributes(state): Record<string, string> {
        const { from, matches, active } = internal(state)
        if (from === null) return {}
        const current = matches[active]
        return {
          'aria-controls': listboxId,
          'aria-autocomplete': 'list',
          ...(current && { 'aria-activedescendant': optionId(current.id) }),
        }
      },
    },
    view: () => ({
      update(view, previous) {
        const before = internal(previous)
        const after = internal(view.state)
        if (before === after) return
        if (before.from === null && after.from !== null) {
          options.announce(strings.menuOpened(after.matches.length))
        } else if (before.from !== null && after.from === null) {
          options.announce(strings.menuClosed)
        } else if (before.matches.length !== after.matches.length) {
          options.announce(strings.menuResults(after.matches.length))
        }
        options.onMenu?.(publicState(after))
      },
    }),
  })

  return {
    plugin,
    state: (view) => publicState(internal(view.state)),
    select,
    close: (view) => {
      if (internal(view.state).from !== null) send(view, { close: true })
    },
  }
}
