// SPDX-License-Identifier: CECILL-C
// The Vue demo's review panel (M5-T7): suggestions written by hand, reviewed with buttons from
// @belisama/vue/suggestions, and a dictation driven through @belisama/vue/dictation by a fake
// recogniser (fixed words; nothing is recorded). Public API only; the look is the DOM demo's
// (demo.css, .review-panel).
import type { Editor } from '@belisama/core'
import type { Suggestion } from '@belisama/core/suggestions'
import type { DictationHandle } from '@belisama/vue/dictation'
import type { SuggestionsHandle } from '@belisama/vue/suggestions'
import { defineComponent, h, type PropType } from 'vue'

/** Suggestions on the demo's own text, where that text still is. */
function handWritten(editor: Editor): Suggestion[] {
  const wanted = [
    { id: 'hand-item', find: 'A list item', text: 'An item of the list', label: 'Plainer' },
    { id: 'hand-quote', find: 'A quote.', text: 'A short quote.', label: 'Clearer' },
  ]
  const list: Suggestion[] = []
  editor.view.state.doc.descendants((node, pos) => {
    for (const one of wanted) {
      const at = node.isText ? (node.text ?? '').indexOf(one.find) : -1
      if (at < 0 || list.some((made) => made.id === one.id)) continue
      const from = pos + at
      list.push({
        id: one.id,
        range: { from, to: from + one.find.length },
        expected: one.find,
        replacement: { text: one.text },
        label: one.label,
      })
    }
  })
  return list
}

const ACTIONS = [
  ['previous', 'Previous'],
  ['next', 'Next'],
  ['apply', 'Apply current'],
  ['ignore', 'Ignore current'],
  ['applyAll', 'Apply all'],
  ['ignoreAll', 'Ignore all'],
] as const

/** What the fake recogniser hears: interim words, then the final phrase. */
const HEARD = { words: ' The exhibition', phrase: ' The exhibition opens on Friday.' }

export const ReviewPanel = defineComponent({
  name: 'DemoReviewPanel',
  props: {
    review: { type: Object as PropType<SuggestionsHandle>, required: true },
    voice: { type: Object as PropType<DictationHandle>, required: true },
  },
  setup(props) {
    /** A button of the panel's own that keeps the editor's selection and gives it the focus back. */
    const own = (label: string, run: () => void, enabled = true) =>
      h(
        'button',
        {
          type: 'button',
          class: 'button review-button',
          'aria-disabled': enabled ? 'false' : 'true',
          onMousedown: (event: MouseEvent) => event.preventDefault(),
          onClick: () => {
            if (!enabled) return
            run()
            props.review.editor.value?.view.focus()
          },
        },
        label,
      )
    return () => {
      const { review, voice } = props
      const rows = review.state.value?.suggestions ?? []
      return h('section', { class: 'review-panel', 'aria-labelledby': 'vue-review-title' }, [
        h('h2', { id: 'vue-review-title' }, 'Suggestions and dictation'),
        h('div', { role: 'toolbar', 'aria-label': 'Suggestion sources', class: 'toolbar' }, [
          own('Add hand-written suggestions', () => {
            const editor = review.editor.value
            if (editor) editor.run('addSuggestions', handWritten(editor))
          }),
        ]),
        h(
          'div',
          { role: 'toolbar', 'aria-label': 'Review', class: 'toolbar' },
          ACTIONS.map(([action, label]) =>
            h('button', { ...review.buttonProps(action), class: 'button review-button' }, label),
          ),
        ),
        h('h3', { id: 'vue-held' }, `Held suggestions (${rows.length})`),
        h(
          'ol',
          { class: 'suggestion-list', 'aria-labelledby': 'vue-held' },
          rows.map((row) =>
            h(
              'li',
              {
                key: row.id,
                class: 'suggestion-item',
                'aria-current': row.current ? 'true' : undefined,
              },
              [
                h('p', { class: 'suggestion-change' }, `${row.deletes} → ${row.inserts}`),
                h(
                  'button',
                  { ...review.buttonProps('apply', row.id), class: 'button review-button' },
                  `Apply: ${row.label ?? row.id}`,
                ),
                h(
                  'button',
                  { ...review.buttonProps('ignore', row.id), class: 'button review-button' },
                  `Ignore: ${row.label ?? row.id}`,
                ),
              ],
            ),
          ),
        ),
        h('div', { role: 'toolbar', 'aria-label': 'Dictation', class: 'toolbar' }, [
          // Always available: core may end a dictation by itself (a new document), and a start
          // begins a new one at the caret.
          own('Start dictation', () => {
            voice.start()
            voice.interim(HEARD.words)
          }),
          own('Commit the phrase', () => voice.commit(HEARD.phrase), voice.active.value),
          own('Stop dictation', () => voice.stop(), voice.active.value),
        ]),
      ])
    }
  },
})
