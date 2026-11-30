// SPDX-License-Identifier: CECILL-C
// Helpers for behaviour tests: JSON builders, an editor on a fresh mount, selections by text,
// typing through the input rules, synthetic key presses and a count of dispatched transactions.
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { createEditor, type Editor, type EditorOptions, type NodeJSON } from '../../src/index.ts'
import { testWindow } from './dom.ts'

type Mark = { type: string; attrs?: Record<string, unknown> }
export const text = (value: string, ...marks: Mark[]): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 && { marks }),
})
const node =
  (type: string) =>
  (...content: NodeJSON[]): NodeJSON => ({ type, ...(content.length > 0 && { content }) })
const textNodes = (content: Array<NodeJSON | string>) =>
  content.map((item) => (typeof item === 'string' ? text(item) : item))
export const p = (...content: Array<NodeJSON | string>) => node('paragraph')(...textNodes(content))
export const h = (level: number, ...content: Array<NodeJSON | string>): NodeJSON => ({
  ...node('heading')(...textNodes(content)),
  attrs: { level },
})
export const quote = node('blockquote')
export const ul = node('bullet_list')
export const ol = (...content: NodeJSON[]): NodeJSON => ({
  ...node('ordered_list')(...content),
  attrs: { order: 1 },
})
export const li = node('list_item')
export const hr: NodeJSON = { type: 'horizontal_rule' }
export const br: NodeJSON = { type: 'hard_break' }
export const doc = node('doc')
export const strong: Mark = { type: 'strong' }
export const em: Mark = { type: 'em' }
export const code: Mark = { type: 'code' }
export const link = (href: string, title: string | null = null): Mark => ({
  type: 'link',
  attrs: { href, title },
})

const opened: Editor[] = []

/** An editor on a fresh mount with the id `article`; `closeAll` destroys it. */
export function open(content?: NodeJSON, options: Partial<EditorOptions> = {}): Editor {
  const mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  try {
    const editor = createEditor({ mount, ...(content && { content }), ...options })
    opened.push(editor)
    return editor
  } catch (error) {
    mount.remove()
    throw error
  }
}

export function closeAll(): void {
  for (const editor of opened.splice(0)) {
    const mount = editor.view.dom.parentElement
    editor.destroy()
    mount?.remove()
  }
}

/** The document position where `needle` starts, searching the text nodes. */
export function find(editor: Editor, needle: string): number {
  let found = -1
  editor.view.state.doc.descendants((child, pos) => {
    if (found >= 0) return false
    const index = child.isText ? (child.text ?? '').indexOf(needle) : -1
    if (index >= 0) found = pos + index
    return true
  })
  if (found < 0) throw new Error(`text not found: ${needle}`)
  return found
}

/** Selects `needle`, or puts the caret `at` an offset inside it (0: before its first character). */
export function select(editor: Editor, needle: string, at?: number): void {
  const { view } = editor
  const from = find(editor, needle)
  const selection =
    at === undefined
      ? TextSelection.create(view.state.doc, from, from + needle.length)
      : TextSelection.create(view.state.doc, from + at)
  view.dispatch(view.state.tr.setSelection(selection))
}

/** Selects the first node of `type` as a node selection. */
export function selectNode(editor: Editor, type: string): void {
  const { view } = editor
  let found = -1
  view.state.doc.descendants((child, pos) => {
    if (found < 0 && child.type.name === type) found = pos
    return found < 0
  })
  if (found < 0) throw new Error(`node not found: ${type}`)
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, found)))
}

/** Puts the caret at the start of the document's first text block. */
export function caretAtStart(editor: Editor): void {
  const { view } = editor
  view.dispatch(view.state.tr.setSelection(TextSelection.atStart(view.state.doc)))
}

/** Types `text` as the browser's input handling would: input rules first, then plain insertion. */
export function type(editor: Editor, value: string): void {
  const { view } = editor
  for (const char of value) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, char, insert))
    if (!handled) view.dispatch(insert())
  }
}

export type Keys = {
  key: string
  mod?: boolean
  shift?: boolean
  alt?: boolean
  isComposing?: boolean
}

/** Dispatches a keydown on the editable area; returns whether belisama or ProseMirror handled it. */
export function press(editor: Editor, { key, mod, shift, alt, isComposing }: Keys): boolean {
  const event = new testWindow.KeyboardEvent('keydown', {
    key,
    ctrlKey: mod ?? false,
    shiftKey: shift ?? false,
    altKey: alt ?? false,
    isComposing: isComposing ?? false,
    bubbles: true,
    cancelable: true,
  })
  editor.view.dom.dispatchEvent(event as unknown as Event)
  return event.defaultPrevented
}

/** Counts the transactions dispatched from now on. */
export function countDispatches(editor: Editor): { readonly count: number } {
  const { view } = editor
  const counter = { count: 0 }
  const dispatch = view.dispatch.bind(view)
  view.dispatch = (transaction) => {
    counter.count++
    dispatch(transaction)
  }
  return counter
}
