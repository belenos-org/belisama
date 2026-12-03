// SPDX-License-Identifier: CECILL-C
// The block handle, M6-T14 (ADR 0009, section 5): the headless handle state, the drag that a
// host's handle starts, the drop boundary, the drop indicator and the drop. happy-dom lays nothing
// out, so the boxes of the editor and its blocks are stubbed, and `posAtCoords` with them;
// e2e/block-handle.e2e.ts and journey B7 drag a real handle in Chromium (M6-T14-6).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import type { Node } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type BlockActionsOptions,
  blockActions,
  blockActionsFeature,
  dropBoundary,
  type HandleState,
} from '../src/block-actions.ts'
import { defaultStrings, type Editor, type NodeJSON } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, find, li, open, p, select, ul } from './support/editing.ts'

afterEach(closeAll)

/** Blocks are 30 pixels high, 40 apart, from y = 100; the editor spans x = 100 to 500. */
const TOP = 100
const STEP = 40
const HEIGHT = 30
const box = (left: number, top: number, width: number, height: number) =>
  new testWindow.DOMRect(left, top, width, height) as unknown as DOMRect

type Harness = {
  editor: Editor
  said: string[]
  states: (HandleState | null)[]
  /** Runs what the feature scheduled, as the next frame would. */
  flush: () => void
  /** Runs the delayed callbacks, with their delays. */
  delays: { ms: number; run: () => void }[]
  /** Moves every box by `dy` pixels, as a scroll does. */
  shift: (dy: number) => void
}

function harness(content: NodeJSON, options: BlockActionsOptions = {}): Harness {
  const said: string[] = []
  const states: (HandleState | null)[] = []
  const queue: (() => void)[] = []
  const delays: { ms: number; run: () => void }[] = []
  const editor = open(content, {
    features: [
      blockActionsFeature({
        onHandle: (state) => states.push(state),
        schedule: (run) => queue.push(run),
        delay: (run, ms) => delays.push({ ms, run }),
        ...options,
      }),
    ],
    onAnnounce: (text) => said.push(text),
  })
  let offset = 0
  const layout = () => {
    const { view } = editor
    if (view.isDestroyed) return
    const count = view.state.doc.childCount
    view.dom.getBoundingClientRect = () => box(100, TOP + offset, 400, count * STEP)
    view.state.doc.forEach((_node, pos, index) => {
      const dom = view.nodeDOM(pos) as HTMLElement
      dom.getBoundingClientRect = () => box(100, TOP + offset + index * STEP, 400, HEIGHT)
    })
  }
  layout()
  // The real posAtCoords needs a layout: the position inside the block under the point, if any.
  editor.view.posAtCoords = ({ top }) => {
    layout()
    const index = Math.floor((top - TOP - offset) / STEP)
    const { doc: current } = editor.view.state
    if (index < 0 || index >= current.childCount) return null
    const pos = current.resolve(0).posAtIndex(index)
    return { pos: pos + 1, inside: pos, affinity: 0 }
  }
  const flush = () => {
    layout()
    for (const run of queue.splice(0)) run()
  }
  return {
    editor,
    said,
    states,
    flush,
    delays,
    shift: (dy) => {
      offset += dy
    },
  }
}

const four = () => doc(p('Alpha'), p('Bravo'), p('Charlie'), p('Delta'))
const texts = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((child) => void out.push(child.textContent))
  return out
}
/** A point in the upper or lower half of a block. */
const upper = (index: number) => ({ left: 300, top: TOP + index * STEP + 5 })
const lower = (index: number) => ({ left: 300, top: TOP + index * STEP + 25 })

/** Dispatches an event of `type` with the given properties. */
function fire(target: EventTarget, type: string, props: Record<string, unknown> = {}): Event {
  const event = new testWindow.Event(type, { bubbles: true, cancelable: true }) as unknown as Event
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(event, key, { value, configurable: true })
  }
  target.dispatchEvent(event)
  return event
}
const pointer = (x: number, y: number) => fire(document, 'pointermove', { clientX: x, clientY: y })

/** A DataTransfer that records what is written to it. */
function transfer(read: Record<string, string> = {}) {
  const data: Record<string, string> = { ...read }
  const images: unknown[] = []
  return {
    data,
    images,
    effectAllowed: 'uninitialized',
    dropEffect: 'none',
    types: Object.keys(read),
    files: [],
    items: [],
    setData: (type: string, value: string) => {
      data[type] = value
    },
    getData: (type: string) => data[type] ?? '',
    clearData: () => {
      for (const key of Object.keys(data)) delete data[key]
    },
    setDragImage: (image: unknown) => void images.push(image),
  }
}
/** A `dragstart` event of the host's handle. */
function dragStart() {
  const dataTransfer = transfer()
  let prevented = false
  const event = {
    type: 'dragstart',
    dataTransfer,
    preventDefault: () => {
      prevented = true
    },
  } as unknown as DragEvent
  return { event, dataTransfer, prevented: () => prevented }
}
const dropAt = (editor: Editor, at: { left: number; top: number }, more = {}) =>
  fire(editor.view.dom, 'drop', {
    clientX: at.left,
    clientY: at.top,
    dataTransfer: transfer(),
    ...more,
  })
const dragOver = (editor: Editor, at: { left: number; top: number }) =>
  fire(editor.view.dom, 'dragover', { clientX: at.left, clientY: at.top, dataTransfer: transfer() })
const marked = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((_node, pos, index) => {
    const { classList } = editor.view.nodeDOM(pos) as HTMLElement
    if (classList.contains('belisama-drop-before')) out.push(`before ${index}`)
    if (classList.contains('belisama-drop-after')) out.push(`after ${index}`)
  })
  return out
}

describe('M6-T14-1: the handle state', () => {
  it('M6-T14-1: the state of the selection’s block, through the injected scheduler', () => {
    const { editor, states, flush } = harness(four())
    select(editor, 'Bravo', 1)
    expect(states).toEqual([]) // nothing before the scheduler runs
    flush()
    expect(states).toEqual([
      {
        index: 1,
        count: 4,
        rect: { left: 100, top: 140, right: 500, bottom: 170, width: 400, height: 30 },
        canMoveUp: true,
        canMoveDown: true,
        attributes: {
          id: 'article-block-handle',
          'aria-label': 'Block 2 of 4: actions',
          draggable: 'true',
          'aria-haspopup': 'menu',
          'aria-expanded': 'false',
          'aria-controls': 'article-block-menu',
        },
      },
    ])
    flush()
    expect(states).toHaveLength(1) // an unchanged state is not reported again
  })

  it('M6-T14-1: canMoveUp and canMoveDown follow the edges and movable', () => {
    const movable = (node: Node) => node.textContent !== 'Charlie'
    const { editor, states, flush } = harness(four(), { movable })
    select(editor, 'Alpha', 0)
    flush()
    expect(states.at(-1)).toMatchObject({ index: 0, canMoveUp: false, canMoveDown: true })
    select(editor, 'Delta', 0)
    flush()
    expect(states.at(-1)).toMatchObject({ index: 3, canMoveUp: true, canMoveDown: false })
    select(editor, 'Charlie', 0)
    flush()
    expect(states.at(-1)).toMatchObject({ index: 2, canMoveUp: false, canMoveDown: false })
  })

  it('M6-T14-1: the pointer wins inside the editor and its gutter, else the selection’s block', () => {
    const { editor, states, flush } = harness(four())
    select(editor, 'Alpha', 0)
    flush()
    pointer(300, TOP + 2 * STEP + 10) // over Charlie
    expect(states.at(-1)?.index).toBe(0) // not before the scheduler runs
    flush()
    expect(states.at(-1)?.index).toBe(2)
    pointer(100 - 48, TOP + 3 * STEP + 10) // in the gutter, beside Delta
    flush()
    expect(states.at(-1)?.index).toBe(3)
    pointer(300, TOP + STEP + HEIGHT + 5) // between Bravo and Charlie: Bravo's band
    flush()
    expect(states.at(-1)?.index).toBe(1)
    pointer(100 - 49, TOP + 3 * STEP + 10) // left of the gutter
    flush()
    expect(states.at(-1)?.index).toBe(0)
    pointer(300, TOP + 4 * STEP + 5) // below the editor
    flush()
    expect(states.at(-1)?.index).toBe(0)
    expect(states.at(-1)?.attributes['aria-label']).toBe('Block 1 of 4: actions')
  })

  it('M6-T14-1: the gutter option widens the area', () => {
    const { editor, states, flush } = harness(four(), { gutter: 80 })
    select(editor, 'Alpha', 0)
    pointer(100 - 80, TOP + 3 * STEP + 10)
    flush()
    expect(states.at(-1)?.index).toBe(3)
  })

  it('M6-T14-1: outside the pointer’s area, the state follows block mode', () => {
    const { editor, states, flush } = harness(four())
    select(editor, 'Alpha', 0)
    editor.run('selectBlock', 3)
    flush()
    expect(states.at(-1)?.index).toBe(3)
  })

  it('M6-T14-1: the rect is recomputed on scroll and on resize', () => {
    const { editor, states, flush, shift } = harness(four())
    select(editor, 'Bravo', 0)
    flush()
    expect(states.at(-1)?.rect.top).toBe(140)
    shift(-25)
    fire(document, 'scroll')
    flush()
    expect(states.at(-1)?.rect.top).toBe(115)
    shift(-25)
    fire(editor.view.dom.ownerDocument.defaultView as unknown as EventTarget, 'resize')
    flush()
    expect(states.at(-1)?.rect.top).toBe(90)
    expect(states).toHaveLength(3)
  })

  it('M6-T14-1: the handle’s name comes from Strings', () => {
    expect(defaultStrings.blockHandle(3, 7)).toBe('Block 3 of 7: actions')
  })

  it('M6-T14-1: destroying the editor reports null and stops listening', () => {
    const { editor, states, flush } = harness(four())
    flush()
    editor.destroy()
    expect(states.at(-1)).toBe(null)
    const before = states.length
    pointer(300, TOP + 10)
    flush()
    expect(states).toHaveLength(before)
  })

  it.each([
    ['pointermove', () => pointer(300, TOP + 10)],
    ['scroll', () => fire(document, 'scroll')],
    ['resize', () => fire(document.defaultView as unknown as EventTarget, 'resize')],
  ])('M6-T14-1: after destroy, a %s schedules nothing', (_name, event) => {
    const scheduled: (() => void)[] = []
    const { editor } = harness(four(), { schedule: (run) => scheduled.push(run) })
    for (const run of scheduled.splice(0)) run()
    editor.destroy()
    event()
    expect(scheduled).toHaveLength(0)
  })
})

describe('M6-T14-1: the handle follows the actions menu', () => {
  it('M6-T14-1: aria-expanded is "true" while the menu is open and "false" once it closes', () => {
    const { editor, states, flush } = harness(four())
    select(editor, 'Bravo', 1)
    flush()
    expect(states.at(-1)?.attributes['aria-expanded']).toBe('false')
    const actions = blockActions(editor)
    expect(actions.open(1)).toBe(true)
    flush()
    expect(actions.state().open).toBe(true)
    expect(states.at(-1)?.index).toBe(1)
    expect(states.at(-1)?.attributes['aria-expanded']).toBe('true')
    actions.close()
    flush()
    expect(actions.state().open).toBe(false)
    expect(states.at(-1)?.attributes['aria-expanded']).toBe('false')
  })
})

describe('M6-T14-2: dropBoundary', () => {
  it('M6-T14-2: the boundary before or after the top-level block, by half its height', () => {
    const { editor } = harness(four())
    expect(dropBoundary(editor.view, upper(2))).toBe(2)
    expect(dropBoundary(editor.view, lower(2))).toBe(3)
    expect(dropBoundary(editor.view, upper(0))).toBe(0)
    expect(dropBoundary(editor.view, lower(3))).toBe(4)
    expect(dropBoundary(editor.view, { left: 300, top: 0 })).toBe(null) // outside the editor
  })

  it('M6-T14-2: inside a list, the boundary is the list’s', () => {
    const { editor } = harness(doc(p('Alpha'), ul(li(p('one')), li(p('two'))), p('Delta')))
    const deep = find(editor, 'two')
    editor.view.posAtCoords = () => ({ pos: deep, inside: deep - 1, affinity: 0 })
    expect(dropBoundary(editor.view, upper(1))).toBe(1)
    expect(dropBoundary(editor.view, lower(1))).toBe(2)
  })
})

describe('M6-T14-3: the drag and the drop', () => {
  it('M6-T14-3: startDrag enters block mode and writes the block as the view’s drag', () => {
    const { editor, said, flush } = harness(four())
    select(editor, 'Alpha', 0)
    pointer(300, upper(1).top)
    flush()
    const { event, dataTransfer, prevented } = dragStart()
    blockActions(editor).startDrag(event)
    expect(prevented()).toBe(false)
    expect(said).toEqual(['Block 2 of 4 selected'])
    expect(dataTransfer.data['text/html']).toMatch(/<p[^>]*>Bravo<\/p>/)
    expect(dataTransfer.data['text/plain']).toBe('Bravo')
    expect(dataTransfer.images).toEqual([editor.view.nodeDOM(find(editor, 'Bravo') - 1)])
    const dragging = editor.view.dragging
    expect(dragging?.move).toBe(true)
    expect(dragging?.slice.content.firstChild?.textContent).toBe('Bravo')
  })

  it('M6-T14-3: a drop runs moveBlockTo at the boundary, one undo step, announced', () => {
    const { editor, said, flush } = harness(four())
    select(editor, 'Alpha', 0)
    flush()
    blockActions(editor).startDrag(dragStart().event)
    const event = dropAt(editor, lower(2))
    expect(event.defaultPrevented).toBe(true)
    expect(texts(editor)).toEqual(['Bravo', 'Charlie', 'Alpha', 'Delta'])
    expect(said.at(-1)).toBe('Moved to position 3 of 4')
    expect(editor.view.dragging).toBe(null)
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T14-3: a copy drop runs duplicateBlock at the boundary', () => {
    const { editor, said, flush } = harness(four())
    select(editor, 'Delta', 0)
    flush()
    blockActions(editor).startDrag(dragStart().event)
    // Ctrl, or Alt on macOS (ProseMirror's dragCopies rule): both, whatever the platform here.
    dropAt(editor, upper(0), { ctrlKey: true, altKey: true })
    expect(texts(editor)).toEqual(['Delta', 'Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(said.at(-1)).toBe('Copy at position 1 of 5')
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T14-3: a drop on the block’s own boundaries changes nothing and is still taken', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 0)
    flush()
    blockActions(editor).startDrag(dragStart().event)
    expect(dropAt(editor, upper(2)).defaultPrevented).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T14-3: other drops keep ProseMirror’s behaviour', () => {
    const { editor } = harness(four())
    const at = find(editor, 'Charlie') + 3
    editor.view.posAtCoords = () => ({ pos: at, inside: -1, affinity: 0 })
    dropAt(editor, upper(2), { dataTransfer: transfer({ 'text/plain': 'Zulu' }) })
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'ChaZulurlie', 'Delta'])
  })

  it('M6-T14-3: endDrag clears the view’s drag 50 ms later, through the injected delay', () => {
    const { editor, delays, flush } = harness(four())
    flush()
    const actions = blockActions(editor)
    actions.startDrag(dragStart().event)
    expect(editor.view.dragging).not.toBe(null)
    actions.endDrag()
    expect(delays.map(({ ms }) => ms)).toEqual([50])
    expect(editor.view.dragging).not.toBe(null)
    for (const { run } of delays.splice(0)) run()
    expect(editor.view.dragging).toBe(null)
  })

  it('M6-T14-3: endDrag leaves another drag alone', () => {
    const { editor, delays } = harness(four())
    const actions = blockActions(editor)
    actions.startDrag(dragStart().event)
    actions.endDrag()
    const other = { slice: editor.view.state.doc.slice(1, 3), move: true }
    editor.view.dragging = other
    for (const { run } of delays.splice(0)) run()
    expect(editor.view.dragging).toBe(other)
  })

  it('M6-T14-3: a block that movable rejects is not dragged', () => {
    const { editor } = harness(four(), { movable: (node) => node.textContent !== 'Alpha' })
    select(editor, 'Alpha', 0)
    const { event, prevented } = dragStart()
    blockActions(editor).startDrag(event)
    expect(prevented()).toBe(true)
    expect(editor.view.dragging).toBe(null)
  })

  it('M6-T14-3: a handle index left stale by a change, before the next frame, drags the selection’s block', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 0)
    pointer(300, upper(3).top)
    flush()
    const { view } = editor
    const size = view.state.doc.content.size
    view.dispatch(view.state.tr.delete(size - view.state.doc.child(3).nodeSize, size))
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    const { event, prevented } = dragStart()
    expect(() => blockActions(editor).startDrag(event)).not.toThrow()
    expect(prevented()).toBe(false)
    expect(editor.view.dragging?.slice.content.firstChild?.textContent).toBe('Bravo')
  })

  it('M6-T14-3: a handle index still in range but shifted by a change drags the selection’s block, not another', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 0)
    pointer(300, upper(2).top)
    flush()
    const { view } = editor
    view.dispatch(view.state.tr.delete(0, view.state.doc.child(0).nodeSize))
    expect(texts(editor)).toEqual(['Bravo', 'Charlie', 'Delta'])
    const { event, prevented } = dragStart()
    blockActions(editor).startDrag(event)
    expect(prevented()).toBe(false)
    expect(editor.view.dragging?.slice.content.firstChild?.textContent).toBe('Bravo')
  })
})

describe('M6-T14-4: the drop indicator', () => {
  it('M6-T14-4: marks the block next to the boundary during the drag, not in history', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Alpha', 0)
    flush()
    blockActions(editor).startDrag(dragStart().event)
    dragOver(editor, lower(2))
    expect(marked(editor)).toEqual(['after 2'])
    dragOver(editor, upper(1))
    expect(marked(editor)).toEqual(['before 1'])
    dropAt(editor, upper(1))
    expect(marked(editor)).toEqual([])
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(editor.run('undo')).toBe('refused') // the indicator added no undo step
  })

  it('M6-T14-4: is removed when the drag leaves the editor and when it ends', () => {
    const { editor, delays, flush } = harness(four())
    flush()
    const actions = blockActions(editor)
    actions.startDrag(dragStart().event)
    dragOver(editor, lower(1))
    const inner = editor.view.nodeDOM(0) as HTMLElement
    fire(editor.view.dom, 'dragleave', { relatedTarget: inner })
    expect(marked(editor)).toEqual(['after 1']) // still inside
    fire(editor.view.dom, 'dragleave', { relatedTarget: document.body })
    expect(marked(editor)).toEqual([])
    dragOver(editor, lower(1))
    actions.endDrag()
    expect(marked(editor)).toEqual([])
    for (const { run } of delays.splice(0)) run()
  })

  it('M6-T14-4: is not shown for a drag that is not the handle’s', () => {
    const { editor } = harness(four())
    dragOver(editor, lower(1))
    expect(marked(editor)).toEqual([])
  })

  it('M6-T14-4: nothing is written in the host’s DOM', () => {
    const { editor, flush } = harness(four())
    flush()
    const mount = editor.view.dom.parentElement as HTMLElement
    const host = document.body.innerHTML.replace(editor.view.dom.outerHTML, '')
    const children = [...mount.children]
    blockActions(editor).startDrag(dragStart().event)
    dragOver(editor, lower(1))
    expect([...mount.children]).toEqual(children)
    expect(document.body.innerHTML.replace(editor.view.dom.outerHTML, '')).toBe(host)
    dropAt(editor, lower(1))
    expect(document.body.innerHTML.replace(editor.view.dom.outerHTML, '')).toBe(host)
  })
})

describe('M6-T14-5: read-only', () => {
  it('M6-T14-5: the handle state is null and comes back with editing', () => {
    const { editor, states, flush } = harness(four())
    flush()
    editor.setEditable(false)
    flush()
    expect(states.at(-1)).toBe(null)
    editor.setEditable(true)
    flush()
    expect(states.at(-1)?.index).toBe(0)
  })

  it('M6-T14-5: a drag is refused and so is a drop', () => {
    const { editor, said, flush } = harness(four())
    flush()
    const actions = blockActions(editor)
    editor.setEditable(false)
    const { event, prevented } = dragStart()
    actions.startDrag(event)
    expect(prevented()).toBe(true)
    expect(editor.view.dragging).toBe(null)
    editor.setEditable(true)
    actions.startDrag(dragStart().event)
    editor.setEditable(false)
    dragOver(editor, lower(2))
    expect(marked(editor)).toEqual([])
    dropAt(editor, lower(2))
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    // Read-only ends the block mode that startDrag entered.
    expect(said).toEqual(['Block 1 of 4 selected', 'Block released'])
  })
})

/** The indices of the blocks that preview marks. */
const targeted = (editor: Editor) => {
  const out: number[] = []
  editor.view.state.doc.forEach((_node, pos, index) => {
    const dom = editor.view.nodeDOM(pos) as HTMLElement
    if (dom.classList.contains('belisama-block-targeted')) out.push(index)
  })
  return out
}
const compose = (editor: Editor, type: 'compositionstart' | 'compositionend') =>
  editor.view.dom.dispatchEvent(
    new testWindow.CompositionEvent(type, { bubbles: true }) as unknown as Event,
  )

describe('M6-T19-1: preview marks the handle’s block', () => {
  it('M6-T19-1: preview(true) marks the handle’s block through view state; preview(false) unmarks it', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 1)
    flush()
    const before = editor.view.state.doc
    const actions = blockActions(editor)
    actions.preview(true)
    expect(targeted(editor)).toEqual([1])
    expect(editor.view.state.doc).toBe(before)
    expect(editor.getJSON()).toEqual(four())
    actions.preview(false)
    expect(targeted(editor)).toEqual([])
    expect(editor.run('undo')).toBe('refused') // neither added an undo step
  })

  it('M6-T19-1: marks nothing before the handle has a block, then its block', () => {
    const { editor, flush } = harness(four())
    blockActions(editor).preview(true)
    expect(targeted(editor)).toEqual([])
    flush()
    expect(targeted(editor)).toEqual([0])
  })
})

describe('M6-T19-2: the mark follows the handle', () => {
  it('M6-T19-2: to another block, and with its block when it moves', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 1)
    flush()
    blockActions(editor).preview(true)
    pointer(300, TOP + 2 * STEP + 10) // over Charlie
    flush()
    expect(targeted(editor)).toEqual([2])
    pointer(0, 0) // outside: the selection's block
    flush()
    expect(targeted(editor)).toEqual([1])
    expect(editor.run('moveBlockDown')).toBe('done')
    flush()
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(targeted(editor)).toEqual([2])
  })

  it('M6-T19-2: the mark moves with its block at once, before the next frame', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 1)
    flush()
    blockActions(editor).preview(true)
    expect(editor.run('moveBlockDown')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(targeted(editor)).toEqual([2]) // on Bravo, not on Charlie at Bravo's old place
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(targeted(editor)).toEqual([1])
    select(editor, 'Bravo', 3)
    editor.view.dispatch(editor.view.state.tr.insertText('!')) // typing in it keeps the mark
    expect(targeted(editor)).toEqual([1])
    flush()
    expect(targeted(editor)).toEqual([1])
  })

  it('M6-T19-2: deleting the previewed last block marks no other block until the handle moves', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Delta', 1)
    flush()
    blockActions(editor).preview(true)
    expect(targeted(editor)).toEqual([3])
    expect(editor.run('deleteBlock')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    expect(targeted(editor)).toEqual([])
    flush()
    expect(targeted(editor)).toEqual([2]) // the handle's block now: the selection's
  })

  it('M6-T19-2: removed when the handle state is null, in read-only; not back with editing', () => {
    const { editor, states, flush } = harness(four())
    flush()
    blockActions(editor).preview(true)
    expect(targeted(editor)).toEqual([0])
    editor.setEditable(false)
    flush()
    expect(states.at(-1)).toBe(null)
    expect(targeted(editor)).toEqual([])
    editor.setEditable(true)
    flush()
    expect(targeted(editor)).toEqual([]) // the host asks again when its handle is hovered again
  })

  it('M6-T19-2: removed on destroy, and preview after it does nothing', () => {
    const { editor, flush } = harness(four())
    flush()
    const actions = blockActions(editor)
    actions.preview(true)
    expect(document.querySelectorAll('.belisama-block-targeted')).toHaveLength(1)
    editor.destroy()
    expect(document.querySelectorAll('.belisama-block-targeted')).toHaveLength(0)
    expect(() => actions.preview(true)).not.toThrow()
  })
})

describe('M6-T19-3: composition', () => {
  // The proof of the handle's compositionend listener: a composition that changes nothing leaves
  // ProseMirror's view undamaged, so its endComposition (prosemirror-view 1.44.0) updates nothing.
  it('M6-T19-3: nothing is dispatched during a composition; the request applies after compositionend', () => {
    const { editor, flush } = harness(four())
    select(editor, 'Bravo', 1)
    flush()
    compose(editor, 'compositionstart')
    expect(editor.view.composing).toBe(true)
    const state = editor.view.state
    blockActions(editor).preview(true)
    flush()
    expect(editor.view.state).toBe(state)
    expect(targeted(editor)).toEqual([])
    compose(editor, 'compositionend')
    flush()
    expect(targeted(editor)).toEqual([1])
  })
})
