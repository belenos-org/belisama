// SPDX-License-Identifier: CECILL-C
// Helpers of the blocks' tests: an editor with the blocks, documents in canonical JSON, and the
// keys and composition events that a browser would send.
import { createEditor, type Editor, type EditorOptions, type NodeJSON } from '@belisama/core'
import { TextSelection } from 'prosemirror-state'
import { testWindow } from './dom.ts'

export const text = (value: string, ...marks: Array<{ type: string }>): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 && { marks }),
})
const node =
  (type: string) =>
  (...content: Array<NodeJSON | string>): NodeJSON => {
    // An empty string stands for no text: ProseMirror has no empty text node.
    const children = content.filter((child) => child !== '')
    return {
      type,
      ...(children.length > 0 && {
        content: children.map((child) => (typeof child === 'string' ? text(child) : child)),
      }),
    }
  }
export const doc = node('doc')
export const p = node('paragraph')
export const ul = node('bullet_list')
export const li = node('list_item')
export const br: NodeJSON = { type: 'hard_break' }
export const strong = { type: 'strong' }

const opened: Editor[] = []

/** An editor on a fresh mount with the id `article`; `closeAll` destroys it. */
export function open(content: NodeJSON, options: Partial<EditorOptions> = {}): Editor {
  const mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  try {
    const editor = createEditor({ mount, content, ...options })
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

/** The position of the first node of `type`. */
export function positionOf(editor: Editor, type: string, nth = 0): number {
  let found = -1
  let seen = 0
  editor.view.state.doc.descendants((child, pos) => {
    if (found < 0 && child.type.name === type && seen++ === nth) found = pos
    return found < 0
  })
  if (found < 0) throw new Error(`node not found: ${type}`)
  return found
}

/** Puts the caret in the content of the node of `type` at `offset` (`end` for its end). */
export function caretIn(editor: Editor, type: string, offset: number | 'end' = 0, nth = 0): void {
  const { view } = editor
  const pos = positionOf(editor, type, nth)
  const target = view.state.doc.nodeAt(pos)
  const at = pos + 1 + (offset === 'end' ? (target?.content.size ?? 0) : offset)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
}

export type Keys = { key: string; mod?: boolean; shift?: boolean; isComposing?: boolean }

/** Dispatches a keydown on `target` (the editable area by default); returns whether it was handled. */
export function press(editor: Editor, keys: Keys, target: EventTarget = editor.view.dom): boolean {
  const event = new testWindow.KeyboardEvent('keydown', {
    key: keys.key,
    ctrlKey: keys.mod ?? false,
    shiftKey: keys.shift ?? false,
    isComposing: keys.isComposing ?? false,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event as unknown as Event)
  return event.defaultPrevented
}

/** Types `value` as the browser's input handling would: input rules and the menu first. */
export function type(editor: Editor, value: string): void {
  const { view } = editor
  for (const char of value) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, char, insert))
    if (!handled) view.dispatch(insert())
  }
}

export function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  editor.view.dom.dispatchEvent(
    new testWindow.CompositionEvent(phase, { bubbles: true }) as unknown as Event,
  )
}

/** Lets the microtasks queued by the editor, ProseMirror and the pickers run. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

/** Fires a DOM event of `type` on `target`. */
export function fire(target: EventTarget, type: string): void {
  target.dispatchEvent(new testWindow.Event(type, { bubbles: true }) as unknown as Event)
}
