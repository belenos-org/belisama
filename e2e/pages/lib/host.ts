// SPDX-License-Identifier: CECILL-C
// What the end-to-end pages share (not a page itself: scripts/build-e2e.ts bundles only the files
// at the top of e2e/pages/): the helpers that the tests call through `window.e2e`, over an editor
// made with belisama's public entries only.
import type { Editor, NodeJSON } from '@belisama/core'

type Doc = Editor['view']['state']['doc']
type Sel = Editor['view']['state']['selection']
type TextSelectionClass = { create(doc: Doc, from: number, to?: number): Sel }

/**
 * ProseMirror's TextSelection, taken from a state's selection (a caret in the first paragraph),
 * since the pages import only belisama's public entries; set once an editor exists.
 */
let textSelectionClass: TextSelectionClass | undefined
export const textSelection = (): TextSelectionClass => {
  if (textSelectionClass === undefined) throw new Error('no editor yet')
  return textSelectionClass
}

/** Each text the editor's polite live region receives, in order. */
export function recordAnnouncements(mount: HTMLElement): string[] {
  const announced: string[] = []
  const region = mount.querySelector('.belisama-live') as HTMLElement
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) announced.push(node.textContent ?? '')
    }
  }).observe(region, { childList: true, characterData: true, subtree: true })
  return announced
}

/** The helpers of `window.e2e` for an editor whose first document starts with a paragraph. */
export function helpers(editor: Editor) {
  const { view } = editor
  textSelectionClass ??= view.state.selection.constructor as unknown as TextSelectionClass

  /** The end of the last textblock's text. */
  const endOfText = (): number => {
    let end = 0
    view.state.doc.descendants((node, pos) => {
      if (node.isTextblock) end = pos + 1 + node.content.size
      return true
    })
    return end
  }
  /** Puts the caret at `from`, or selects `from` to `to`, before any composition starts. */
  const select = (from: number, to = from): void => {
    view.focus()
    view.dispatch(view.state.tr.setSelection(textSelection().create(view.state.doc, from, to)))
  }
  return {
    /** Loads a document (a new history), focuses the editor, puts the caret at `at` or the end. */
    load(json: NodeJSON, at?: number): void {
      editor.setJSON(json)
      select(at ?? endOfText())
    },
    select,
    /** Selects the node at `pos` (ProseMirror's NodeSelection, read back from its JSON form). */
    selectNode(pos: number): void {
      const base = Object.getPrototypeOf(textSelection()) as {
        fromJSON(doc: Doc, json: { type: string; anchor: number }): Sel
      }
      view.focus()
      const selection = base.fromJSON(view.state.doc, { type: 'node', anchor: pos })
      view.dispatch(view.state.tr.setSelection(selection))
    },
    /** The position just after the first occurrence of `text` in the document's text nodes. */
    after(text: string): number {
      let found = -1
      view.state.doc.descendants((node, pos) => {
        if (found >= 0) return false
        const index = node.isText ? (node.text ?? '').indexOf(text) : -1
        if (index >= 0) found = pos + index + text.length
        return true
      })
      if (found < 0) throw new Error(`no text "${text}" in the document`)
      return found
    },
    /** A short description of the element that has the focus, for assertions. */
    focused(): string {
      const active = document.activeElement
      if (active === null || active === document.body) return 'body'
      if (active === view.dom) return 'editor'
      return active.id || active.className || active.tagName.toLowerCase()
    },
  }
}
