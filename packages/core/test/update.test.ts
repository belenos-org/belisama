// SPDX-License-Identifier: CECILL-C
// The update listener (ADR 0008, section 4): `onUpdate` reports each state the view takes, so that
// an adapter's reactive state follows selection moves and plugin state as well as the document.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { toggleMark } from 'prosemirror-commands'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { createEditor, type Editor, type EditorOptions, runCommand } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { caretAtStart, type } from './support/editing.ts'

const paragraphs = (...texts: string[]) => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] }

function open(options: Partial<EditorOptions> = {}): Editor {
  const mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  editor = createEditor({ mount, content: paragraphs('Hello'), ...options })
  return editor
}

function compose(target: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  target.view.dom.dispatchEvent(event as unknown as Event)
}

/** Records, for each call, the text of the document and the selection head the editor shows. */
function recorder(): { seen: string[]; onUpdate: (editor: Editor) => void } {
  const seen: string[] = []
  return {
    seen,
    onUpdate: (e) => seen.push(`${e.view.state.doc.textContent}@${e.view.state.selection.head}`),
  }
}

describe('update listener', () => {
  it('is not called for the initial state', () => {
    const { seen, onUpdate } = recorder()
    open({ onUpdate })
    expect(seen).toEqual([])
  })

  it('is called once for a selection move, which onChange does not report', () => {
    const { seen, onUpdate } = recorder()
    const changes: number[] = []
    const { view } = open({ onUpdate, onChange: () => changes.push(1) })
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
    expect(seen).toEqual(['Hello@3'])
    expect(changes).toEqual([])
  })

  it('is called once for each dispatched transaction, after onChange, with the editor', () => {
    const order: string[] = []
    const calls: Editor[] = []
    const target = open({
      onChange: () => order.push('change'),
      onUpdate: (e) => {
        order.push('update')
        calls.push(e)
      },
    })
    const { view } = target
    view.dispatch(view.state.tr.insertText('!', 6))
    view.dispatch(view.state.tr.insertText('?', 7))
    expect(order).toEqual(['change', 'update', 'change', 'update'])
    expect(calls).toEqual([target, target])
  })

  it('reports each state of a command run by editor.run, the last one with its result', () => {
    const { seen, onUpdate } = recorder()
    const target = open({ onUpdate })
    const { view } = target
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)))
    seen.length = 0
    let states = 0
    const dispatch = view.dispatch.bind(view)
    view.dispatch = (transaction) => {
      states++
      dispatch(transaction)
    }
    expect(target.run('toggleStrong')).toBe('done')
    expect(states).toBe(1)
    expect(seen).toEqual(['Hello@6'])
    expect(target.view.state.doc.firstChild?.firstChild?.marks.map((m) => m.type.name)).toEqual([
      'strong',
    ])
  })

  it('reports both transactions of runCommand: the change, then the closing of its undo step', () => {
    const { seen, onUpdate } = recorder()
    const target = open({ onUpdate })
    const { view } = target
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)))
    seen.length = 0
    const strong = view.state.schema.marks.strong
    if (!strong) throw new Error('no strong mark')
    expect(runCommand(view, 'bold', toggleMark(strong))).toBe('done')
    expect(seen).toEqual(['Hello@6', 'Hello@6'])
  })

  it('reports the closing of an open slash menu first, then the document of setJSON', () => {
    const { seen, onUpdate } = recorder()
    const target = open({ onUpdate, content: emptyDoc })
    caretAtStart(target)
    type(target, '/')
    expect(target.menu.state().open).toBe(true)
    seen.length = 0
    target.setJSON(paragraphs('New'))
    expect(seen).toHaveLength(2)
    expect(seen[0]).toMatch(/^\/@/)
    expect(seen[1]).toMatch(/^New@/)
  })

  it('is called once after setJSON, with the new document', () => {
    const { seen, onUpdate } = recorder()
    const target = open({ onUpdate })
    target.setJSON(paragraphs('Loaded'))
    expect(seen.at(-1)).toMatch(/^Loaded@/)
    expect(seen).toHaveLength(1)
  })

  it('reports a setJSON queued during a composition when it runs, not before', async () => {
    const { seen, onUpdate } = recorder()
    const target = open({ onUpdate })
    compose(target, 'compositionstart')
    expect(target.setJSON(paragraphs('Later'))).toBe('queued')
    expect(seen).toEqual([])
    compose(target, 'compositionend')
    for (let i = 0; i < 3; i++) await Promise.resolve() // the queue runs in a microtask
    expect(seen.at(-1)).toMatch(/^Later@/)
  })

  it('reports a change requested from the listener with a nested call', () => {
    const seen: string[] = []
    let asked = false
    const target = open({
      onUpdate: (e) => {
        seen.push(e.view.state.doc.textContent)
        if (asked) return
        asked = true
        e.setJSON(paragraphs('Nested'))
      },
    })
    const { view } = target
    view.dispatch(view.state.tr.insertText('!', 6))
    expect(seen).toEqual(['Hello!', 'Nested'])
  })

  it('queues a change requested from the listener during a composition, then reports it', async () => {
    const seen: string[] = []
    let asked = false
    const target = open({
      onUpdate: (e) => {
        seen.push(e.view.state.doc.textContent)
        if (asked) return
        asked = true
        expect(e.setJSON(paragraphs('Nested'))).toBe('queued')
      },
    })
    compose(target, 'compositionstart')
    const { view } = target
    view.dispatch(view.state.tr.insertText('!', 6)) // as the input method's own text
    expect(seen).toEqual(['Hello!'])
    compose(target, 'compositionend')
    for (let i = 0; i < 3; i++) await Promise.resolve()
    expect(seen).toEqual(['Hello!', 'Nested'])
  })

  it('is not called after destroy, when every change is refused without an error', () => {
    const { seen, onUpdate } = recorder()
    const changes: number[] = []
    const target = open({ onUpdate, onChange: () => changes.push(1), content: emptyDoc })
    caretAtStart(target)
    type(target, '/')
    expect(target.menu.state().open).toBe(true)
    seen.length = 0
    changes.length = 0
    target.destroy()
    editor = undefined
    expect(target.run('toggleStrong')).toBe('refused')
    expect(target.can('toggleStrong')).toBe(false)
    expect(target.setJSON(paragraphs('Late'))).toBe('refused')
    expect(target.menu.select('heading-1')).toBe('refused') // listed before destroy
    const { view } = target
    expect(() => view.dispatch(view.state.tr.insertText('late'))).not.toThrow()
    expect(view.state.doc.textContent).toBe('/')
    expect(seen).toEqual([])
    expect(changes).toEqual([])
  })
})
