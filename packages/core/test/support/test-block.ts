// SPDX-License-Identifier: CECILL-C
// "The test block" of the M1 specification: a generic block defined only in the tests, through
// the public extension API, with two validated attributes, a node view and a command. No product
// block is used. Also a test mark with one validated attribute.
import { defineMark, defineNode, insertNode, type NodeViewContext } from '../../src/index.ts'

const TONES = ['plain', 'loud']

/** Counts the node views of the test block, to check their creation and destruction. */
export const testBlockViews = { created: 0, destroyed: 0, contexts: [] as NodeViewContext[] }

export const testBlock = defineNode({
  name: 'test_block',
  spec: {
    group: 'block',
    atom: true,
    attrs: { title: { default: 'Untitled' }, tone: { default: 'plain' } },
    parseDOM: [
      {
        tag: 'div.test-block',
        getAttrs: (dom) => ({
          title: dom.getAttribute('data-title') ?? '',
          tone: dom.getAttribute('data-tone') ?? 'plain',
        }),
      },
    ],
    toDOM: (node) => [
      'div',
      { class: 'test-block', 'data-title': node.attrs.title, 'data-tone': node.attrs.tone },
    ],
  },
  markdown: 'fenced',
  validate: ({ title, tone }) => {
    if (typeof title !== 'string' || title.trim() === '') return 'title must be a non-empty string'
    if (typeof tone !== 'string' || !TONES.includes(tone)) return `tone must be one of ${TONES}`
    return null
  },
  nodeView: (context) => {
    testBlockViews.created++
    testBlockViews.contexts.push(context)
    const dom = document.createElement('div')
    dom.className = 'test-block-view'
    dom.textContent = String(context.node.attrs.title)
    return {
      dom,
      destroy: () => {
        testBlockViews.destroyed++
      },
    }
  },
  commands: {
    insertTestBlock: (attrs?: Record<string, unknown>) => insertNode('test_block', attrs),
  },
  slash: [
    {
      id: 'test-block',
      label: 'Test block',
      keywords: ['sample'],
      command: insertNode('test_block', { title: 'From the menu', tone: 'loud' }),
    },
  ],
})

export const testMark = defineMark({
  name: 'test_highlight',
  spec: {
    attrs: { colour: { default: 'yellow' } },
    parseDOM: [{ tag: 'mark', getAttrs: (dom) => ({ colour: dom.getAttribute('data-colour') }) }],
    toDOM: (mark) => ['mark', { 'data-colour': mark.attrs.colour }, 0],
  },
  markdown: { loss: 'text' },
  validate: ({ colour }) => (colour === 'yellow' || colour === 'green' ? null : 'unknown colour'),
})
