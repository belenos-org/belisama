// SPDX-License-Identifier: CECILL-C
// The spike's schema: paragraphs, headings 1 to 3, blockquote, bullet and ordered lists, strong,
// emphasis, links and a figure (image, required alternative text, plain-text caption).
import { type DOMOutputSpec, type MarkSpec, type NodeSpec, Schema } from 'prosemirror-model'
import { marks as basicMarks, nodes as basicNodes } from 'prosemirror-schema-basic'
import { bulletList, listItem, orderedList } from 'prosemirror-schema-list'
import { isAltText, isSafeImageSrc, isSafeLinkHref } from './urls.ts'

// feature: json
const assert =
  (test: (value: unknown) => boolean, message: string) =>
  (value: unknown): void => {
    if (!test(value)) throw new RangeError(message)
  }

// feature: structure
const LEVELS = [1, 2, 3]

const heading: NodeSpec = {
  attrs: { level: { default: 1, validate: assert((l) => LEVELS.includes(l as number), 'level') } },
  content: 'inline*',
  group: 'block',
  defining: true,
  parseDOM: LEVELS.map((level) => ({ tag: `h${level}`, attrs: { level } })),
  toDOM: (node): DOMOutputSpec => [`h${node.attrs.level}`, 0],
}

// feature: inline
const link: MarkSpec = {
  attrs: {
    href: { validate: assert(isSafeLinkHref, 'unsafe link') },
    title: { default: null, validate: 'string|null' },
  },
  inclusive: false,
  parseDOM: [
    {
      tag: 'a[href]',
      getAttrs: (dom) => {
        const href = dom.getAttribute('href')
        return isSafeLinkHref(href) ? { href, title: dom.getAttribute('title') } : false
      },
    },
  ],
  toDOM: (mark): DOMOutputSpec => ['a', { href: mark.attrs.href, title: mark.attrs.title }, 0],
}

// feature: figure
/** Attributes of a figure from an `<img>`, or `false` when it is unsafe or has no alt text. */
const imageAttrs = (img: Element | null) => {
  const src = img?.getAttribute('src')
  const alt = img?.getAttribute('alt')
  return isSafeImageSrc(src) && isAltText(alt) ? { src, alt } : false
}

const figure: NodeSpec = {
  attrs: {
    src: { validate: assert(isSafeImageSrc, 'unsafe image source') },
    alt: { validate: assert(isAltText, 'alternative text is required') },
  },
  content: 'figcaption',
  group: 'block',
  defining: true,
  isolating: true,
  parseDOM: [
    {
      tag: 'figure',
      getAttrs: (dom) => imageAttrs(dom.querySelector('img')),
      contentElement: (dom) =>
        dom.querySelector('figcaption') ?? dom.ownerDocument.createElement('figcaption'),
    },
    { tag: 'img[src]', getAttrs: imageAttrs },
  ],
  toDOM: (node): DOMOutputSpec => [
    'figure',
    ['img', { src: node.attrs.src, alt: node.attrs.alt }],
    0,
  ],
}

const figcaption: NodeSpec = {
  content: 'text*',
  marks: '',
  parseDOM: [{ tag: 'figcaption' }],
  toDOM: (): DOMOutputSpec => ['figcaption', 0],
}

// feature: structure
export const schema = new Schema({
  nodes: {
    doc: basicNodes.doc,
    paragraph: basicNodes.paragraph,
    blockquote: basicNodes.blockquote,
    heading,
    bullet_list: { ...bulletList, content: 'list_item+', group: 'block' },
    ordered_list: { ...orderedList, content: 'list_item+', group: 'block' },
    list_item: { ...listItem, content: 'paragraph block*' },
    figure,
    figcaption,
    text: basicNodes.text,
  },
  marks: { em: basicMarks.em, strong: basicMarks.strong, link },
})
