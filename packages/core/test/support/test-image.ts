// SPDX-License-Identifier: CECILL-C
// Test definitions for M2-T2 (ADR 0004, sections 2 and 5): an image with a resource attribute,
// and an isolating textblock such as a caption. Generic, defined only in the tests.
import { defineNode, insertNode } from '../../src/index.ts'

export const testImage = defineNode({
  name: 'test_image',
  spec: {
    group: 'block',
    atom: true,
    attrs: { src: {}, alt: { default: '' } },
    parseDOM: [
      {
        tag: 'img[src]',
        getAttrs: (dom) => ({ src: dom.getAttribute('src'), alt: dom.getAttribute('alt') ?? '' }),
      },
    ],
    toDOM: (node) => ['img', { src: node.attrs.src, alt: node.attrs.alt }],
  },
  resources: { src: 'image' },
  markdown: 'fenced',
  commands: {
    insertTestImage: (attrs?: Record<string, unknown>) => insertNode('test_image', attrs),
  },
})

export const testCaption = defineNode({
  name: 'test_caption',
  spec: {
    group: 'block',
    content: 'inline*',
    isolating: true,
    parseDOM: [{ tag: 'div.test-caption' }],
    toDOM: () => ['div', { class: 'test-caption' }, 0],
  },
  markdown: 'fenced',
})

/** A link target held by a node, as an embed's address or a quote's source (ADR 0004, section 2). */
export const testSource = defineNode({
  name: 'test_source',
  spec: {
    group: 'block',
    atom: true,
    attrs: { url: { default: null } },
    parseDOM: [{ tag: 'a.test-source', getAttrs: (dom) => ({ url: dom.getAttribute('href') }) }],
    toDOM: (node) => ['a', { class: 'test-source', href: node.attrs.url }, 'source'],
  },
  resources: { url: 'link' },
  markdown: 'fenced',
  commands: {
    insertTestSource: (attrs?: Record<string, unknown>) => insertNode('test_source', attrs),
  },
})

/** An isolating block of paragraphs, as a quote's body inside its figure (ADR 0004, section 8). */
export const testBox = defineNode({
  name: 'test_box',
  spec: {
    group: 'block',
    content: 'paragraph+',
    isolating: true,
    parseDOM: [{ tag: 'section.test-box' }],
    toDOM: () => ['section', { class: 'test-box' }, 0],
  },
  markdown: 'fenced',
})
