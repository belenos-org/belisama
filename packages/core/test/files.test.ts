// SPDX-License-Identifier: CECILL-C
// Files dropped or pasted, M6-T15 (ADR 0009, section 7): the feature takes every drop or paste
// that carries files, hands the accepted ones to the host's port and inserts the blocks it returns
// at a placeholder's mapped top-level boundary. happy-dom lays nothing out, so the boxes of the
// blocks are stubbed, and `posAtCoords` with them; journey B8 drops and pastes a real file.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { Slice } from 'prosemirror-model'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { type FilesOptions, filesFeature } from '../src/files.ts'
import { ConfigurationError, defaultStrings, type Editor, type NodeJSON } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, find, open, p, select } from './support/editing.ts'
import { compose, settle } from './support/suggestions.ts'
import { testImage } from './support/test-image.ts'

afterEach(closeAll)

/** Blocks are 30 pixels high, 40 apart, from y = 100. */
const TOP = 100
const STEP = 40
const box = (top: number) => new testWindow.DOMRect(100, top, 400, 30) as unknown as DOMRect
const upper = (index: number) => ({ left: 300, top: TOP + index * STEP + 5 })
const lower = (index: number) => ({ left: 300, top: TOP + index * STEP + 25 })

type Call = {
  files: readonly File[]
  source: string
  signal: AbortSignal
  answer: (blocks: unknown) => Promise<void>
  fail: () => Promise<void>
}
type Harness = { editor: Editor; said: string[]; calls: Call[] }

function harness(
  content: NodeJSON,
  options: Partial<FilesOptions> = {},
  more: { editable?: boolean } = {},
): Harness {
  const said: string[] = []
  const calls: Call[] = []
  const editor = open(content, {
    extensions: [testImage],
    ...more,
    features: [
      filesFeature({
        accept: ['image/*', 'text/csv'],
        maxSize: 100,
        onFiles: (files, { source, signal }) =>
          new Promise((resolve, reject) => {
            calls.push({
              files,
              source,
              signal,
              answer: async (blocks) => {
                resolve(blocks as NodeJSON[])
                await settle()
              },
              fail: async () => {
                reject(new Error('upload failed'))
                await settle()
              },
            })
          }),
        ...options,
      }),
    ],
    onAnnounce: (text) => said.push(text),
  })
  editor.view.posAtCoords = ({ top }) => {
    const { view } = editor
    view.state.doc.forEach((_node, pos, index) => {
      const dom = view.nodeDOM(pos) as HTMLElement
      dom.getBoundingClientRect = () => box(TOP + index * STEP)
    })
    const index = Math.floor((top - TOP) / STEP)
    if (index < 0 || index >= view.state.doc.childCount) return null
    const pos = view.state.doc.resolve(0).posAtIndex(index)
    return { pos: pos + 1, inside: pos, affinity: 0 }
  }
  return { editor, said, calls }
}

const file = (name: string, type: string, size = 10) => ({ name, type, size }) as unknown as File
const png = (name = 'photo.png') => file(name, 'image/png')

/** A DataTransfer with `files` and the given data. */
function transfer(files: readonly File[], data: Record<string, string> = {}) {
  return {
    files,
    types: [...Object.keys(data), ...(files.length > 0 ? ['Files'] : [])],
    getData: (type: string) => data[type] ?? '',
    dropEffect: 'none',
  }
}
function fire(editor: Editor, type: string, props: Record<string, unknown>): Event {
  const event = new testWindow.Event(type, { bubbles: true, cancelable: true }) as unknown as Event
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(event, key, { value, configurable: true })
  }
  editor.view.dom.dispatchEvent(event)
  return event
}
const paste = (editor: Editor, files: readonly File[], data: Record<string, string> = {}) =>
  fire(editor, 'paste', { clipboardData: transfer(files, data) })
const at = (point: { left: number; top: number }) => ({ clientX: point.left, clientY: point.top })
const drop = (editor: Editor, point: { left: number; top: number }, files: readonly File[]) =>
  fire(editor, 'drop', { ...at(point), dataTransfer: transfer(files) })
const dragOver = (editor: Editor, point: { left: number; top: number }) =>
  fire(editor, 'dragover', { ...at(point), dataTransfer: { ...transfer([]), types: ['Files'] } })

const texts = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((child) => void out.push(child.textContent || child.type.name))
  return out
}
const pending = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('.belisama-files-pending')].map((node) => node.textContent)
const marked = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((_node, pos, index) => {
    const { classList } = editor.view.nodeDOM(pos) as HTMLElement
    if (classList.contains('belisama-drop-before')) out.push(`before ${index}`)
    if (classList.contains('belisama-drop-after')) out.push(`after ${index}`)
  })
  return out
}
const three = () => doc(p('Alpha'), p('Bravo'), p('Charlie'))
const S = defaultStrings

describe('M6-T15-1: every drop or paste carrying files is taken', () => {
  it('M6-T15-1: a pasted and a dropped file are prevented and reach the port', () => {
    const { editor, calls, said } = harness(three())
    select(editor, 'Alpha', 1)
    expect(paste(editor, [png()]).defaultPrevented).toBe(true)
    expect(drop(editor, lower(1), [png('b.gif')]).defaultPrevented).toBe(true)
    expect(calls.map((call) => [call.source, call.files.map((f) => f.name)])).toEqual([
      ['paste', ['photo.png']],
      ['drop', ['b.gif']],
    ])
    expect(said).toEqual([S.filesPending(1), S.filesPending(1)])
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
  })

  it('M6-T15-1: files refused by type or size are announced, the others reach the port', () => {
    const { editor, calls, said } = harness(three())
    select(editor, 'Alpha', 1)
    const files = [png(), file('a.pdf', 'application/pdf'), file('big.png', 'image/png', 101)]
    expect(paste(editor, [...files, file('t.csv', 'TEXT/CSV')]).defaultPrevented).toBe(true)
    expect(calls[0]?.files.map((f) => f.name)).toEqual(['photo.png', 't.csv'])
    expect(said).toEqual([`${S.filesPending(2)} ${S.filesRefused(2)}`])
  })

  it('M6-T15-1: when every file is refused, the event is still prevented and the port not called', () => {
    const { editor, calls, said } = harness(three(), { accept: [] })
    select(editor, 'Alpha', 1)
    expect(drop(editor, upper(0), [png(), png('b.png')]).defaultPrevented).toBe(true)
    expect(calls).toEqual([])
    expect(said).toEqual([S.filesRefused(2)])
    expect(pending(editor)).toEqual([])
  })

  it('M6-T15-1: read-only refuses every file, prevented and announced', () => {
    const { editor, calls, said } = harness(three(), {}, { editable: false })
    expect(paste(editor, [png()]).defaultPrevented).toBe(true)
    expect(drop(editor, upper(0), [png()]).defaultPrevented).toBe(true)
    expect(calls).toEqual([])
    expect(said).toEqual([S.filesRefused(1), S.filesRefused(1)])
  })

  it('M6-T15-1: a file dragged over the editor is let in, with the drop indicator', () => {
    const { editor } = harness(three())
    expect(dragOver(editor, lower(0)).defaultPrevented).toBe(true)
    expect(marked(editor)).toEqual(['after 0'])
    dragOver(editor, upper(2))
    expect(marked(editor)).toEqual(['before 2'])
    drop(editor, upper(2), [png()])
    expect(marked(editor)).toEqual([])
  })

  it('M6-T15-1: refuses options without accept or onFiles', () => {
    const bad = (options: unknown) => () => filesFeature(options as FilesOptions)
    expect(bad({ onFiles: async () => [] })).toThrow(ConfigurationError)
    expect(bad({ accept: ['image/*'] })).toThrow(ConfigurationError)
  })
})

describe('M6-T15-2: HTML and files', () => {
  it('M6-T15-2: HTML wins by default', () => {
    const { editor, calls } = harness(doc(p('Alpha')))
    select(editor, 'Alpha', 5)
    const event = paste(editor, [png()], { 'text/html': '<p>Pasted</p>', 'text/plain': 'Pasted' })
    expect(calls).toEqual([])
    expect(event.defaultPrevented).toBe(true) // by ProseMirror, which pasted the HTML
    expect(editor.view.state.doc.textContent).toContain('Pasted')
  })

  it('M6-T15-2: files win with preferFiles', () => {
    const { editor, calls } = harness(doc(p('Alpha')), { preferFiles: true })
    select(editor, 'Alpha', 5)
    paste(editor, [png()], { 'text/html': '<p>Pasted</p>' })
    expect(calls).toHaveLength(1)
    expect(editor.view.state.doc.textContent).toBe('Alpha')
  })
})

describe('M6-T15-3: insertion at the placeholder', () => {
  it('M6-T15-3: a drop inserts at its boundary, mapped, as one undo step', async () => {
    const { editor, calls, said } = harness(three())
    drop(editor, lower(1), [png(), png('b.png')])
    expect(pending(editor)).toEqual([S.filesPending(2)])
    // An edit before the boundary moves it.
    editor.view.dispatch(editor.view.state.tr.insert(1, editor.view.state.schema.text('X')))
    const zero = editor.view.state.schema.nodeFromJSON(p('Zero'))
    editor.view.dispatch(editor.view.state.tr.insert(0, zero))
    expect(texts(editor)).toEqual(['Zero', 'XAlpha', 'Bravo', 'Charlie'])
    await calls[0]?.answer([p('One'), p('Two')])
    expect(texts(editor)).toEqual(['Zero', 'XAlpha', 'Bravo', 'One', 'Two', 'Charlie'])
    expect(pending(editor)).toEqual([])
    expect(said.at(-1)).toBe(S.filesInserted(2))
    editor.run('undo')
    expect(texts(editor)).toEqual(['Zero', 'XAlpha', 'Bravo', 'Charlie'])
  })

  it('M6-T15-3: a paste goes after the selection’s block, or replaces an empty paragraph', async () => {
    const { editor, calls } = harness(doc(p('Alpha'), p(), p('Charlie')))
    select(editor, 'Alpha', 2)
    paste(editor, [png()])
    await calls[0]?.answer([p('One')])
    expect(texts(editor)).toEqual(['Alpha', 'One', 'paragraph', 'Charlie'])
    const { state } = editor.view
    editor.view.dispatch(
      state.tr.setSelection(TextSelection.create(state.doc, find(editor, 'One') + 5)),
    )
    paste(editor, [png()])
    await calls[1]?.answer([p('Two')])
    expect(texts(editor)).toEqual(['Alpha', 'One', 'Two', 'Charlie'])
  })

  it('M6-T15-3: blocks answered during a composition are inserted after compositionend', async () => {
    const { editor, calls } = harness(three())
    drop(editor, upper(0), [png()])
    compose(editor, 'compositionstart')
    await calls[0]?.answer([p('One')])
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    compose(editor, 'compositionend')
    await settle()
    expect(texts(editor)).toEqual(['One', 'Alpha', 'Bravo', 'Charlie'])
  })

  it('M6-T15-3: an insertion queued behind read-only is refused and its placeholder removed', async () => {
    const { editor, calls, said } = harness(three())
    drop(editor, upper(0), [png()])
    compose(editor, 'compositionstart')
    expect(editor.setEditable(false)).toBe('queued')
    await calls[0]?.answer([p('One')])
    compose(editor, 'compositionend')
    await settle()
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    expect(pending(editor)).toEqual([])
    expect(said.at(-1)).toBe(S.filesRefused(1))
  })
})

describe('M6-T15-4: the answered JSON is untrusted', () => {
  it('M6-T15-4: refused blocks are dropped and counted; an image source must be allowed', async () => {
    const { editor, calls, said } = harness(three())
    drop(editor, upper(1), [png()])
    await calls[0]?.answer([
      p('One'),
      { type: 'nope' },
      { type: 'test_image', attrs: { src: 'javascript:alert(1)' } },
      { type: 'test_image', attrs: { src: 'https://example.org/a.png' } },
      { type: 'text', text: 'inline' },
    ])
    expect(texts(editor)).toEqual(['Alpha', 'One', 'test_image', 'Bravo', 'Charlie'])
    expect(said.at(-1)).toBe(`${S.filesInserted(2)} ${S.filesRefused(3)}`)
  })

  it('M6-T15-4: an answer that is not a list, or a failed port, only removes the placeholder', async () => {
    const { editor, calls, said } = harness(three())
    drop(editor, upper(1), [png()])
    drop(editor, upper(2), [png()])
    await calls[0]?.answer({ type: 'paragraph' })
    await calls[1]?.fail()
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    expect(pending(editor)).toEqual([])
    expect(said.at(-1)).toBe(S.filesRefused(1))
  })
})

describe('M6-T15-5: abort and independence', () => {
  it('M6-T15-5: destroy aborts the signal and drops the answer', async () => {
    const { editor, calls } = harness(three())
    drop(editor, upper(1), [png()])
    editor.destroy()
    expect(calls[0]?.signal.aborted).toBe(true)
    await calls[0]?.answer([p('One')])
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
  })

  it('M6-T15-5: setJSON aborts the signal and drops the answer', async () => {
    const { editor, calls } = harness(three())
    drop(editor, upper(1), [png()])
    editor.setJSON(doc(p('New')))
    expect(calls[0]?.signal.aborted).toBe(true)
    expect(pending(editor)).toEqual([])
    await calls[0]?.answer([p('One')])
    expect(texts(editor)).toEqual(['New'])
    // The feature still works on the new document.
    drop(editor, lower(0), [png()])
    expect(calls[1]?.signal.aborted).toBe(false)
    await calls[1]?.answer([p('Two')])
    expect(texts(editor)).toEqual(['New', 'Two'])
  })

  it('M6-T15-5: two pending placeholders insert independently, each at its boundary', async () => {
    const { editor, calls } = harness(three())
    drop(editor, upper(0), [png()])
    drop(editor, lower(2), [png(), png('b.png')])
    expect(pending(editor)).toEqual([S.filesPending(1), S.filesPending(2)])
    await calls[1]?.answer([p('Two')])
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Two'])
    expect(pending(editor)).toEqual([S.filesPending(1)])
    await calls[0]?.answer([p('One')])
    expect(texts(editor)).toEqual(['One', 'Alpha', 'Bravo', 'Charlie', 'Two'])
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Two'])
  })
})

describe('M6-T15-6: internal drags', () => {
  it('M6-T15-6: a drop during the editor’s own drag never reaches the port', () => {
    const { editor, calls } = harness(three())
    editor.view.dragging = { slice: Slice.empty, move: false }
    dragOver(editor, lower(0))
    expect(marked(editor)).toEqual([])
    drop(editor, lower(0), [png()])
    expect(calls).toEqual([])
  })
})
