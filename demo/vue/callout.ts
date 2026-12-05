// SPDX-License-Identifier: CECILL-C
// A second host block of the Vue demo (M3-T9): a callout whose text is edited in the editor, shown
// by a Vue node view with NodeViewContent, so that composition and the caret inside a Vue node
// view's content are checked in a real browser (e2e/demo-vue.e2e.ts, MC-6).
import { defineNode, insertNode } from '@belisama/core'
import { NodeViewContent, type NodeViewProps } from '@belisama/vue'
import { defineComponent, h, type PropType, useId } from 'vue'

const TONES = ['info', 'warning']

export const callout = defineNode({
  name: 'callout',
  spec: {
    group: 'block',
    content: 'inline*',
    attrs: { tone: { default: 'info' } },
    parseDOM: [
      {
        tag: 'aside.callout',
        getAttrs: (dom) => ({ tone: dom.getAttribute('data-tone') ?? 'info' }),
      },
    ],
    toDOM: (node) => ['aside', { class: 'callout', 'data-tone': String(node.attrs.tone) }, 0],
  },
  markdown: 'fenced',
  validate: ({ tone }) =>
    typeof tone === 'string' && TONES.includes(tone) ? null : `tone must be one of ${TONES}`,
  slash: [
    {
      id: 'callout',
      label: 'Callout',
      keywords: ['note', 'aside'],
      command: insertNode('callout'),
    },
  ],
})

export const CalloutView = defineComponent({
  name: 'CalloutView',
  props: {
    node: { type: Object as PropType<NodeViewProps['node']>, required: true },
    setAttrs: { type: Function as PropType<NodeViewProps['setAttrs']>, required: true },
  },
  setup(props) {
    const id = useId()
    return () =>
      h(
        'div',
        {
          class: 'vue-callout',
          role: 'group',
          'aria-labelledby': `${id}-name`,
          'data-tone': String(props.node.attrs.tone),
        },
        [
          h('div', { class: 'vue-callout-bar' }, [
            h('strong', { id: `${id}-name` }, 'Callout (Vue)'),
            h('label', { class: 'label', for: `${id}-tone` }, 'Tone'),
            h(
              'select',
              {
                id: `${id}-tone`,
                class: 'input',
                value: String(props.node.attrs.tone),
                onChange: (event: Event) =>
                  props.setAttrs({ tone: (event.target as HTMLSelectElement).value }),
              },
              TONES.map((tone) =>
                h('option', { value: tone }, tone === 'info' ? 'Info' : 'Warning'),
              ),
            ),
          ]),
          h(NodeViewContent, { class: 'callout-text' }), // the text, edited in the editor
        ],
      )
  },
})
