// SPDX-License-Identifier: CECILL-C
// Organisms of the demo for M5 (M5-T6, for the manual check MC-4): the suggestion panel, fed by a
// fake model through @belisama/ai and by hand-written suggestions, the dictation panel, fed by a
// fake recogniser (fakes.ts), and the opt-in suggestion keys of core's README. Public API only.
// After a control is used, focus goes back to the editor; what is said goes through the editor's
// polite live region (`.belisama-live`), with core's own announcements.
import { type AskPort, requestSuggestions } from '@belisama/ai'
import type { Editor, NodeJSON } from '@belisama/core'
import { type DictationController, dictation } from '@belisama/core/dictation'
import { type Suggestion, type SuggestionEvent, suggestionsOf } from '@belisama/core/suggestions'
import { button, kbd, toggleButton } from './atoms.ts'
import { announcement, fakeAnswer, fakeRecogniser, fresh } from './fakes.ts'
import { reviewPanel, suggestionItem, toolbarGroup } from './molecules.ts'

type EditorState = Editor['view']['state']
type Span = { readonly from: number; readonly to: number }

/**
 * Runs an action of a panel: what the editor announced meanwhile is joined with the demo's own
 * message in the editor's live region, and the message is shown in the panel's status line.
 */
export type Speaker = (status: HTMLElement, action: () => string | undefined) => void

export function speaker(mount: HTMLElement): Speaker {
  return (status, action) => {
    const region = mount.querySelector('.belisama-live')
    const before = region?.textContent ?? ''
    const own = action()
    if (own === undefined) return
    status.textContent = own
    if (!region) return
    const said = region.textContent !== before ? (region.textContent ?? '') : ''
    region.textContent = announcement(said, own)
  }
}

export type Panel = {
  readonly element: HTMLElement
  update(): void
  /** Says the outcome of a change that waited for a composition (`onSettled`). */
  settled?(name: string, outcome: string): void
}

/** A control of a panel: a button, what it runs, and when it is enabled or pressed. */
type Control = {
  readonly element: HTMLButtonElement
  readonly run: () => string | undefined
  readonly enabled: () => boolean
  readonly pressed?: () => boolean
}

/** Wires controls: the editor keeps its selection on press, and takes the focus back after. */
function wire(editor: Editor, say: Speaker, status: HTMLElement, controls: readonly Control[]) {
  for (const control of controls) {
    control.element.classList.add('review-button')
    control.element.addEventListener('mousedown', (event) => event.preventDefault())
    control.element.addEventListener('click', () => {
      if (control.element.getAttribute('aria-disabled') === 'true') return
      say(status, control.run)
      editor.view.focus()
    })
  }
  return () => {
    for (const control of controls) {
      // aria-disabled, not disabled: the button stays reachable and is announced as unavailable.
      control.element.setAttribute('aria-disabled', String(!control.enabled()))
      if (control.pressed) control.element.setAttribute('aria-pressed', String(control.pressed()))
    }
  }
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The first text node holding `text`, as a range. */
function findText(state: EditorState, text: string): Span | undefined {
  let found: Span | undefined
  state.doc.descendants((node, pos) => {
    const at = found || !node.isText ? -1 : (node.text ?? '').indexOf(text)
    if (at >= 0) found = { from: pos + at, to: pos + at + text.length }
    return !found
  })
  return found
}

/**
 * Suggestions written by hand on the demo's content, one of each kind, where their text still
 * is: a heading level (`blocks`), a mark (`inline`), a new paragraph between blocks (`blocks`,
 * an insertion point) and a text replacement whose label holds markup, shown as text only.
 */
export function handWritten(state: EditorState, prefix: string): Suggestion[] {
  const { doc } = state
  const list: Suggestion[] = []
  const expected = ({ from, to }: Span) => doc.textBetween(from, to, '\n', '\uFFFC')
  doc.forEach((node, offset) => {
    const range = { from: offset, to: offset + node.nodeSize }
    if (node.type.name === 'heading' && node.attrs.level === 1 && list.length === 0) {
      const json = node.toJSON() as NodeJSON
      list.push({
        id: `${prefix}-heading`,
        range,
        expected: expected(range),
        replacement: { blocks: [{ ...json, attrs: { ...json.attrs, level: 2 } }] },
        label: 'Heading level 2',
      })
    }
    if (node.type.name === 'blockquote' && !list.some((one) => one.id.endsWith('-paragraph'))) {
      const point = { from: range.to, to: range.to }
      list.push({
        id: `${prefix}-paragraph`,
        range: point,
        expected: '',
        replacement: {
          blocks: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'A paragraph suggested by hand.' }],
            },
          ],
        },
        label: 'New paragraph',
      })
    }
  })
  const quote = findText(state, 'A quote.')
  if (quote) {
    list.push({
      id: `${prefix}-emphasis`,
      range: quote,
      expected: expected(quote),
      replacement: {
        inline: [
          { type: 'text', text: 'A ' },
          { type: 'text', text: 'quote', marks: [{ type: 'em' }] },
          { type: 'text', text: '.' },
        ],
      },
      label: 'Emphasis on one word',
    })
  }
  const item = findText(state, 'A list item')
  if (item) {
    list.push({
      id: `${prefix}-markup`,
      range: item,
      expected: expected(item),
      replacement: { text: 'An item of the list' },
      label: '<img src=x onerror=alert(1)> A label with markup, shown as text',
    })
  }
  return list
}

const INSTRUCTIONS = 'Suggest plainer and shorter wordings. Quote the text you change exactly.'
/** The fake model behind the host's port: JSON text, as a collected stream would give it. */
const fakeModel: AskPort = async ({ text }) => JSON.stringify(fakeAnswer(text))

/**
 * The suggestion panel: two fake sources, the review commands as real buttons (enabled from
 * `editor.can`), and the list of held suggestions from `suggestionsOf`. `events` is filled by the
 * `onEvent` of `suggestions()`, so that the panel can say what was added or refused.
 */
export function suggestionPanel(editor: Editor, say: Speaker, events: SuggestionEvent[]): Panel {
  const { element, status } = reviewPanel(
    'suggestions',
    'Suggestions',
    'A fake model answers from rules on the text, through @belisama/ai; nothing leaves the page. ' +
      'Each suggestion shows as a diff and changes nothing until it is applied.',
  )
  let requests = 0

  /** Adds `list` without what is already held, and says what was added and refused. */
  const add = (source: string, list: readonly Suggestion[], refusedBefore: readonly string[]) => {
    const shown = fresh(list, suggestionsOf(editor.view.state))
    events.length = 0
    if (shown.length > 0) editor.run('addSuggestions', shown)
    const added = events.filter((event) => event.state === 'pending').length
    const refused = [
      ...refusedBefore,
      ...events.flatMap((event) => (event.state === 'refused' ? [event.reason] : [])),
    ]
    const parts = [`${plural(added, 'suggestion')} added`]
    if (list.length > shown.length) parts.push(`${list.length - shown.length} already shown`)
    if (refused.length > 0) {
      parts.push(`${refused.length} refused (${[...new Set(refused)].join(', ')})`)
    }
    return `${source}: ${parts.join(', ')}.`
  }

  const ask = button({ label: 'Ask the fake model' })
  const hand = button({ label: 'Add hand-written suggestions' })
  const sources: Control[] = [
    {
      element: ask,
      enabled: () => true,
      run: () => {
        requests += 1
        void requestSuggestions({
          ask: fakeModel,
          instructions: INSTRUCTIONS,
          state: editor.view.state,
          idPrefix: `fake-${requests}`,
        }).then(({ suggestions: list, refused }) => {
          say(status, () =>
            add(
              'Fake model',
              list,
              refused.map((one) => one.reason),
            ),
          )
          update()
        })
        return 'Asking the fake model…'
      },
    },
    {
      element: hand,
      enabled: () => true,
      run: () => {
        // Fixed ids: a hand-written suggestion still held is not added twice.
        const message = add('Hand-written', handWritten(editor.view.state, 'hand'), [])
        update()
        return message
      },
    },
  ]

  const command = (label: string, name: string, keys?: string): Control => ({
    element: button(keys ? { label, keys } : { label }),
    enabled: () => editor.can(name),
    run: () => {
      const outcome = editor.run(name)
      update()
      // Core announces what was applied, ignored or entered; the demo only says a refusal.
      return outcome === 'refused' ? `${label}: nothing to do.` : undefined
    },
  })
  const review = [
    command('Previous', 'previousSuggestion', 'Alt-Shift-PageUp'),
    command('Next', 'nextSuggestion', 'Alt-Shift-PageDown'),
    command('Apply current', 'applySuggestion', 'Alt-Shift-Enter'),
    command('Ignore current', 'ignoreSuggestion', 'Alt-Shift-Backspace'),
    command('Apply all', 'applyAll'),
    command('Ignore all', 'ignoreAll'),
  ]
  const refreshControls = wire(editor, say, status, [...sources, ...review])

  const keys = document.createElement('p')
  keys.className = 'review-keys'
  keys.append(
    'Keys in the text (opt-in, from core’s README): ',
    kbd('Alt'),
    '+',
    kbd('Shift'),
    ' with ',
    kbd('Page Down'),
    ' next, ',
    kbd('Page Up'),
    ' previous, ',
    kbd('Enter'),
    ' apply, ',
    kbd('Backspace'),
    ' ignore.',
  )
  const listTitle = document.createElement('h3')
  listTitle.id = 'suggestions-held'
  const list = document.createElement('ol')
  list.className = 'suggestion-list'
  list.setAttribute('aria-labelledby', listTitle.id)
  const empty = document.createElement('p')
  empty.className = 'suggestion-empty'
  empty.textContent = 'None yet: ask the fake model, or add hand-written suggestions.'
  element.append(
    toolbarGroup('Sources', [ask, hand]),
    toolbarGroup(
      'Review',
      review.map((control) => control.element),
    ),
    keys,
    listTitle,
    list,
    empty,
  )
  status.remove()
  element.insertBefore(status, keys)

  let shown = ''
  function update(): void {
    // A check made during a composition binds the current suggestion (core's README): the
    // enabled states wait for its end, so that only the person's own calls bind anything.
    if (editor.view.composing) return
    refreshControls()
    const held = suggestionsOf(editor.view.state)
    const rows = held.map((info) => ({
      ...info,
      applicable: editor.can('applySuggestion', info.id),
    }))
    const signature = JSON.stringify(rows)
    if (signature === shown) return
    shown = signature
    listTitle.textContent = `Held suggestions (${held.length})`
    empty.hidden = held.length > 0
    list.replaceChildren(
      ...rows.map((row, index) => {
        const item = suggestionItem(row, index)
        const controls: Control[] = [
          {
            element: item.apply,
            enabled: () => row.applicable,
            run: () => {
              const outcome = editor.run('applySuggestion', row.id)
              update()
              return outcome === 'refused' ? 'Apply: refused, the text has changed.' : undefined
            },
          },
          {
            element: item.ignore,
            enabled: () => true,
            run: () => {
              editor.run('ignoreSuggestion', row.id)
              update()
              return undefined
            },
          },
        ]
        wire(editor, say, status, controls)()
        return item.element
      }),
    )
  }
  return { element, update }
}

/** The opt-in keymap of core's README: Alt+Shift with Page Down, Page Up, Enter and Backspace. */
export function suggestionKeys(editor: Editor, after: () => void): void {
  const keys: Record<string, string> = {
    PageDown: 'nextSuggestion',
    PageUp: 'previousSuggestion',
    Enter: 'applySuggestion',
    Backspace: 'ignoreSuggestion',
  }
  editor.view.dom.addEventListener('keydown', (event) => {
    const name = keys[event.key]
    if (!name || event.isComposing || !event.altKey || !event.shiftKey || event.ctrlKey) return
    if (editor.run(name) !== 'refused') event.preventDefault()
    after()
  })
}

/** What the fake recogniser hears, in turn; each phrase has its own space and punctuation. */
const PHRASES = [
  ' The exhibition opens on Friday.',
  ' Entry is free for everyone.',
  ' Bring a friend along.',
]
/** The pace of the streamed words; only the page uses a timer, never the tests. */
const STEP_MS = 600

/**
 * The dictation panel: start and end a dictation at the caret, stream a phrase from the fake
 * recogniser (interim words on a timer, then the phrase committed), hear one word at a time,
 * commit at once, or cancel the interim text.
 */
export function dictationPanel(editor: Editor, say: Speaker): Panel {
  const { element, status } = reviewPanel(
    'dictation',
    'Dictation',
    'A fake recogniser hears a phrase one word at a time; nothing is recorded or sent. ' +
      'Interim words show at the caret without changing the document; the phrase is then inserted ' +
      'as one undo step, after any composition in progress.',
  )
  const recogniser = fakeRecogniser(PHRASES)
  let controller: DictationController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let showing = false

  const stopStream = () => {
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
  }
  const commit = (text: string): string => {
    stopStream()
    const outcome = controller?.commit(text)
    showing = false
    update()
    if (outcome === 'done') return `Dictated:${text}`
    if (outcome === 'queued') return 'The dictated phrase waits for the composition to end.'
    return 'Dictation refused the phrase.'
  }
  /** One word heard: interim text, or the whole phrase committed once it is final. */
  const step = (): string | undefined => {
    if (!controller) return undefined
    const heard = recogniser.hear()
    if (heard.final) return commit(heard.text)
    // Dropped during a composition: the next word replaces it anyway.
    if (controller.interim(heard.text) === 'done') showing = true
    update()
    return undefined
  }

  const controls: Control[] = [
    {
      element: toggleButton({ label: 'Dictate' }),
      enabled: () => true,
      pressed: () => controller !== undefined,
      run: () => {
        if (controller) {
          stopStream()
          controller.destroy()
          controller = undefined
          showing = false
          update()
          return 'Dictation ended.'
        }
        controller = dictation(editor)
        update()
        return 'Dictation started: phrases go where the caret is now.'
      },
    },
    {
      element: toggleButton({ label: 'Stream a phrase' }),
      enabled: () => controller !== undefined,
      pressed: () => timer !== undefined,
      run: () => {
        if (timer !== undefined) {
          stopStream()
          update()
          return 'Streaming paused.'
        }
        timer = setInterval(() => say(status, step), STEP_MS)
        update()
        return 'Listening: words stream into the text.'
      },
    },
    {
      element: button({ label: 'Next word' }),
      enabled: () => controller !== undefined,
      run: step,
    },
    {
      element: button({ label: 'Commit now' }),
      enabled: () => controller !== undefined,
      run: () => commit(recogniser.finish()),
    },
    {
      element: button({ label: 'Cancel' }),
      enabled: () => controller !== undefined && showing,
      run: () => {
        stopStream()
        controller?.cancel()
        recogniser.forget()
        showing = false
        update()
        return 'Interim words cancelled.'
      },
    },
  ]
  const refresh = wire(editor, say, status, controls)
  element.insertBefore(
    toolbarGroup(
      'Dictation',
      controls.map((control) => control.element),
    ),
    status,
  )
  function update(): void {
    refresh()
  }
  const settled = (name: string, outcome: string) => {
    if (name !== 'dictationCommit') return
    say(status, () =>
      outcome === 'done' ? 'The dictated phrase is inserted.' : 'Dictation refused the phrase.',
    )
  }
  return { element, update, settled }
}
