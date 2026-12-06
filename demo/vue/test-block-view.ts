// SPDX-License-Identifier: CECILL-C
// The demo's host-defined block (sample-block.ts) shown by a Vue node view (FR-VU9): its title in
// a field and its tone in a list, saved through `setAttrs` (Escape saves and goes back to the
// editor); the tones come from the page through `inject`, to show that a node view sees what the
// host provides above the editor component.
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
    // The title being typed, with the node's title it started from: kept while the node keeps
    // that title, so that a re-render (the node selected, a change elsewhere) does not overwrite
    // it, and dropped when the node's title changes (an undo), which the field then shows.
    const draft = ref<{ readonly text: string; readonly from: unknown } | null>(null)
    const live = () => draft.value !== null && draft.value.from === props.node.attrs.title
    const shown = () => (live() ? (draft.value?.text ?? '') : String(props.node.attrs.title))
    // The error belongs to the draft: it goes when the field shows the node's title again.
    const failing = () => (live() ? error.value : '')
    const saveTitle = (title: string) => {
      // The block's validator refuses an empty title: setAttrs then answers 'refused'.
      if (props.setAttrs({ title: title.trim() }) === 'refused') {
        error.value = 'A title is required.'
        return
      }
      error.value = ''
      draft.value = null
    }
    /** Escape saves the field and gives the focus back to the editor, as the figure's fields do. */
    const onKeydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.key !== 'Escape') return
      event.preventDefault()
      const input = event.target as HTMLInputElement
      if (draft.value) saveTitle(input.value)
      input.closest<HTMLElement>('.belisama-editor')?.focus()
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
            value: shown(),
            'aria-invalid': failing() ? 'true' : undefined,
            'aria-describedby': failing() ? `${id}-error` : undefined,
            onInput: (event: Event) => {
              const text = (event.target as HTMLInputElement).value
              if (!live()) error.value = '' // a new draft: an old refusal says nothing of it
              draft.value = { text, from: props.node.attrs.title }
            },
            // Only a draft is saved: Escape has saved it already when the blur's change comes.
            onChange: (event: Event) => {
              if (draft.value) saveTitle((event.target as HTMLInputElement).value)
            },
            onKeydown,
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
          failing() ? h('p', { id: `${id}-error`, class: 'field-error' }, failing()) : null,
        ],
      )
  },
})
