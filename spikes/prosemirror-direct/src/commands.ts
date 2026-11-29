// SPDX-License-Identifier: CECILL-C
// Commands of the feature set, their keymap and their input rules.
import { chainCommands, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import { redo, undo } from 'prosemirror-history'
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  undoInputRule,
  wrappingInputRule,
} from 'prosemirror-inputrules'
import type { MarkType, Node, NodeType } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import type { Command, EditorState, Plugin } from 'prosemirror-state'
import { exitFigure } from './figure.ts'
import { schema } from './schema.ts'
import { isSafeLinkHref } from './urls.ts'

const { nodes, marks } = schema

// feature: structure
/** The closest ancestor of the selection that matches, with its position. */
function ancestor(state: EditorState, test: (node: Node) => boolean) {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (test(node)) return { node, pos: $from.before(depth) }
  }
  return null
}

const toggleHeading =
  (level: number): Command =>
  (state, dispatch) =>
    state.selection.$from.parent.hasMarkup(nodes.heading, { level })
      ? setBlockType(nodes.paragraph)(state, dispatch)
      : setBlockType(nodes.heading, { level })(state, dispatch)

const toggleList =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const list = ancestor(
      state,
      (n) => n.type === nodes.bullet_list || n.type === nodes.ordered_list,
    )
    if (!list) return wrapInList(type)(state, dispatch)
    if (list.node.type === type) return liftListItem(nodes.list_item)(state, dispatch)
    dispatch?.(state.tr.setNodeMarkup(list.pos, type))
    return true
  }

const toggleBlockquote: Command = (state, dispatch) =>
  ancestor(state, (n) => n.type === nodes.blockquote)
    ? lift(state, dispatch)
    : wrapIn(nodes.blockquote)(state, dispatch)

// feature: inline
export const setLink =
  (href: string): Command =>
  (state, dispatch) => {
    const { from, to, empty } = state.selection
    if (empty || !isSafeLinkHref(href)) return false
    dispatch?.(state.tr.addMark(from, to, marks.link.create({ href })))
    return true
  }

export const commands = {
  // feature: inline
  bold: toggleMark(marks.strong),
  italic: toggleMark(marks.em),
  // feature: structure
  paragraph: setBlockType(nodes.paragraph),
  heading1: toggleHeading(1),
  heading2: toggleHeading(2),
  heading3: toggleHeading(3),
  bulletList: toggleList(nodes.bullet_list),
  orderedList: toggleList(nodes.ordered_list),
  blockquote: toggleBlockquote,
  // feature: history
  undo,
  redo,
} satisfies Record<string, Command>

// feature: keyboard
export const keys: Record<string, Command> = {
  'Mod-b': commands.bold,
  'Mod-i': commands.italic,
  'Mod-Alt-0': commands.paragraph,
  'Mod-Alt-1': commands.heading1,
  'Mod-Alt-2': commands.heading2,
  'Mod-Alt-3': commands.heading3,
  'Mod-Shift-8': commands.bulletList,
  'Mod-Shift-7': commands.orderedList,
  'Mod-Shift-b': commands.blockquote,
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  Enter: chainCommands(exitFigure, splitListItem(nodes.list_item)),
  Tab: sinkListItem(nodes.list_item),
  'Shift-Tab': liftListItem(nodes.list_item),
  Backspace: undoInputRule,
}

// feature: keyboard
/** `**text**`-style rule: replaces the delimited text with the same text under `type`. */
const markRule = (delimiter: string, type: MarkType) => {
  const d = delimiter.replace(/[*]/g, '\\$&')
  const c = `[^${delimiter[0]}\\s]`
  const pattern = new RegExp(`(?:^|\\s)(${d}(${c}(?:[^${delimiter[0]}]*${c})?)${d})$`)
  return new InputRule(pattern, (state, match, start, end) => {
    const [full, delimited = '', inner = ''] = match
    const from = start + full.indexOf(delimited)
    return state.tr
      .replaceWith(from, end, schema.text(inner, [type.create()]))
      .removeStoredMark(type)
  })
}

export const rules: Plugin = inputRules({
  rules: [
    textblockTypeInputRule(/^(#{1,3})\s$/, nodes.heading, (m) => ({ level: m[1]?.length })),
    wrappingInputRule(/^\s*[-+*]\s$/, nodes.bullet_list),
    wrappingInputRule(/^(\d+)\.\s$/, nodes.ordered_list, (m) => ({ order: Number(m[1]) })),
    wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
    markRule('**', marks.strong),
    markRule('__', marks.strong),
    markRule('*', marks.em),
    markRule('_', marks.em),
  ],
})
