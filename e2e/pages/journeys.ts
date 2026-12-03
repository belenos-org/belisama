// SPDX-License-Identifier: CECILL-C
// The end-to-end page of the writing journeys (M6-T1): a host of core alone, through its public
// entry, with the controls a newsroom's host would add around the editor — a read-only switch, an
// outline of the headings and a word count — each reachable by keyboard. `e2e.mount(setup)`
// recreates the editor with a journey's options; `e2e.missing()` names the parts of M6's first lot
// (M6-T2 to M6-T7) that core does not provide yet, so that a journey that needs one fails for that
// reason and no other.
import type { Editor, EditorOptions, NodeJSON, Outcome, Strings } from '@belisama/core'
import * as core from '@belisama/core'
import { helpers, recordAnnouncements } from './lib/host.ts'

type State = Editor['view']['state']
/** M6's first lot, as the plan specifies it; typed here until each task exports its part. */
type OutlineEntry = { readonly level: number; readonly text: string; readonly pos: number }
type Lot1 = {
  outline(state: State): readonly OutlineEntry[]
  countText(doc: State['doc']): { readonly words: number; readonly characters: number }
  parseHTML(editor: Editor, html: string): NodeJSON
}
type Lot1Editor = Editor &
  Partial<{ setEditable(editable: boolean): Outcome; focusHeading(pos: number): Outcome }>
/** A copy of the namespace: reading a missing export from it is `undefined`, not a build error. */
const lot1: Partial<Lot1> = { ...core } as Partial<Lot1>

/** What a journey sets up: JSON-serialisable, so that the tests can send it. */
type Setup = {
  readonly content?: NodeJSON
  readonly editable?: boolean
  readonly placeholder?: string
  readonly keymap?: Readonly<Record<string, unknown>>
}

const mountPoint = document.getElementById('article') as HTMLElement
const lock = document.getElementById('lock') as HTMLButtonElement
const list = document.getElementById('outline-list') as HTMLOListElement
const counts = document.getElementById('counts') as HTMLParagraphElement
const changes = { count: 0, updates: 0 }
let editor: Lot1Editor | undefined
let announced: string[] = []

/** Renders the host's controls from the editor's state: the outline and the counts. */
function render(): void {
  if (!editor) return
  const state = editor.view.state
  const entries = lot1.outline?.(state) ?? []
  const items = entries.map((entry) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = entry.text
    button.dataset.level = String(entry.level)
    button.addEventListener('click', () => editor?.focusHeading?.(entry.pos))
    const item = document.createElement('li')
    item.append(button)
    return item
  })
  list.replaceChildren(...items)
  const counted = lot1.countText?.(state.doc)
  counts.textContent = counted ? `${counted.words} words, ${counted.characters} characters` : ''
}

lock.addEventListener('click', () => {
  const locked = lock.getAttribute('aria-pressed') !== 'true'
  if (editor?.setEditable?.(!locked) === 'done') lock.setAttribute('aria-pressed', String(locked))
})

/** Recreates the editor with a journey's options; the message of the error it throws, if any. */
function mount(setup: Setup = {}): string {
  editor?.destroy()
  editor = undefined
  changes.count = 0
  changes.updates = 0
  lock.setAttribute('aria-pressed', String(setup.editable === false))
  const options: EditorOptions & Record<string, unknown> = {
    mount: mountPoint,
    ...(setup.content && { content: setup.content }),
    ...(setup.editable !== undefined && { editable: setup.editable }),
    ...(setup.keymap && { keymap: setup.keymap }),
    ...(setup.placeholder !== undefined && {
      strings: { placeholder: setup.placeholder } as Partial<Strings>,
    }),
    onChange: () => {
      changes.count++
    },
    onUpdate: () => {
      changes.updates++
      render()
    },
  }
  try {
    editor = core.createEditor(options)
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  announced = recordAnnouncements(mountPoint)
  render()
  Object.assign(e2e, { editor, view: editor.view, announced, ...helpers(editor) })
  return 'ok'
}

/** The parts of M6's first lot that core does not provide yet. */
function missing(): string[] {
  const absent: string[] = []
  const probe = document.createElement('div')
  probe.id = 'probe'
  const made = core.createEditor({ mount: probe }) as Lot1Editor
  if (typeof made.setEditable !== 'function') absent.push('setEditable')
  if (typeof made.focusHeading !== 'function') absent.push('focusHeading')
  made.destroy()
  if (!('placeholder' in core.defaultStrings)) absent.push('placeholder')
  if (typeof lot1.countText !== 'function') absent.push('countText')
  if (typeof lot1.outline !== 'function') absent.push('outline')
  if (typeof lot1.parseHTML !== 'function') absent.push('parseHTML')
  // The keymap option exists once an unknown command name in it is refused.
  try {
    const options: EditorOptions & Record<string, unknown> = {
      mount: probe,
      keymap: { 'Mod-u': 'no-such-command' },
    }
    core.createEditor(options).destroy()
    absent.push('keymap')
  } catch {
    // refused: the option exists
  }
  return absent
}

/** Imports HTML as a host would: parsed through core, then loaded; the document as JSON. */
function importHTML(html: string): NodeJSON {
  if (!editor || !lot1.parseHTML) throw new Error('M6 lot 1 is missing: parseHTML')
  const json = lot1.parseHTML(editor, html)
  editor.setJSON(json)
  return json
}

/** The end of the last textblock's text. */
function end(): number {
  let position = 0
  editor?.view.state.doc.descendants((node, pos) => {
    if (node.isTextblock) position = pos + 1 + node.content.size
    return true
  })
  return position
}

/** Focuses a host control by id, as a host's skip link or autofocus would. */
function focus(id: string): void {
  ;(document.getElementById(id) as HTMLElement).focus()
}

const e2e: Record<string, unknown> = { mount, missing, importHTML, focus, end, changes }
Object.assign(window, { e2e })
mount()
