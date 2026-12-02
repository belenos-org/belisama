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

/** Counts every state change of the view from now on: dispatched transactions and replaced states. */
function countStateChanges(target: Editor): { count: number } {
  const counter = { count: 0 }
  const { view } = target
  const dispatch = view.dispatch.bind(view)
  const updateState = view.updateState.bind(view)
  view.dispatch = (transaction) => {
    counter.count++
    dispatch(transaction)
  }
  view.updateState = (state) => {
    counter.count++
    updateState(state)
  }
  return counter
}

/** Lets the microtasks queued by the editor and by ProseMirror run. */
const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

describe('composition guard', () => {
  it('FR-I1: queues setJSON during a composition, changing neither the state nor the document', async () => {
    const editor = open()
    const changes = countStateChanges(editor)
    compose(editor, 'compositionstart')
    expect(editor.view.composing).toBe(true)

    expect(editor.setJSON(paragraphs('Loaded'))).toBe('queued')
    expect(changes.count).toBe(0)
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

  it('FR-I1: keeps request order when a change arrives before the queue has run', async () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ outcome }) => settled.push(outcome) })
    compose(editor, 'compositionstart')
    expect(editor.setJSON(paragraphs('First'))).toBe('queued')
    compose(editor, 'compositionend') // the queue runs in a microtask, not yet
    expect(editor.setJSON(paragraphs('Second'))).toBe('done')
    await settle()
    expect(editor.getJSON()).toEqual(paragraphs('Second'))
    expect(settled).toEqual(['done'])
  })

  it('FR-I1: a queued change that throws is settled refused, the queue goes on, and the error is thrown apart', async () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ outcome }) => settled.push(outcome) })
    const { view } = editor
    const updateState = view.updateState.bind(view)
    let fail = true
    view.updateState = (state) => {
      if (fail) {
        fail = false
        throw new Error('boom')
      }
      updateState(state)
    }
    // Errors thrown in a microtask are caught here instead of failing the run.
    const thrown: unknown[] = []
    const queueMicrotask = globalThis.queueMicrotask
    globalThis.queueMicrotask = (callback) =>
      queueMicrotask(() => {
        try {
          callback()
        } catch (error) {
          thrown.push(error)
        }
      })
    try {
      compose(editor, 'compositionstart')
      expect(editor.setJSON(paragraphs('abc'))).toBe('queued')
      expect(editor.setJSON(paragraphs('def'))).toBe('queued')
      compose(editor, 'compositionend')
      await settle()
      expect(settled).toEqual(['refused', 'done'])
      expect(editor.getJSON()).toEqual(paragraphs('def'))
      expect(thrown).toEqual([new Error('boom')])
      // A later, unrelated request neither throws it nor waits for the next exit.
      expect(editor.setJSON(paragraphs('z'))).toBe('done')
      expect(editor.getJSON()).toEqual(paragraphs('z'))
      await settle()
      expect(thrown).toHaveLength(1)
    } finally {
      globalThis.queueMicrotask = queueMicrotask
    }
  })

  it('FR-I1: runs the queue when ProseMirror leaves a composition without compositionend', async () => {
    const settled: string[] = []
    const editor = open({ onSettled: ({ outcome }) => settled.push(outcome) })
    compose(editor, 'compositionstart')
    expect(editor.setJSON(paragraphs('Queued'))).toBe('queued')
    // prosemirror-view ends a composition on a keydown that is not part of one.
    const key = new testWindow.KeyboardEvent('keydown', { key: 'a', bubbles: true })
    editor.view.dom.dispatchEvent(key as unknown as Event)
    expect(editor.view.composing).toBe(false)
    await settle()
    expect(settled).toEqual(['done'])
    expect(editor.getJSON()).toEqual(paragraphs('Queued'))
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
  it('ADR 0003 §5: runs the queue after ProseMirror has read the composed text', async () => {
    const editor = open()
    const seen: string[] = []
    const guard = guardComposition(editor.view)
    compose(editor, 'compositionstart')
    expect(
      guard.run('read', () => {
        seen.push(editor.view.state.doc.textContent)
        return true
      }),
    ).toBe('queued')
    // The input method writes into the DOM; ProseMirror reads it when the composition ends.
    const text = editor.view.dom.querySelector('p')?.firstChild
    if (text) text.nodeValue = 'Hello wörld'
    compose(editor, 'compositionend')
    await settle()
    expect(seen).toEqual(['Hello wörld'])
    guard.destroy()
  })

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

  it('FR-I1: an onSettled that throws neither stops the queue nor reaches a later caller', async () => {
    const editor = open()
    const order: string[] = []
    const guard = guardComposition(editor.view, ({ name }) => {
      order.push(`settled ${name}`)
      if (name === 'first') throw new Error('host')
    })
    const thrown: unknown[] = []
    const queueMicrotask = globalThis.queueMicrotask
    globalThis.queueMicrotask = (callback) =>
      queueMicrotask(() => {
        try {
          callback()
        } catch (error) {
          thrown.push(error)
        }
      })
    try {
      compose(editor, 'compositionstart')
      guard.run('first', () => order.push('first') > 0)
      guard.run('second', () => order.push('second') > 0)
      compose(editor, 'compositionend')
      await settle()
      expect(order).toEqual(['first', 'settled first', 'second', 'settled second'])
      expect(thrown).toEqual([new Error('host')])
    } finally {
      globalThis.queueMicrotask = queueMicrotask
      guard.destroy()
    }
  })

  it('FR-SU14: a queued change that runs another change through the guard runs it at once, before the next queued one', async () => {
    const editor = open()
    const order: string[] = []
    const guard = guardComposition(editor.view, ({ name }) => order.push(`settled ${name}`))
    compose(editor, 'compositionstart')
    guard.run('first', () => {
      order.push('first')
      return guard.run('inner', () => order.push('inner') > 0) === 'done'
    })
    guard.run('second', () => order.push('second') > 0)
    compose(editor, 'compositionend')
    await settle()
    expect(order).toEqual(['first', 'inner', 'settled first', 'second', 'settled second'])
    guard.destroy()
  })

  it('FR-I1: a change the host requests while the queue is replayed waits for the changes queued before it', async () => {
    const order: string[] = []
    let guard: ReturnType<typeof guardComposition> | undefined
    const request = (name: string) => {
      const outcome = guard?.run(name, () => order.push(name) > 0)
      order.push(`${name} ${outcome}`)
    }
    // The host reacts to a change made by a queued one (onChange), and to a settled outcome.
    const editor = open({ onChange: () => request('on change') })
    guard = guardComposition(editor.view, ({ name }) => {
      order.push(`settled ${name}`)
      if (name === 'second') request('on settled')
    })
    compose(editor, 'compositionstart')
    guard.run('first', () => {
      order.push('first')
      editor.view.dispatch(editor.view.state.tr.insertText('!', 1))
      // Its own request, made after it dispatched, is the host's too: it waits.
      return guard?.run('late', () => order.push('late') > 0) === 'queued'
    })
    guard.run('second', () => order.push('second') > 0)
    compose(editor, 'compositionend')
    await settle()
    expect(order).toEqual([
      'first',
      'on change queued',
      'settled first',
      'second',
      'settled second',
      'on settled queued',
      'on change',
      'settled on change',
      'late',
      'settled late',
      'on settled',
      'settled on settled',
    ])
    guard.destroy()
  })
})
