// SPDX-License-Identifier: CECILL-C
// IME safety (AGENTS.md principle 9; ADR 0003, section 5): belisama dispatches nothing during a
// composition; programmatic changes are queued and run in order after `compositionend`. Each
// later task adds its own programmatic paths to FR-I1 and its key handling to FR-I2.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { guardComposition } from '../src/composition.ts'
import { createEditor, DocumentError, type Editor, type EditorOptions } from '../src/index.ts'
import { testWindow } from './support/dom.ts'

const paragraphs = (...texts: string[]) => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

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

/** Counts the transactions dispatched through the view from now on. */
function countDispatches(target: Editor): { count: number } {
  const counter = { count: 0 }
  const dispatch = target.view.dispatch.bind(target.view)
  target.view.dispatch = (transaction) => {
    counter.count++
    dispatch(transaction)
  }
  return counter
}

/** Lets the microtasks queued by the editor and by ProseMirror run. */
const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

describe('composition guard', () => {
  it('FR-I1: queues setJSON during a composition, dispatching nothing and changing nothing', async () => {
    const editor = open()
    const dispatches = countDispatches(editor)
    compose(editor, 'compositionstart')
    expect(editor.view.composing).toBe(true)

    expect(editor.setJSON(paragraphs('Loaded'))).toBe('queued')
    expect(dispatches.count).toBe(0)
    expect(editor.getJSON()).toEqual(paragraphs('Hello'))

    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(paragraphs('Loaded'))
  })

  it('FR-I1: runs the queued changes in request order and reports each final outcome', async () => {
    const settled: Array<{ name: string; outcome: string; composing: boolean }> = []
    const editor = open({
      onSettled: ({ name, outcome }) =>
        settled.push({ name, outcome, composing: editor.view.composing }),
    })
    compose(editor, 'compositionstart')
    expect(editor.setJSON(paragraphs('First'))).toBe('queued')
    expect(editor.setJSON(paragraphs('Second'))).toBe('queued')
    expect(settled).toEqual([])

    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(paragraphs('Second'))
    // ADR 0003, section 5: the queue runs once ProseMirror has left the composition.
    expect(settled).toEqual([
      { name: 'setJSON', outcome: 'done', composing: false },
      { name: 'setJSON', outcome: 'done', composing: false },
    ])
  })

  it('FR-I1: still refuses an invalid document at once during a composition, queuing nothing', async () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ name }) => settled.push(name) })
    compose(editor, 'compositionstart')
    expect(() => editor.setJSON({ type: 'nope' })).toThrow(DocumentError)
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([])
    expect(editor.getJSON()).toEqual(paragraphs('Hello'))
  })

  it('runs a change at once, without the queue, when no composition is in progress', () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ name }) => settled.push(name) })
    expect(editor.setJSON(paragraphs('Now'))).toBe('done')
    expect(settled).toEqual([])
  })

  it('drops the queue when the editor is destroyed before the composition ends', async () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ name }) => settled.push(name) })
    const dom = editor.view.dom
    compose(editor, 'compositionstart')
    expect(editor.setJSON(paragraphs('Never'))).toBe('queued')
    editor.destroy()
    dom.dispatchEvent(new testWindow.CompositionEvent('compositionend') as unknown as Event)
    await settle()
    expect(settled).toEqual([])
  })
})

describe('guardComposition', () => {
  it('ADR 0003 §5: reports refused for a change that no longer applies, at once or after the composition', async () => {
    const editor = open()
    const settled: Array<{ name: string; outcome: string }> = []
    const guard = guardComposition(editor.view, (result) => settled.push(result))
    expect(guard.run('stale', () => false)).toBe('refused')
    compose(editor, 'compositionstart')
    expect(guard.run('stale', () => false)).toBe('queued')
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([{ name: 'stale', outcome: 'refused' }])
    guard.destroy()
  })
})
