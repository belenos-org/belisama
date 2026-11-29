// SPDX-License-Identifier: CECILL-C
// The figure block: insertion, leaving the caption with Enter, and a node view with a labelled,
// required alternative-text field.
import type { Node } from 'prosemirror-model'
import { type Command, TextSelection } from 'prosemirror-state'
import type { EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view'
import { schema } from './schema.ts'
import { isAltText } from './urls.ts'

// feature: figure
export type FigureInput = { src: string; alt: string; caption?: string }

/** Inserts a figure at the selection; refuses an unsafe source or a missing alternative text. */
export const insertFigure =
  ({ src, alt, caption }: FigureInput): Command =>
  (state, dispatch) => {
    const text = caption ? schema.text(caption) : null
    let node: Node
    try {
      node = schema.nodes.figure.create({ src, alt }, schema.nodes.figcaption.create(null, text))
    } catch {
      return false
    }
    dispatch?.(state.tr.replaceSelectionWith(node).scrollIntoView())
    return true
  }

/** Enter in a caption: continue in a new paragraph after the figure. */
export const exitFigure: Command = (state, dispatch) => {
  const { $head } = state.selection
  if ($head.parent.type !== schema.nodes.figcaption) return false
  const after = $head.after($head.depth - 1)
  const tr = state.tr.insert(after, schema.nodes.paragraph.create())
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView())
  return true
}

export class FigureView implements NodeView {
  readonly dom: HTMLElement
  readonly contentDOM: HTMLElement
  private readonly image: HTMLImageElement
  private readonly field: HTMLInputElement

  constructor(
    private node: Node,
    view: EditorView,
    getPos: () => number | undefined,
    altLabel: string,
  ) {
    const doc = view.dom.ownerDocument
    this.dom = doc.createElement('figure')
    this.image = doc.createElement('img')
    const label = doc.createElement('div')
    label.contentEditable = 'false'
    this.field = doc.createElement('input')
    this.field.type = 'text'
    this.field.setAttribute('aria-label', altLabel)
    this.field.setAttribute('aria-required', 'true')
    this.field.addEventListener('change', () => {
      const alt = this.field.value
      const pos = getPos()
      this.field.setAttribute('aria-invalid', String(!isAltText(alt)))
      if (!isAltText(alt) || pos === undefined) return
      view.dispatch(view.state.tr.setNodeAttribute(pos, 'alt', alt))
    })
    label.append(this.field)
    this.contentDOM = doc.createElement('div')
    this.dom.append(this.image, label, this.contentDOM)
    this.render()
  }

  private render(): void {
    this.image.src = this.node.attrs.src
    this.image.alt = this.node.attrs.alt
    this.field.value = this.node.attrs.alt
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  stopEvent(event: Event): boolean {
    return event.target === this.field
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target)
  }
}
