// SPDX-License-Identifier: CECILL-C
// Dictation controls, documented by their tests (M5-T7: FR-VD1 to FR-VD3; ADR 0008, section 13).
// The host recognises speech; the adapter only hands its text to core's dictation. Each test
// states one rule, with its criterion at the end of its name. Any Vue warning or error fails it.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor } from '@belisama/core'
import { dictationFeature } from '@belisama/core/dictation'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useDictation } from '../src/dictation.ts'
import { BelisamaEditor } from '../src/index.ts'
import { compose, paragraphs, select, track, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

/**
 * A page with an editor and a dictation control, as a host writes it:
 *
 *   const voice = useDictation()
 *   h(BelisamaEditor, { ...voice.bind, options: { features: [dictationFeature()] } })
 *   recogniser.onWords = (words) => voice.interim(words)
 *   recogniser.onPhrase = (phrase) => voice.commit(phrase)
 *
 * With `separate`, the control lives in a child component that the page can remove while the
 * editor stays, and the editor can be removed while the control stays.
 */
function useDictationPage(separate = false) {
  let voice: ReturnType<typeof useDictation> | undefined
  let editor: Editor | undefined
  const showControl = ref(true)
  const showEditor = ref(true)
  const Control = defineComponent({
    setup() {
      voice = useDictation()
      return () => null
    },
  })
  const Page = defineComponent({
    setup() {
      if (!separate) voice = useDictation()
      return () => [
        separate && showControl.value ? h(Control) : null,
        showEditor.value
          ? h(BelisamaEditor, {
              // the page's own onReady, beside the control's (a host would use mergeProps)
              onReady: (ready: Editor) => {
                editor = ready
                voice?.bind.onReady(ready)
              },
              onDestroy: () => voice?.bind.onDestroy(),
              modelValue: paragraphs('Hello'),
              options: { features: [dictationFeature()] },
            })
          : null,
      ]
    },
  })
  const mounted = track(mount(Page))
  if (!voice || !editor) throw new Error('setup did not run')
  const control = voice
  const ready = editor
  return { mounted, voice: control, editor: ready, showControl, showEditor }
}

const text = (editor: Editor) => editor.view.state.doc.textContent
const interimShown = (editor: Editor) =>
  editor.view.dom.querySelector('.belisama-dictation-interim')?.textContent ?? null

describe('Dictating at the caret', () => {
  // const voice = useDictation()
  // <BelisamaEditor v-bind="voice.bind" :options="{ features: [dictationFeature()] }" />
  // <button @click="voice.start()">Dictate</button>

  it('shows interim words without changing the document, then inserts the phrase as one undo step (FR-VD1)', () => {
    const page = useDictationPage()
    select(page.editor, { type: 'text', anchor: 6, head: 6 }) // after "Hello"

    expect(page.voice.start()).toBe('done')
    expect(page.voice.active.value).toBe(true)
    expect(page.voice.interim(' wor')).toBe('done')
    expect(interimShown(page.editor)).toBe(' wor')
    expect(text(page.editor)).toBe('Hello')

    expect(page.voice.commit(' world.')).toBe('done')
    expect(text(page.editor)).toBe('Hello world.')
    expect(interimShown(page.editor)).toBeNull()

    page.editor.run('undo')
    expect(text(page.editor)).toBe('Hello')
  })

  it('hides the interim words on cancel (FR-VD1)', () => {
    const page = useDictationPage()
    page.voice.start()
    page.voice.interim('Hel')

    expect(page.voice.cancel()).toBe('done')

    expect(interimShown(page.editor)).toBeNull()
    expect(page.voice.active.value).toBe(true) // the dictation goes on
  })

  it('refuses every call when no dictation is active (FR-VD1)', () => {
    const page = useDictationPage()

    expect(page.voice.active.value).toBe(false)
    expect(page.voice.interim('a')).toBe('refused')
    expect(page.voice.commit('a')).toBe('refused')
    expect(page.voice.cancel()).toBe('refused')
    expect(page.voice.stop()).toBe('refused')
  })

  it('refuses to start in a read-only editor, which takes no dictation (FR-VD1)', () => {
    const page = useDictationPage()
    page.editor.setEditable(false)

    expect(page.voice.start()).toBe('refused')
    expect(page.voice.active.value).toBe(false)
  })

  it('refuses to start before the editor is ready (FR-VD1)', () => {
    let voice: ReturnType<typeof useDictation> | undefined
    const Panel = defineComponent({
      setup() {
        voice = useDictation() // never bound to an editor
        return () => null
      },
    })
    track(mount(Panel))

    expect(voice?.start()).toBe('refused')
    expect(voice?.active.value).toBe(false)
  })

  it('ends the dictation on stop: the interim words go, and later calls are refused (FR-VD1)', () => {
    const page = useDictationPage()
    page.voice.start()
    page.voice.interim('Hel')

    expect(page.voice.stop()).toBe('done')

    expect(page.voice.active.value).toBe(false)
    expect(interimShown(page.editor)).toBeNull()
    expect(page.voice.commit('lo')).toBe('refused')
  })

  it('starts again where the caret is, the new dictation replacing the old one (FR-VD1)', () => {
    const page = useDictationPage()
    select(page.editor, { type: 'text', anchor: 1, head: 1 })
    page.voice.start()
    select(page.editor, { type: 'text', anchor: 6, head: 6 })

    page.voice.start()
    page.voice.commit(' there')

    expect(text(page.editor)).toBe('Hello there')
  })
})

describe('Dictating during an input-method composition', () => {
  it('queues a phrase, and inserts it when the composition ends (FR-VD2)', async () => {
    const page = useDictationPage()
    select(page.editor, { type: 'text', anchor: 6, head: 6 })
    page.voice.start()

    compose(page.editor, 'compositionstart')
    expect(page.voice.commit('!')).toBe('queued')
    expect(text(page.editor)).toBe('Hello')

    compose(page.editor, 'compositionend')
    await Promise.resolve() // core runs what waited once the composition has ended
    expect(text(page.editor)).toBe('Hello!')
  })
})

describe('Starting during an input-method composition', () => {
  it('reports the start as queued, and dictates once the composition ends (FR-VD2)', async () => {
    const page = useDictationPage()
    select(page.editor, { type: 'text', anchor: 6, head: 6 })

    compose(page.editor, 'compositionstart')
    expect(page.voice.start()).toBe('queued')
    expect(page.voice.active.value).toBe(true)
    compose(page.editor, 'compositionend')
    await Promise.resolve()

    expect(page.voice.commit('!')).toBe('done')
    expect(text(page.editor)).toBe('Hello!')
  })
})

describe('When the dictation ends by itself', () => {
  it('stops with the editor (FR-VD3)', () => {
    const page = useDictationPage()
    page.voice.start()

    page.mounted.unmount()

    expect(page.voice.active.value).toBe(false)
    expect(page.voice.commit('a')).toBe('refused')
  })

  it('stops when the editor goes, while the component that holds it stays (FR-VD3)', async () => {
    const page = useDictationPage(true)
    page.voice.start()

    page.showEditor.value = false
    await nextTick()

    expect(page.voice.active.value).toBe(false)
    expect(page.voice.editor.value).toBeUndefined()
    expect(page.voice.start()).toBe('refused')
  })

  it('stops when the component that holds it goes, while the editor stays (FR-VD3)', async () => {
    const page = useDictationPage(true)
    page.voice.start()
    page.voice.interim('Hel')

    page.showControl.value = false
    await nextTick()

    expect(page.voice.active.value).toBe(false)
    expect(interimShown(page.editor)).toBeNull()
  })
})
