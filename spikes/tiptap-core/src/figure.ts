// SPDX-License-Identifier: CECILL-C
// The figure block as a Tiptap node: schema, parse and render rules, Markdown mapping, commands,
// Enter to leave the caption, and a node view with a labelled, required alternative-text field.
import { type MarkdownParseHelpers, type MarkdownToken, Node } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view'
import { isAltText, isSafeImageSrc } from './urls.ts'

// feature: figure
export type FigureInput = { src: string; alt: string; caption?: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    figure: {
      insertFigure: (figure: FigureInput) => ReturnType
      exitFigure: () => ReturnType
    }
  }
}

export const required =
  (test: (value: unknown) => boolean, message: string) =>
  (value: unknown): void => {
    if (!test(value)) throw new RangeError(message)
  }

/** Attributes of a figure from an `<img>`, or `false` when it is unsafe or has no alt text. */
const imageAttrs = (img: Element | null) => {
  const src = img?.getAttribute('src')
  const alt = img?.getAttribute('alt')
  return isSafeImageSrc(src) && isAltText(alt) ? { src, alt } : false
}

const escapeTitle = (text: string) => text.replace(/["\\]/g, '\\$&')
const escapeAlt = (text: string) => text.replace(/[[\]]/g, '\\$&')

/** A figure from a Markdown image (`![alt](src "caption")`), or `null` when unsafe or without alt. */
export const figureFromImage = (token: MarkdownToken, h: MarkdownParseHelpers) =>
  isSafeImageSrc(token.href) && isAltText(token.text)
    ? h.createNode('figure', { src: token.href, alt: token.text }, [
        h.createNode('figcaption', {}, token.title ? [h.createTextNode(token.title)] : []),
      ])
    : null

export const Figcaption = Node.create({
  name: 'figcaption',
  content: 'text*',
  marks: '',
  parseHTML: () => [{ tag: 'figcaption' }],
  renderHTML: () => ['figcaption', 0],
})

export const Figure = Node.create<{ altLabel: string }>({
  name: 'figure',
  group: 'block',
  content: 'figcaption',
  defining: true,
  isolating: true,
  priority: 1000,

  addOptions: () => ({ altLabel: 'Alternative text (required)' }),

  addAttributes: () => ({
    src: { isRequired: true, rendered: false, validate: required(isSafeImageSrc, 'unsafe source') },
    alt: { isRequired: true, rendered: false, validate: required(isAltText, 'alt text required') },
  }),

  parseHTML: () => [
    {
      tag: 'figure',
      getAttrs: (dom) => imageAttrs(dom.querySelector('img')),
      contentElement: (dom) =>
        dom.querySelector('figcaption') ?? dom.ownerDocument.createElement('figcaption'),
    },
    { tag: 'img[src]', getAttrs: imageAttrs },
  ],

  renderHTML: ({ node }) => ['figure', ['img', { src: node.attrs.src, alt: node.attrs.alt }], 0],

  renderMarkdown: (node) => {
    const caption = (node.content?.[0]?.content ?? []).map((t) => t.text ?? '').join('')
    const src = String(node.attrs?.src).replace(/[()\s]/g, encodeURIComponent)
    const title = caption ? ` "${escapeTitle(caption)}"` : ''
    return `![${escapeAlt(String(node.attrs?.alt))}](${src}${title})`
  },

  addCommands: () => ({
    insertFigure:
      ({ src, alt, caption }) =>
      ({ commands }) =>
        isSafeImageSrc(src) &&
        isAltText(alt) &&
        commands.insertContent({
          type: 'figure',
          attrs: { src, alt },
          content: [
            { type: 'figcaption', content: caption ? [{ type: 'text', text: caption }] : [] },
          ],
        }),
    exitFigure:
      () =>
      ({ state, tr, dispatch }) => {
        const { $head } = state.selection
        if ($head.parent.type.name !== 'figcaption') return false
        const after = $head.after($head.depth - 1)
        if (dispatch) {
          tr.insert(after, state.schema.node('paragraph'))
          tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()
        }
        return true
      },
  }),

  addKeyboardShortcuts() {
    return { Enter: () => this.editor.commands.exitFigure() }
  },

  addNodeView() {
    return ({ node, view, getPos }) => new FigureView(node, view, getPos, this.options.altLabel)
  },
})

class FigureView implements NodeView {
  readonly dom: HTMLElement
  readonly contentDOM: HTMLElement
  private readonly image: HTMLImageElement
  private readonly field: HTMLInputElement

  constructor(
    private node: ProseMirrorNode,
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

  update(node: ProseMirrorNode): boolean {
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
