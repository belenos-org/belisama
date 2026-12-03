// SPDX-License-Identifier: CECILL-C
// The placeholder (M6-T3): the host's `strings.placeholder`, shown on an empty document as a node
// decoration of its paragraph (`data-placeholder`, drawn by the stylesheet). A decoration changes
// nothing in the document and dispatches nothing. While a composition is open it never shows: the
// editable area carries `data-belisama-composing` from `compositionstart`, which the stylesheet
// reads at once (ProseMirror ignores attribute changes on its root), and the decoration is left
// out of the states the view takes meanwhile; it is drawn again once the composition has ended.
import type { Node } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { COMPOSITION_EXITS } from './composition.ts'

const COMPOSING = 'data-belisama-composing'

/** Whether the document is one empty paragraph: the only state the placeholder shows in. */
export function isEmptyDocument(doc: Node): boolean {
  const first = doc.firstChild
  return doc.childCount === 1 && first?.type.name === 'paragraph' && first.content.size === 0
}

export function placeholderPlugin(text: string): Plugin {
  let current: EditorView | undefined
  const start = () => current?.dom.setAttribute(COMPOSING, '')
  // After ProseMirror's own listeners: `composing` is up to date in a microtask. It may not
  // update the view when a composition ends without a change, so the decoration is drawn again.
  const end = () =>
    queueMicrotask(() => {
      if (!current || current.composing || !current.dom.hasAttribute(COMPOSING)) return
      current.dom.removeAttribute(COMPOSING)
      if (isEmptyDocument(current.state.doc)) current.setProps({})
    })
  return new Plugin({
    view(view) {
      current = view
      view.dom.addEventListener('compositionstart', start)
      for (const type of COMPOSITION_EXITS) view.dom.addEventListener(type, end)
      return {
        destroy() {
          view.dom.removeEventListener('compositionstart', start)
          for (const type of COMPOSITION_EXITS) view.dom.removeEventListener(type, end)
          view.dom.removeAttribute(COMPOSING)
          if (current === view) current = undefined
        },
      }
    },
    props: {
      decorations(state) {
        const first = state.doc.firstChild
        if (!first || current?.composing || !isEmptyDocument(state.doc)) return null
        const attrs = { class: 'belisama-placeholder', 'data-placeholder': text }
        return DecorationSet.create(state.doc, [Decoration.node(0, first.nodeSize, attrs)])
      },
    },
  })
}
