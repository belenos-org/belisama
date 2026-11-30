// SPDX-License-Identifier: CECILL-C
// The figure (ADR 0004, sections 3, 4 and 6): an image with required alternative text, a caption
// as editable content, a credit and dimensions; its node view, keys, Markdown and image picker.
import {
  type Attrs,
  defineNode,
  type ImageChoice,
  type ImagePicker,
  insertBlock,
  type NodeDefinition,
  type NodeViewContext,
  nodeRefusal,
  type Validator,
} from '@belisama/core'
import type { DOMOutputSpec, Node, Schema } from 'prosemirror-model'
import { type Command, type EditorState, NodeSelection, TextSelection } from 'prosemirror-state'
import { askHost } from './ask.ts'
import { type BlockStrings, stringsOf } from './strings.ts'

export type FigureOptions = {
  /** Texts of the node view and the slash entry; English defaults. */
  readonly strings?: Partial<BlockStrings>
  /** The host's image picker; without it, the figure has no slash entry. */
  readonly pickImages?: ImagePicker
  /** The host's rule, run after the figure's own checks: `null` when valid, else a reason. */
  readonly validate?: Validator
}

const isDimension = (value: unknown) =>
  value === null || (typeof value === 'number' && Number.isInteger(value) && value > 0)

/** The figure's own checks; the image source is checked by core first (`resources`). */
function ownRefusal(attrs: Attrs): string | null {
  if (typeof attrs.alt !== 'string' || attrs.alt.trim() === '') {
    return 'alt must be a text that is not blank'
  }
  if (typeof attrs.credit !== 'string') return 'credit must be a text'
  if (!isDimension(attrs.width)) return 'width must be a positive whole number or null'
  if (!isDimension(attrs.height)) return 'height must be a positive whole number or null'
  return null
}

/** A figure made from a host's image, or `null` when it cannot be made; not yet validated. */
export function figureNode(schema: Schema, image: unknown): Node | null {
  const type = schema.nodes.figure
  if (!type || typeof image !== 'object' || image === null) return null
  const { src, alt, caption, credit, width, height } = image as Partial<ImageChoice>
  if (caption !== undefined && typeof caption !== 'string') return null
  try {
    return type.create(
      { src, alt, credit: credit ?? '', width: width ?? null, height: height ?? null },
      caption ? schema.text(caption) : null,
    )
  } catch {
    return null // a required attribute is missing
  }
}

/** The figure under the selection: selected as a node, or holding the caret in its caption. */
function figureAt(state: EditorState): { pos: number; node: Node } | null {
  const { selection } = state
  if (selection instanceof NodeSelection && selection.node.type.name === 'figure') {
    return { pos: selection.from, node: selection.node }
  }
  const { $from } = selection
  return $from.parent.type.name === 'figure' ? { pos: $from.before(), node: $from.parent } : null
}

/** Sets attributes of the figure at `pos`, refused when the result is invalid. */
const setAttrsAt =
  (pos: () => number | undefined, attrs: Readonly<Record<string, unknown>>): Command =>
  (state, dispatch) => {
    const at = pos()
    const node = at === undefined ? null : state.doc.nodeAt(at)
    if (at === undefined || !node || node.type.name !== 'figure') return false
    const next = { ...node.attrs, ...attrs }
    let checked: Node
    try {
      checked = node.type.create(next, node.content)
    } catch {
      return false
    }
    if (nodeRefusal(checked) !== null) return false
    dispatch?.(state.tr.setNodeMarkup(at, null, next))
    return true
  }

/** Inserts the figure of a host's image at the selection, never inside a caption. */
export const insertFigure = (image: unknown): Command =>
  insertBlock((schema) => figureNode(schema, image))

/** Sets attributes of the selected figure, or of the figure holding the caret. */
export const setFigure =
  (attrs: Readonly<Record<string, unknown>>): Command =>
  (state, dispatch, view) => {
    const found = figureAt(state)
    return found ? setAttrsAt(() => found.pos, attrs)(state, dispatch, view) : false
  }

/** Enter in a caption: a paragraph after the figure, or after its gallery, with the caret in it. */
const leaveCaption: Command = (state, dispatch, view) =>
  state.selection.$from.parent.type.name === 'figure' &&
  insertBlock((schema) => schema.nodes.paragraph?.create() ?? null, 'inside')(state, dispatch, view)

/** Tab from a caption or a selected figure: focus its alternative-text field. */
const toFields: Command = (state, dispatch, view) => {
  const found = figureAt(state)
  const dom = found && view ? (view.nodeDOM(found.pos) as HTMLElement | null) : null
  const field = dom?.querySelector<HTMLInputElement>('input.belisama-figure-alt-field')
  if (!field) return false
  if (dispatch) field.focus()
  return true
}

/** Asks the host's picker for images, then inserts what `insert` makes of a non-empty answer. */
export const pickInto = (
  pickImages: ImagePicker,
  multiple: boolean,
  insert: (images: readonly ImageChoice[]) => Command,
  name: string,
): Command =>
  askHost<readonly ImageChoice[]>(
    () => pickImages({ multiple }),
    (images) => (Array.isArray(images) && images.length > 0 ? insert(images) : null),
    name,
  )

const dimension = (value: string | null): number | null =>
  value !== null && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null

/** The attributes of a pasted figure or image, or `false` without a source or alternative text. */
function attrsFromDOM(dom: HTMLElement): Attrs | false {
  const img = dom.tagName === 'IMG' ? dom : dom.querySelector('img')
  const src = img?.getAttribute('src')
  const alt = img?.getAttribute('alt')
  if (!img || !src || !alt?.trim()) return false
  return {
    src,
    alt,
    credit: dom.querySelector('.belisama-figure-credit')?.textContent ?? '',
    width: dimension(img.getAttribute('width')),
    height: dimension(img.getAttribute('height')),
  }
}

/** Elements that sit in a line of text; an image beside text or one of them is not a figure. */
const INLINE = new Set(
  'A ABBR B BDI BDO CITE CODE DFN EM FONT I KBD LABEL MARK PICTURE Q S SAMP SMALL SPAN STRONG SUB SUP TIME U VAR'.split(
    ' ',
  ),
)

/** Whether `node`, a sibling of an image, leaves it standing alone: blank text, a break, an image or a block. */
const besideAlone = (node: ChildNode) =>
  node.nodeType === 3
    ? (node.textContent ?? '').trim() === ''
    : node.nodeType !== 1 ||
      !INLINE.has(node.nodeName) ||
      // An empty wrapper (Word's `<span><o:p></o:p></span>`, a `&nbsp;`) is not text.
      ((node.textContent ?? '').trim() === '' && !(node as Element).querySelector('img'))

/**
 * Whether a pasted image stands alone in its block, through inline wrappers that hold only it
 * (`<p><span><img></span></p>`): only then is it a figure (ADR 0004, section 6). An image in a
 * line of text — an emoji, an icon, a tracking pixel — is dropped, and the line stays whole.
 */
function standsAlone(img: HTMLElement): boolean {
  let element: Element = img
  const only = (inside: Element) =>
    [...(inside.parentElement?.childNodes ?? [])].every(
      (node) => node === inside || besideAlone(node),
    )
  while (element.parentElement && INLINE.has(element.parentElement.nodeName) && only(element)) {
    element = element.parentElement
  }
  return only(element)
}

/** The parts a foreign figure may have to be read as one: an image, wrappers and a caption. */
const FIGURE_PARTS = new Set(['IMG', 'PICTURE', 'FIGCAPTION'])
/** Wrappers around the image; they count as parts only when they hold no text of their own. */
const FIGURE_WRAPPERS = new Set(['A', 'SPAN', 'DIV'])

/** A pasted figure: read as one only when it holds an image, wrappers and a caption, nothing else. */
function figureFromDOM(dom: HTMLElement): Attrs | false {
  const part = (child: Element) =>
    FIGURE_PARTS.has(child.nodeName) ||
    (FIGURE_WRAPPERS.has(child.nodeName) && (child.textContent ?? '').trim() === '')
  if (![...dom.children].every(part)) return false
  return attrsFromDOM(dom)
}

/** The caption of a pasted figure, its credit left out; an empty element when it has none. */
function captionOf(dom: HTMLElement): HTMLElement {
  const caption = dom.querySelector('figcaption')
  if (!caption) return dom.ownerDocument.createElement('span')
  const copy = caption.cloneNode(true) as HTMLElement
  for (const credit of copy.querySelectorAll('.belisama-figure-credit')) credit.remove()
  return copy
}

type Token = {
  type: string
  content: string
  children: Token[] | null
  attrGet?: (name: string) => string | null
  attrs?: Array<[string, string]> | null
}
const attrOf = (token: Token, name: string): string | null =>
  token.attrGet?.(name) ?? token.attrs?.find(([key]) => key === name)?.[1] ?? null

/** A paragraph holding exactly one image becomes a figure when the schema accepts it. */
function rewriteImages(tokens: Token[], schema: Schema): Token[] {
  const out: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    const [open, inline, close] = [tokens[i], tokens[i + 1], tokens[i + 2]] as Token[]
    const image = inline?.children?.length === 1 ? inline.children[0] : undefined
    if (
      open?.type === 'paragraph_open' &&
      close?.type === 'paragraph_close' &&
      image?.type === 'image'
    ) {
      const caption = attrOf(image, 'title') ?? ''
      const alt = (image.children ?? []).map((child) => child.content).join('')
      const node = figureNode(schema, { src: attrOf(image, 'src'), alt, caption })
      if (node && nodeRefusal(node) === null) {
        const text = caption ? [{ type: 'text', content: caption, children: null }] : []
        out.push(
          { ...open, type: 'figure_open', meta: node.attrs } as Token,
          { ...(inline as Token), content: caption, children: text },
          { ...close, type: 'figure_close' },
        )
        i += 2
        continue
      }
    }
    if (open) out.push(open)
  }
  return out
}

type Writer = { write(text: string): void; closeBlock(node: Node): void }

/** Line breaks become spaces: a Markdown image holds one line of text. */
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ')

/**
 * `![alt](src "caption")`, escaped so that it reads back the same (ADR 0004, section 6): Markdown
 * punctuation in the alternative text, backslashes and entities everywhere; markdown-it
 * percent-encodes what a URL may not hold.
 */
function writeFigure(state: Writer, node: Node): void {
  const alt = oneLine(String(node.attrs.alt)).replace(/[\\[\]*_`<>&!]/g, '\\$&')
  const src = String(node.attrs.src).replace(/[\\&]/g, '\\$&')
  const destination = /[\s()<>]/.test(src) ? `<${src.replace(/[<>]/g, encodeURIComponent)}>` : src
  let caption = ''
  node.forEach((child) => {
    caption += child.isText ? (child.text ?? '') : ' '
  })
  const title = caption ? ` "${oneLine(caption).replace(/[\\"&]/g, '\\$&')}"` : ''
  state.write(`![${alt}](${destination}${title})`)
  state.closeBlock(node)
}

/** The node view: the image, the caption, and the alternative-text and credit fields. */
function figureView(context: NodeViewContext, strings: Readonly<BlockStrings>, id: string) {
  let { node } = context
  const document = context.view.dom.ownerDocument
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) => {
    const created = document.createElement(tag)
    if (className) created.className = className
    return created
  }
  // The fields sit beside the figure, not in it: a figcaption must stay its first or last child.
  const dom = element('div', 'belisama-figure-view')
  const figureDOM = element('figure', 'belisama-figure')
  const img = element('img')
  // The image loads from the document's address: no referrer, and only when it is shown.
  img.setAttribute('referrerpolicy', 'no-referrer')
  img.setAttribute('loading', 'lazy')
  img.setAttribute('decoding', 'async')
  const caption = element('figcaption', 'belisama-figure-caption')
  const fields = element('div', 'belisama-figure-fields')
  fields.contentEditable = 'false'
  const field = (label: string, className: string, marker?: string) => {
    const wrapper = element('label', 'belisama-figure-field')
    const text = element('span', 'belisama-figure-label')
    text.textContent = label
    if (marker) {
      // Seen, not read: aria-required already says it.
      const seen = element('span', 'belisama-figure-required')
      seen.setAttribute('aria-hidden', 'true')
      seen.textContent = marker
      text.append(' ', seen)
    }
    const input = element('input', className)
    input.type = 'text'
    input.tabIndex = -1
    wrapper.append(text, input)
    fields.append(wrapper)
    return input
  }
  const alt = field(strings.figureAlt, 'belisama-figure-alt-field', strings.figureRequired)
  alt.setAttribute('aria-required', 'true')
  // A polite status, always present so that its message is announced when it appears.
  const error = element('p', 'belisama-figure-error')
  error.id = id
  error.setAttribute('role', 'status')
  fields.append(error)
  const credit = field(strings.figureCredit, 'belisama-figure-credit-field')
  figureDOM.append(img, caption)
  dom.append(figureDOM, fields)

  const show = (current: Node) => {
    for (const name of ['src', 'alt', 'width', 'height'] as const) {
      const value = current.attrs[name]
      const text = value === null ? null : String(value)
      if (text === null) img.removeAttribute(name)
      else if (img.getAttribute(name) !== text) img.setAttribute(name, text)
    }
    if (document.activeElement !== alt) alt.value = String(current.attrs.alt)
    if (document.activeElement !== credit) credit.value = String(current.attrs.credit)
  }
  const invalid = (blank: boolean) => {
    error.textContent = blank ? strings.figureAltRequired : ''
    if (blank) {
      alt.setAttribute('aria-invalid', 'true')
      alt.setAttribute('aria-describedby', id)
    } else {
      alt.removeAttribute('aria-invalid')
      alt.removeAttribute('aria-describedby')
    }
  }
  const commit = (input: HTMLInputElement) => {
    const name = input === alt ? 'alt' : 'credit'
    if (name === 'alt' && input.value.trim() === '') {
      input.value = String(node.attrs.alt) // the last valid text
      invalid(false)
      error.textContent = strings.figureAltRequired // says why, until the next edit
      return
    }
    if (input.value === node.attrs[name]) return
    context.run('setFigure', setAttrsAt(context.getPos, { [name]: input.value }))
  }
  const backToCaption = () => {
    const pos = context.getPos()
    const { view } = context
    if (pos === undefined) return
    view.focus()
    const end = pos + 1 + node.content.size
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)))
  }

  const controller = new AbortController()
  const { signal } = controller
  for (const input of [alt, credit]) {
    input.addEventListener('change', () => commit(input), { signal })
    input.addEventListener(
      'keydown',
      (event) => {
        if (event.isComposing || event.keyCode === 229) return
        if (event.key === 'Enter') {
          event.preventDefault()
          commit(input)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          commit(input)
          backToCaption()
        }
      },
      { signal },
    )
  }
  alt.addEventListener('input', () => invalid(alt.value.trim() === ''), { signal })
  // The fields are tab stops only while one of them has focus; Tab from the caption reaches them.
  const tabStops = (on: boolean) => {
    alt.tabIndex = on ? 0 : -1
    credit.tabIndex = on ? 0 : -1
  }
  fields.addEventListener('focusin', () => tabStops(true), { signal })
  fields.addEventListener(
    'focusout',
    (event) => {
      if (!fields.contains(event.relatedTarget as globalThis.Node | null)) tabStops(false)
    },
    { signal },
  )
  show(node)

  return {
    dom,
    contentDOM: caption,
    update(next: Node) {
      if (next.type !== node.type) return false
      node = next
      show(node)
      return true
    },
    stopEvent: (event: Event) => fields.contains(event.target as globalThis.Node | null),
    ignoreMutation: (mutation: { type: string; target: globalThis.Node }) =>
      mutation.type === 'selection'
        ? fields.contains(mutation.target)
        : !caption.contains(mutation.target),
    destroy: () => controller.abort(),
  }
}

/** The figure's node definition (ADR 0004, section 6). */
export function figure(options: FigureOptions = {}): NodeDefinition {
  const strings = stringsOf(options.strings)
  const host = options.validate
  let views = 0 // ids of the error messages, unique within this definition's editors
  const toDOM = (node: Node): DOMOutputSpec => {
    const { src, alt, credit, width, height } = node.attrs
    const creditSpec: DOMOutputSpec[] = credit
      ? [['small', { class: 'belisama-figure-credit' }, String(credit)]]
      : []
    return [
      'figure',
      { class: 'belisama-figure' },
      ['img', { src, alt, width, height }],
      ['figcaption', ['span', { class: 'belisama-figure-caption' }, 0], ...creditSpec],
    ]
  }
  return defineNode({
    name: 'figure',
    spec: {
      group: 'block',
      content: 'inline*',
      isolating: true,
      draggable: false,
      attrs: {
        src: {},
        alt: {},
        credit: { default: '' },
        width: { default: null },
        height: { default: null },
      },
      parseDOM: [
        { tag: 'figure', getAttrs: figureFromDOM, contentElement: captionOf },
        { tag: 'img', getAttrs: (dom) => standsAlone(dom) && attrsFromDOM(dom) },
      ],
      toDOM,
    },
    resources: { src: 'image' },
    validate: (attrs) => ownRefusal(attrs) ?? host?.(attrs) ?? null,
    markdown: {
      parse: { figure: { block: 'figure', getAttrs: (token: { meta: Attrs }) => token.meta } },
      serialize: writeFigure,
      rewrite: (tokens, { schema }) => rewriteImages(tokens as Token[], schema),
    },
    nodeView: (context) =>
      figureView(context, strings, `${context.idPrefix}-figure-error-${++views}`),
    commands: {
      insertFigure: (image: unknown) => insertFigure(image),
      setFigure: (attrs: Readonly<Record<string, unknown>>) => setFigure(attrs),
    },
    keymap: { Enter: leaveCaption, Tab: toFields },
    ...(options.pickImages && {
      slash: [
        {
          id: 'image',
          label: strings.slashImage,
          keywords: ['image', 'photo', 'picture', 'figure'],
          icon: 'image',
          command: pickInto(
            options.pickImages,
            false,
            (images) => insertFigure(images[0]),
            'insertFigure',
          ),
        },
      ],
    }),
  })
}
