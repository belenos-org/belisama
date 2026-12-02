// SPDX-License-Identifier: CECILL-C
// The end-to-end page of the M5 entry points (ADR 0007, section 4; plan task M4-T7): a host of
// core with `@belisama/core/suggestions`, `@belisama/core/dictation` and the blocks, through their
// public entries. Its keys for the suggestion commands are the opt-in example of core's README
// (Alt+Shift with Page Down, Page Up, Enter and Backspace), since belisama binds none.
import { blocks } from '@belisama/blocks'
import { createEditor, type NodeJSON, type Settled } from '@belisama/core'
import { type DictationController, dictation, dictationFeature } from '@belisama/core/dictation'
import { type SuggestionEvent, suggestions, suggestionsOf } from '@belisama/core/suggestions'
import { helpers, recordAnnouncements } from './lib/host.ts'

const CONTENT: NodeJSON = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A very long sentence.' }] }],
}

const mount = document.getElementById('article') as HTMLElement
const events: SuggestionEvent[] = []
const settled: Settled[] = []
const editor = createEditor({
  mount,
  content: CONTENT,
  extensions: blocks(),
  strings: { editorLabel: 'Article' },
  features: [suggestions({ onEvent: (event) => events.push(event) }), dictationFeature()],
  onSettled: (outcome) => settled.push(outcome),
})
const announced = recordAnnouncements(mount)

/** The README's opt-in keys; `pressed` records what each key ran and its outcome. */
const keys: Record<string, string> = {
  PageDown: 'nextSuggestion',
  PageUp: 'previousSuggestion',
  Enter: 'applySuggestion',
  Backspace: 'ignoreSuggestion',
}
const pressed: string[] = []
editor.view.dom.addEventListener('keydown', (event) => {
  const name = keys[event.key]
  if (!name || event.isComposing || !event.altKey || !event.shiftKey || event.ctrlKey) return
  const outcome = editor.run(name)
  pressed.push(`${name}:${outcome}`)
  if (outcome !== 'refused') event.preventDefault()
})

let dictating: DictationController | undefined
/** Starts a dictation at the selection of this moment (its bookmark). */
const startDictation = (): void => {
  dictating = dictation(editor)
}

Object.assign(window, {
  e2e: {
    editor,
    view: editor.view,
    events,
    settled,
    announced,
    pressed,
    suggestionsOf: () => suggestionsOf(editor.view.state),
    startDictation,
    dictation: () => dictating,
    ...helpers(editor),
  },
})
