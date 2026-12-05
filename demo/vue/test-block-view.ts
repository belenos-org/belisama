// SPDX-License-Identifier: CECILL-C
// The demo's host-defined block (sample-block.ts) shown by a Vue node view (FR-VU9): its title in
// a field and its tone in a list, saved through `setAttrs`; the tones come from the page through
// `inject`, to show that a node view sees what the host provides above the editor component.
import type { NodeViewProps } from '@belisama/vue'
import { defineComponent, h, type InjectionKey, inject, type PropType, ref, useId } from 'vue'

/** The tones the page offers, provided above the editor component. */
export const tonesKey: InjectionKey<ReadonlyArray<readonly [value: string, label: string]>> =
  Symbol('demo.tones')

export const TestBlockView = defineComponent({
  name: 'TestBlockView',
  props: {
    node: { type: Object as PropType<NodeViewProps['node']>, required: true },
    selected: { type: Boolean, required: true },
    setAttrs: { type: Function as PropType<NodeViewProps['setAttrs']>, required: true },
  },
  setup(props) {
    const tones = inject(tonesKey, [])
    const id = useId()
    const error = ref('')
    // The title being typed, kept while it differs from the node's: a re-render (the node
    // selected, a change elsewhere) must not overwrite what the writer is typing.
    const draft = ref<string | null>(null)
    const saveTitle = (title: string) => {
      if (title.trim() === '') {
        error.value = 'A title is required.' // sample-block's validator would refuse it too
        return
      }
      error.value = ''
      draft.value = null
      props.setAttrs({ title })
    }
    return () =>
      h(
        'div',
        {
          class: 'test-block-view vue-test-block',
          'data-selected': String(props.selected),
          role: 'group',
          'aria-labelledby': `${id}-name`,
        },
        [
          h('strong', { id: `${id}-name` }, 'Test block (Vue)'),
          h('label', { class: 'label', for: `${id}-title` }, 'Title'),
          h('input', {
            id: `${id}-title`,
            class: 'input',
            value: draft.value ?? String(props.node.attrs.title),
            'aria-invalid': error.value ? 'true' : undefined,
            'aria-describedby': error.value ? `${id}-error` : undefined,
            onInput: (event: Event) => (draft.value = (event.target as HTMLInputElement).value),
            onChange: (event: Event) => saveTitle((event.target as HTMLInputElement).value),
          }),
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
            tones.map(([value, label]) => h('option', { value }, label)),
          ),
          error.value ? h('p', { id: `${id}-error`, class: 'field-error' }, error.value) : null,
        ],
      )
  },
})
