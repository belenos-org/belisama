// SPDX-License-Identifier: CECILL-C
// Toolbar state and commands (M3-T5: FR-VU4, FR-VU5; ADR 0008, section 10).
import { type Editor, type MenuState, type Outcome, selectionInfo } from '@belisama/core'
import { markRaw, type ShallowRef, shallowReadonly, shallowRef } from 'vue'
import { sameJSON } from './json.ts'

/** A command and its arguments, as `editor.run` and `editor.can` take them. */
export type CommandCall = readonly [name: string, ...args: unknown[]]

/** A node around the selection: its name and a copy of its attributes. */
export type BlockState = {
  readonly name: string
  readonly attrs: Readonly<Record<string, unknown>>
}

/** What `toolbarState` reads: plain values only. */
export type ToolbarState<K extends string> = {
  /** For each key of `commands`, whether its call would apply now. */
  readonly can: Readonly<Record<K, boolean>>
  /** The marks on the selection (core's `selectionInfo`), in the schema's order. */
  readonly marks: readonly string[]
  /** The `href` of the link over the whole selection, otherwise `null`. */
  readonly link: string | null
  /** The nodes around the selection's start, innermost first, the document excluded. */
  readonly blocks: readonly BlockState[]
  /** The node selected as a whole (a rule, an image), otherwise `null`. */
  readonly selected: BlockState | null
  /** The slash menu's state. */
  readonly menu: MenuState
}

/** The listeners `useEditorState` needs on `BelisamaEditor`: spread them on the component. */
export type EditorBinding = {
  readonly onReady: (editor: Editor) => void
  readonly onUpdate: (editor: Editor) => void
  readonly onDestroy: () => void
}

/** What `useEditorState` returns. */
export type EditorStateHandle<T> = {
  /**
   * `read(editor)`, replaced only when it changes; `undefined` until the editor is ready and
   * again once it is destroyed.
   */
  readonly state: Readonly<ShallowRef<T | undefined>>
  /** The editor, from ready until it is destroyed. */
  readonly editor: Readonly<ShallowRef<Editor | undefined>>
  /** Spread on `BelisamaEditor`. */
  readonly bind: EditorBinding
  /** Runs a command through `editor.run`; `'refused'` before the editor is ready. */
  run(name: string, ...args: unknown[]): Outcome
}

/**
 * Follows an editor's state for Vue: `read` runs when the editor is ready and after each of its
 * states, and `state` holds its result, replaced only when it is not JSON-equal to the previous
 * one, so that what renders it re-renders only for a change. `read` must only read the editor.
 */
export function useEditorState<T>(read: (editor: Editor) => T): EditorStateHandle<T> {
  const state = shallowRef<T>()
  const editor = shallowRef<Editor>()
  const follow = (current: Editor) => {
    const next = read(current)
    if (state.value === undefined || !sameJSON(state.value, next)) state.value = next
  }
  return {
    state: shallowReadonly(state),
    editor: shallowReadonly(editor),
    bind: {
      onReady: (current) => {
        editor.value = markRaw(current) // never made reactive, even inside a reactive object
        follow(current)
      },
      onUpdate: follow,
      onDestroy: () => {
        editor.value = undefined
        state.value = undefined
      },
    },
    run: (name, ...args) => editor.value?.run(name, ...args) ?? 'refused',
  }
}

/**
 * The state a toolbar shows, for `useEditorState`. `commands` names the calls it offers, such
 * as `{ bold: ['toggleStrong'], h1: ['setHeading', 1] }`.
 */
export function toolbarState<K extends string>(
  editor: Editor,
  commands: Readonly<Record<K, CommandCall>>,
): ToolbarState<K> {
  const can = {} as Record<K, boolean>
  for (const key of Object.keys(commands) as K[]) {
    const [name, ...args] = commands[key]
    can[key] = editor.can(name, ...args)
  }
  const { marks, link } = selectionInfo(editor)
  const { selection } = editor.view.state
  const { $from } = selection
  const blocks: BlockState[] = []
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    blocks.push({ name: node.type.name, attrs: { ...node.attrs } })
  }
  // A NodeSelection carries its node; the adapter does not import prosemirror-state to ask.
  const node = 'node' in selection ? (selection.node as typeof $from.parent) : undefined
  const selected = node ? { name: node.type.name, attrs: { ...node.attrs } } : null
  return { can, marks: [...marks], link, blocks, selected, menu: editor.menu.state() }
}
