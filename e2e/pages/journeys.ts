// SPDX-License-Identifier: CECILL-C
// The end-to-end page of the writing journeys (M6-T1): a host of core alone, through its public
// entry, with the controls a newsroom's host would add around the editor — a read-only switch, an
// outline of the headings and a word count — each reachable by keyboard. `e2e.mount(setup)`
// recreates the editor with a journey's options; `e2e.missing()` names the parts of M6's first lot
// (M6-T2 to M6-T7) that core does not provide yet, so that a journey that needs one fails for that
// reason and no other.
import type { Editor, EditorOptions, KeyBinding, NodeJSON } from '@belisama/core'
import * as core from '@belisama/core'
import { helpers, recordAnnouncements } from './lib/host.ts'

/** What a journey sets up: JSON-serialisable, so that the tests can send it. */
type Setup = {
  readonly content?: NodeJSON
  readonly editable?: boolean
  readonly placeholder?: string
  readonly keymap?: Readonly<Record<string, KeyBinding>>
}

const mountPoint = document.getElementById('article') as HTMLElement
const lock = document.getElementById('lock') as HTMLButtonElement
const list = document.getElementById('outline-list') as HTMLOListElement
const counts = document.getElementById('counts') as HTMLParagraphElement
const changes = { count: 0, updates: 0 }
let editor: Editor | undefined
let announced: string[] = []

/** Renders the host's controls from the editor's state: the outline and the counts. */
function render(): void {
  if (!editor) return
  const state = editor.view.state
  const entries = core.outline(state)
  const items = entries.map((entry) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = entry.text
    button.dataset.level = String(entry.level)
    button.addEventListener('click', () => editor?.focusHeading(entry.pos))
    const item = document.createElement('li')
    item.append(button)
    return item
  })
  list.replaceChildren(...items)
  const counted = core.countText(state.doc)
  counts.textContent = `${counted.words} words, ${counted.characters} characters`
}

lock.addEventListener('click', () => {
  const locked = lock.getAttribute('aria-pressed') !== 'true'
  if (editor?.setEditable(!locked) === 'done') lock.setAttribute('aria-pressed', String(locked))
})

/** Recreates the editor with a journey's options; the message of the error it throws, if any. */
function mount(setup: Setup = {}): string {
  editor?.destroy()
  editor = undefined
  changes.count = 0
  changes.updates = 0
  lock.setAttribute('aria-pressed', String(setup.editable === false))
  const options: EditorOptions = {
    mount: mountPoint,
    ...(setup.content && { content: setup.content }),
    ...(setup.editable !== undefined && { editable: setup.editable }),
    ...(setup.keymap && { keymap: setup.keymap }),
    ...(setup.placeholder !== undefined && {
      strings: { placeholder: setup.placeholder },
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
  const made = core.createEditor({ mount: probe }) as unknown as Record<string, unknown>
  for (const part of ['setEditable', 'focusHeading']) {
    if (typeof made[part] !== 'function') absent.push(part)
  }
  ;(made as unknown as Editor).destroy()
  const exports: Record<string, unknown> = { ...core }
  for (const part of ['countText', 'outline', 'parseHTML']) {
    if (typeof exports[part] !== 'function') absent.push(part)
  }
  if (!('placeholder' in core.defaultStrings)) absent.push('placeholder')
  // The keymap option exists once an unknown command name in it is refused.
  try {
    const options: EditorOptions = {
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
  if (!editor) throw new Error('no editor')
  const json = core.parseHTML(editor, html)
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
