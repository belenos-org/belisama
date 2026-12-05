// SPDX-License-Identifier: CECILL-C
// Suggestion controls, documented by their tests (M5-T7: FR-VS1 to FR-VS4; ADR 0008, section 13).
// Each `describe` opens with the code a developer writes; each test states one rule, with its
// criterion at the end of its name. Any Vue warning or error fails the test.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor, NodeJSON } from '@belisama/core'
import { type Suggestion, suggestions } from '@belisama/core/suggestions'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { BelisamaEditor } from '../src/index.ts'
import { type SuggestionAction, useSuggestions } from '../src/suggestions.ts'
import { testWindow } from './support/dom.ts'
import { compose, paragraphs, select, track, typeAtEnd, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

// "A very long sentence.": the paragraph opens at 0, its text starts at 1.
const sentence = paragraphs('A very long sentence.')
const shorter: Suggestion = {
  id: 's-1',
  range: { from: 3, to: 12 },
  expected: 'very long',
  replacement: { text: 'short' },
  label: 'Shorter',
}
const plainer: Suggestion = {
  id: 's-2',
  range: { from: 13, to: 21 },
  expected: 'sentence',
  replacement: { text: 'phrase' },
  label: 'Plainer',
}

/**
 * A page with an editor and a review panel, as a host writes it:
 *
 *   const review = useSuggestions()
 *   h(BelisamaEditor, { ...review.bind, modelValue: doc, options: { features: [suggestions()] } })
 *   h('button', review.buttonProps('next'), 'Next')
 */
function useReviewPage(
  initial: NodeJSON = sentence,
  options?: Parameters<typeof useSuggestions>[0],
  actions: readonly SuggestionAction[] = ['next', 'apply'],
) {
  let review: ReturnType<typeof useSuggestions> | undefined
  const Page = defineComponent({
    setup() {
      review = useSuggestions(options)
      const panel = review
      return () => [
        h(
          'div',
          { role: 'toolbar' },
          actions.map((action) =>
            h('button', { ...panel.buttonProps(action), id: action }, action),
          ),
        ),
        h(BelisamaEditor, {
          ...panel.bind,
          modelValue: initial,
          options: { features: [suggestions()] },
        }),
      ]
    },
  })
  const mounted = track(mount(Page))
  if (!review) throw new Error('setup did not run')
  const panel = review
  return {
    mounted,
    review: panel,
    get editor(): Editor {
      const editor = panel.editor.value
      if (!editor) throw new Error('ready was not emitted')
      return editor
    },
    button: (id: string) => mounted.element.querySelector(`#${id}`) as HTMLButtonElement,
  }
}

const text = (editor: Editor) => editor.view.state.doc.textContent

describe('Following the held suggestions', () => {
  // const review = useSuggestions()
  // <BelisamaEditor v-bind="review.bind" :options="{ features: [suggestions()] }" />
  // <li v-for="row in review.state.value?.suggestions">{{ row.deletes }} → {{ row.inserts }}</li>

  it('holds an empty review once the editor is ready, with every action unavailable (FR-VS1)', () => {
    const page = useReviewPage()

    expect(page.review.state.value).toEqual({
      suggestions: [],
      current: null,
      can: {
        next: false,
        previous: false,
        apply: false,
        ignore: false,
        applyAll: false,
        ignoreAll: false,
      },
    })
  })

  it('lists the held suggestions in document order, with the current one and what can run (FR-VS1)', async () => {
    const page = useReviewPage()

    page.editor.run('addSuggestions', [plainer, shorter])
    await nextTick()

    const review = page.review.state.value
    expect(
      review?.suggestions.map(({ id, deletes, inserts, applicable }) => [
        id,
        deletes,
        inserts,
        applicable,
      ]),
    ).toEqual([
      ['s-1', 'very long', 'short', true],
      ['s-2', 'sentence', 'phrase', true],
    ])
    expect(review?.current).toBe('s-1')
    expect(review?.can).toEqual({
      next: true,
      previous: true,
      apply: true,
      ignore: true,
      applyAll: true,
      ignoreAll: true,
    })
  })

  it('shows a suggestion made stale by an edit as one that cannot be applied (FR-VS1)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter])
    const { view } = page.editor

    view.dispatch(view.state.tr.insertText('!', 5)) // inside "very long"
    await nextTick()

    expect(page.review.state.value?.suggestions).toMatchObject([
      { id: 's-1', state: 'stale', applicable: false },
    ])
  })

  it('keeps the same review object for a state that changes nothing it shows (FR-VS1)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter])
    const before = page.review.state.value

    typeAtEnd(page.editor, '!') // after the suggestion: nothing it shows changes
    await nextTick()

    expect(page.review.state.value).toBe(before)
  })

  it('has no review and no editor once the editor is destroyed (FR-VS1)', () => {
    const page = useReviewPage()

    page.mounted.unmount()

    expect(page.review.state.value).toBeUndefined()
    expect(page.review.editor.value).toBeUndefined()
  })

  it('stays without a review when a composition ends on the destroyed editor (FR-VS1)', async () => {
    const page = useReviewPage()
    const { dom } = page.editor.view
    page.mounted.unmount()

    dom.dispatchEvent(new testWindow.CompositionEvent('compositionend') as unknown as Event)
    await Promise.resolve()

    expect(page.review.state.value).toBeUndefined()
  })

  it('empties the review when the editor is given a new document (FR-VS1)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter])

    page.editor.setJSON(paragraphs('Another text.')) // as a new v-model value does
    await nextTick()

    expect(page.review.state.value?.suggestions).toEqual([])
    expect(page.review.state.value?.can.applyAll).toBe(false)
  })
})

describe('During an input-method composition', () => {
  it('does not read the review while the input method composes, and reads it at the end (FR-VS2)', async () => {
    const page = useReviewPage()
    const { editor } = page
    editor.run('addSuggestions', [shorter])
    const can = editor.can.bind(editor)
    let checks = 0
    editor.can = (name, ...args) => {
      checks++
      return can(name, ...args)
    }

    compose(editor, 'compositionstart')
    editor.run('addSuggestions', [plainer]) // queued: applied when the composition ends
    editor.view.dispatch(editor.view.state.tr.insertText('x', 21)) // the composed text
    await nextTick()
    expect(checks).toBe(0)
    expect(page.review.state.value?.suggestions).toHaveLength(1)

    compose(editor, 'compositionend')
    await Promise.resolve()
    await nextTick()
    expect(checks).toBeGreaterThan(0)
    expect(page.review.state.value?.suggestions.map((row) => row.id)).toEqual(['s-1', 's-2'])
  })

  it('reads the review again when a composition ends with no new state (FR-VS2)', async () => {
    const page = useReviewPage()
    const { editor } = page
    editor.run('addSuggestions', [shorter])
    compose(editor, 'compositionstart')
    editor.view.dispatch(editor.view.state.tr.insertText('é', 5)) // composed inside "very long"
    await nextTick()
    expect(page.review.state.value?.suggestions).toMatchObject([{ id: 's-1', state: 'pending' }])

    compose(editor, 'compositionend') // nothing was queued: no state follows
    await Promise.resolve()
    await nextTick()

    expect(page.review.state.value?.suggestions).toMatchObject([
      { id: 's-1', state: 'stale', applicable: false },
    ])
  })

  it('queues an apply, and changes nothing until the composition ends (FR-VS2)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter])

    compose(page.editor, 'compositionstart')
    expect(page.review.run('apply', 's-1')).toBe('queued')
    expect(text(page.editor)).toBe('A very long sentence.')

    compose(page.editor, 'compositionend')
    await Promise.resolve() // core runs what waited once the composition has ended
    expect(text(page.editor)).toBe('A short sentence.')
  })
})

describe('Running the review actions', () => {
  // review.run('next'); review.run('apply'); review.run('ignore', row.id); review.run('applyAll')

  it('moves the caret into the next and previous suggestions, without changing the document (FR-VS3)', () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter, plainer])
    select(page.editor, { type: 'text', anchor: 1, head: 1 })

    expect(page.review.run('next')).toBe('done')
    expect(page.editor.view.state.selection.from).toBe(3)
    expect(page.review.run('next')).toBe('done')
    expect(page.editor.view.state.selection.from).toBe(13)
    expect(page.review.run('previous')).toBe('done')
    expect(page.editor.view.state.selection.from).toBe(3)
    expect(text(page.editor)).toBe('A very long sentence.')
    expect(page.editor.can('undo')).toBe(false)
  })

  it('makes the suggestion reached the current one (FR-VS1, FR-VS3)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter, plainer])
    select(page.editor, { type: 'text', anchor: 1, head: 1 })

    page.review.run('next')
    page.review.run('next')
    await nextTick()

    expect(page.review.state.value?.current).toBe('s-2')
  })

  it('applies one suggestion as one undo step (FR-VS3)', () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter, plainer])

    expect(page.review.run('apply', 's-2')).toBe('done')
    expect(text(page.editor)).toBe('A very long phrase.')

    page.editor.run('undo')
    expect(text(page.editor)).toBe('A very long sentence.')
  })

  it('applies the current suggestion when given no id (FR-VS3)', () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter, plainer])
    page.review.run('next')
    page.review.run('next') // into "sentence"

    expect(page.review.run('apply')).toBe('done')
    expect(text(page.editor)).toBe('A very long phrase.')
  })

  it('ignores a suggestion without changing the document (FR-VS3)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter, plainer])

    expect(page.review.run('ignore', 's-1')).toBe('done')
    await nextTick()

    expect(text(page.editor)).toBe('A very long sentence.')
    expect(page.review.state.value?.suggestions.map((row) => row.id)).toEqual(['s-2'])
  })

  it('applies all, or ignores all, the pending suggestions (FR-VS3)', async () => {
    const applying = useReviewPage()
    applying.editor.run('addSuggestions', [shorter, plainer])
    const ignoring = useReviewPage()
    ignoring.editor.run('addSuggestions', [shorter, plainer])

    expect(applying.review.run('applyAll')).toBe('done')
    expect(ignoring.review.run('ignoreAll')).toBe('done')
    await nextTick()

    expect(text(applying.editor)).toBe('A short phrase.')
    expect(text(ignoring.editor)).toBe('A very long sentence.')
    expect(ignoring.review.state.value?.suggestions).toEqual([])
  })

  it('refuses every action before the editor is ready (FR-VS3)', () => {
    let review: ReturnType<typeof useSuggestions> | undefined
    const Panel = defineComponent({
      setup() {
        review = useSuggestions() // never bound to an editor
        return () => null
      },
    })
    track(mount(Panel))

    expect(review?.run('next')).toBe('refused')
    expect(review?.state.value).toBeUndefined()
  })
})

describe('Buttons for the review', () => {
  // <button v-bind="review.buttonProps('next')">Next</button>
  // <button v-bind="review.buttonProps('apply', row.id)">Apply</button>

  it('makes a native button, unavailable while its action cannot run (FR-VS4)', async () => {
    const page = useReviewPage()
    const next = page.button('next')

    expect(next.type).toBe('button')
    expect(next.getAttribute('aria-disabled')).toBe('true')
    expect(next.disabled).toBe(false) // still reachable with Tab, and announced as unavailable

    page.editor.run('addSuggestions', [shorter])
    await nextTick()
    expect(next.getAttribute('aria-disabled')).toBe('false')
  })

  it('does nothing when an unavailable button is clicked, and leaves the focus on it (FR-VS4)', () => {
    const page = useReviewPage()
    const before = page.editor.view.state
    page.button('apply').focus()

    page.button('apply').click()

    expect(page.editor.view.state).toBe(before)
    expect(document.activeElement).toBe(page.button('apply'))
  })

  it("keeps the editor's selection when a button is pressed (FR-VS4)", () => {
    const page = useReviewPage()
    const press = new testWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true })

    page.button('next').dispatchEvent(press as unknown as Event)

    expect(press.defaultPrevented).toBe(true)
  })

  it('runs its action on click, then gives the focus back to the editor (FR-VS4)', async () => {
    const page = useReviewPage()
    page.editor.run('addSuggestions', [shorter])
    await nextTick()
    page.button('next').focus()

    page.button('next').click()

    expect(page.editor.view.state.selection.from).toBe(3)
    expect(document.activeElement).toBe(page.editor.view.dom)
  })

  it('leaves the focus on the button with focusEditor: false (FR-VS4)', async () => {
    const page = useReviewPage(sentence, { focusEditor: false })
    page.editor.run('addSuggestions', [shorter])
    await nextTick()
    page.button('next').focus()

    page.button('next').click()

    expect(page.editor.view.state.selection.from).toBe(3)
    expect(document.activeElement).toBe(page.button('next'))
  })

  it("follows the row's own suggestion for a button given an id (FR-VS4)", async () => {
    let review: ReturnType<typeof useSuggestions> | undefined
    const Page = defineComponent({
      setup() {
        review = useSuggestions()
        const panel = review
        return () => [
          ...(panel.state.value?.suggestions ?? []).map((row) =>
            h('button', { ...panel.buttonProps('apply', row.id), id: `apply-${row.id}` }, 'Apply'),
          ),
          h(BelisamaEditor, {
            ...panel.bind,
            modelValue: sentence,
            options: { features: [suggestions()] },
          }),
        ]
      },
    })
    const mounted = track(mount(Page))
    const editor = review?.editor.value as Editor
    editor.run('addSuggestions', [shorter, plainer])
    editor.view.dispatch(editor.view.state.tr.insertText('!', 5)) // s-1 becomes stale
    await nextTick()

    const apply = (id: string) => mounted.element.querySelector(`#apply-${id}`) as HTMLButtonElement
    expect(apply('s-1').getAttribute('aria-disabled')).toBe('true')
    expect(apply('s-2').getAttribute('aria-disabled')).toBe('false')
    // A stale suggestion can still be ignored.
    expect(review?.buttonProps('ignore', 's-1')['aria-disabled']).toBe('false')
    apply('s-2').click()
    expect(editor.view.state.doc.textContent).toBe('A ve!ry long phrase.')
  })
})
