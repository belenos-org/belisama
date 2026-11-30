// SPDX-License-Identifier: CECILL-C
// A sample block of the demo, made by a host through core's public extension API: two validated
// attributes, a node view, a command and a slash entry (the M1 demo's "test block").
import { defineNode, insertNode } from '@belisama/core'

const TONES = ['plain', 'loud']

export const sampleBlock = defineNode({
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
    const dom = document.createElement('div')
    dom.className = 'test-block-view'
    dom.textContent = String(context.node.attrs.title)
    return { dom }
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
