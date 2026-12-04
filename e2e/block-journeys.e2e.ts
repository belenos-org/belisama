// SPDX-License-Identifier: CECILL-C
// The block journeys of M6's second lot (M6-T8): the outer acceptance check of M6-T9 to M6-T15
// (ADR 0009, section 9). Each journey is what a writer does in a host page
// (e2e/pages/blocks-journeys.ts) to act on blocks, with the keyboard alone where it can be done
// so, and with the mouse where the journey is the mouse's (a drag from the handle, a file dropped
// on the article); the host's own controls are reached by Tab. Each one counts the writer's keys
// and must stay within its budget, so that a later change that makes a journey longer fails here.
//
// A journey whose task is still in `PENDING` is an expected failure: it must fail, and for the
// one reason that core lacks the part it needs (the page's `missing()`), so that a journey cannot
// pass by accident before its task, nor fail for an unrelated reason unseen. The task that
// delivers the part removes its marker from `PENDING`; a marker left behind fails, since the
// journey then no longer fails as expected. The journeys use the names of ADR 0009, sections 1
// to 7, so that they pass unchanged once their parts exist.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AXNode, newPage, type Page, type Point } from '../scripts/lib/page.ts'
import {
  commit,
  doc,
  em,
  figure,
  h,
  type Json,
  json,
  li,
  PIXEL,
  p,
  strong,
  text,
  ul,
} from './support/editor.ts'
import { type Keys, keysOf } from './support/journeys.ts'

/** The tasks of M6's second lot whose journeys are expected to fail until they are done. */
const PENDING = new Set<string>([])

/** The reason a journey fails before its task. */
const LACKS = /^M6 lot 2: core lacks /

let page: Page
let folder: string

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'belisama-blocks-'))
  page = await newPage()
  await page.open('blocks-journeys.html')
})

type Result = {
  journey: string
  task: string
  keys: number | string
  budget: number
  status: string
}
const results: Result[] = []

afterAll(async () => {
  console.log(
    `\nBlock journeys (M6-T8): ${results.filter((result) => result.status === 'passed').length} of ${results.length} pass\n` +
      results
        .map(
          ({ journey, task, keys, budget, status }) =>
            `  ${journey.padEnd(4)} ${task.padEnd(8)} keys ${String(keys).padStart(3)} / ${String(budget).padStart(3)}  ${status}`,
        )
        .join('\n'),
  )
  rmSync(folder, { recursive: true, force: true })
  await page?.close()
})

/** Fails, naming them, when core lacks parts of M6's second lot that the journey needs. */
async function need(...parts: string[]): Promise<void> {
  const missing = await page.evaluate<string[]>('e2e.missing()')
  const absent = parts.filter((part) => missing.includes(part))
  if (absent.length > 0) throw new Error(`M6 lot 2: core lacks ${absent.join(', ')}`)
}

type Setup = {
  content?: Json
  keymap?: Record<string, unknown>
  stamp?: boolean
  blockActions?: boolean
  files?: boolean
}
/** Recreates the editor with a journey's options; the caret after `after`, or at the end. */
async function mount(setup: Setup, after?: string): Promise<void> {
  expect(await page.evaluate<string>(`e2e.mount(${JSON.stringify(setup)})`)).toBe('ok')
  const at = after === undefined ? 'e2e.end()' : `e2e.after(${JSON.stringify(after)})`
  await page.evaluate(`e2e.select(${at})`)
}

const focused = () => page.evaluate<string>('e2e.focused()')
const lastAnnounced = () => page.evaluate<string | null>('e2e.announced.at(-1) ?? null')
/** Waits until the last announcement names these numbers, in this order. */
const announces = (...numbers: number[]) =>
  page.waitFor(
    `/${numbers.map((number) => `\\b${number}\\b`).join('.*')}/.test(e2e.announced.at(-1) ?? '')`,
  )
/** The top-level blocks that carry a class: block mode's, or the drop indicator's. */
const marked = (name: string) => page.evaluate<number[]>(`e2e.blocksWith(${JSON.stringify(name)})`)
const SELECTED = 'belisama-block-selected'

type Box = { top: number; left: number; bottom: number; right: number }
const blockBox = (index: number) => page.evaluate<Box>(`e2e.blockBox(${index})`)
/** A point in the lower half of a block, where a drop goes after it. */
const lowerHalf = async (index: number): Promise<Point> => {
  const box = await blockBox(index)
  return { x: (box.left + box.right) / 2, y: box.top + (box.bottom - box.top) * 0.75 }
}

const role = (node: AXNode) => String(node.role?.value ?? '')
const name = (node: AXNode) => String(node.name?.value ?? '')
const property = (node: AXNode, key: string) =>
  node.properties?.find((candidate) => candidate.name === key)?.value?.value
const visible = async (wanted: string) =>
  (await page.axTree()).filter((node) => !node.ignored && role(node) === wanted)

const BASE64 = PIXEL.slice(PIXEL.indexOf(',') + 1)

type Journey = {
  readonly id: string
  /** The task whose part the journey needs. */
  readonly task: string
  readonly title: string
  /** The most keys the journey may take. */
  readonly budget: number
  readonly run: (keys: Keys) => Promise<void>
}

const JOURNEYS: readonly Journey[] = [
  {
    // Not folded into M6-T12's journeys: a feature of the page's own (one key that types a star)
    // checks M6-T9 alone, before block actions exist.
    id: 'B1',
    task: 'M6-T9',
    title: "a feature's key works, and the host rebinds it or frees it; a composition keeps it",
    budget: 8,
    async run(keys) {
      await need('featureKeymap')
      await mount({ stamp: true, content: doc(p('Note')) })
      await keys.press('Y', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(p('Note★')))
      await mount({ stamp: true, content: doc(p('Note')), keymap: { 'Mod-Shift-y': 'toggleEm' } })
      await keys.press('Y', ['Control', 'Shift'])
      await keys.type('x')
      expect(await json(page)).toEqual(doc(p('Note', text('x', [em]))))
      await mount({ stamp: true, content: doc(p('Note')), keymap: { 'Mod-Shift-y': false } })
      await keys.press('Y', ['Control', 'Shift'])
      await keys.type('x')
      expect(await json(page)).toEqual(doc(p('Notex')))
      await mount({ stamp: true, content: doc(p('Caf')) })
      await keys.compose(['´', { key: 'Y', keyCode: 229, modifiers: ['Control', 'Shift'] }])
      keys.count++
      await commit(page, 'é')
      expect(await json(page)).toEqual(doc(p('Café')))
    },
  },
  {
    id: 'B2',
    task: 'M6-T10',
    title: 'a selection toolbar follows a selection over two lines: its box and its marks',
    budget: 4,
    async run(keys) {
      await need('selectionInfo')
      const bolds = doc(
        p(text('Premier paragraphe en gras', [strong])),
        // A word wider than 'Premier ', so that the range never ends on a space: toggleMark leaves
        // spaces at a range's ends unmarked, and the toolbar shows marks on all the text.
        p(text('Deuxième paragraphe en gras', [strong])),
      )
      await mount({ content: bolds }, 'Premier ')
      expect(await page.evaluate('e2e.toolbar.hidden')).toBe(true)
      await keys.press('ArrowDown', ['Shift'])
      // ProseMirror reads the browser's selection on its next selectionchange event.
      await page.waitFor('!e2e.view.state.selection.empty')
      const info = await page.evaluate<{ empty: boolean; rect: Box; marks: string[] }>('e2e.info()')
      expect(info.empty).toBe(false)
      expect(info.marks).toEqual(['strong'])
      // The real box of the range, over both lines: as the browser measures the selection.
      const measured = await page.evaluate<Box>('e2e.selectionBox()')
      for (const side of ['top', 'left', 'bottom', 'right'] as const) {
        expect(Math.abs(info.rect[side] - measured[side])).toBeLessThanOrEqual(1)
      }
      expect(info.rect.top).toBeLessThan((await blockBox(0)).bottom)
      expect(info.rect.bottom).toBeGreaterThan((await blockBox(1)).top)
      expect(await page.evaluate('e2e.toolbar.hidden')).toBe(false)
      const pressed = () =>
        page.evaluate<string[]>(
          "['bold', 'italic'].map((id) => document.getElementById(id).getAttribute('aria-pressed'))",
        )
      expect(await pressed()).toEqual(['true', 'false'])
      await keys.press('b', ['Control'])
      expect(await pressed()).toEqual(['false', 'false'])
      await keys.press('i', ['Control'])
      expect(await pressed()).toEqual(['false', 'true'])
      expect((await page.evaluate<{ marks: string[] }>('e2e.info()')).marks).toEqual(['em'])
      await keys.press('Tab')
      expect(await focused()).toBe('move-up')
      expect(await page.evaluate('e2e.toolbar.hidden')).toBe(true)
    },
  },
  {
    id: 'B3',
    task: 'M6-T11',
    title: "move, duplicate and delete a block with the host's buttons: one undo step each",
    budget: 15,
    async run(keys) {
      await need('blockCommands')
      const content = doc(h(2, 'Titre'), p('Un'), p('Deux'), p('Trois'))
      await mount({ blockActions: true, content }, 'Deux')
      await keys.type('!')
      await keys.press('Tab')
      expect(await focused()).toBe('move-up')
      await keys.press(' ')
      expect(await json(page)).toEqual(doc(h(2, 'Titre'), p('Deux!'), p('Un'), p('Trois')))
      await announces(2, 4)
      await keys.press('Tab')
      await keys.press('Tab')
      expect(await focused()).toBe('duplicate')
      await keys.press(' ')
      expect(await json(page)).toEqual(
        doc(h(2, 'Titre'), p('Deux!'), p('Deux!'), p('Un'), p('Trois')),
      )
      await announces(3, 5)
      await keys.press('Tab')
      expect(await focused()).toBe('delete')
      await keys.press(' ')
      expect(await json(page)).toEqual(doc(h(2, 'Titre'), p('Deux!'), p('Un'), p('Trois')))
      await announces(4)
      expect(await page.evaluate('e2e.outcomes')).toEqual([
        'moveBlockUp:done',
        'duplicateBlock:done',
        'deleteBlock:done',
      ])
      for (let step = 0; step < 4; step++) await keys.press('Tab', ['Shift'])
      expect(await focused()).toBe('editor')
      await keys.press('z', ['Control'])
      expect(await json(page)).toEqual(
        doc(h(2, 'Titre'), p('Deux!'), p('Deux!'), p('Un'), p('Trois')),
      )
      await keys.press('z', ['Control'])
      expect(await json(page)).toEqual(doc(h(2, 'Titre'), p('Deux!'), p('Un'), p('Trois')))
      await keys.press('z', ['Control'])
      // The typing before the move is its own step, still there.
      expect(await json(page)).toEqual(doc(h(2, 'Titre'), p('Un'), p('Deux!'), p('Trois')))
    },
  },
  {
    id: 'B4',
    task: 'M6-T12',
    title: 'Escape selects the block, Mod-Shift-arrows move it, Mod-Shift-d and Delete',
    budget: 10,
    async run(keys) {
      await need('blockCommands', 'blockKeys')
      await mount({ blockActions: true, content: doc(p('Un'), p('Deux'), p('Trois')) }, 'Deux')
      await keys.press('Escape')
      expect(await marked(SELECTED)).toEqual([1])
      await announces(2, 3)
      // Block mode leaves the selection alone: the caret is still in the text.
      expect(await page.evaluate('e2e.view.state.selection.empty')).toBe(true)
      await keys.press('ArrowUp', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(p('Deux'), p('Un'), p('Trois')))
      expect(await marked(SELECTED)).toEqual([0])
      await keys.press('ArrowDown', ['Control', 'Shift'])
      await keys.press('ArrowDown', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('Deux')))
      await announces(3, 3)
      // Already the last block: refused, and nothing changes.
      await keys.press('ArrowDown', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('Deux')))
      expect(await marked(SELECTED)).toEqual([2])
      await keys.press('D', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('Deux'), p('Deux')))
      expect(await marked(SELECTED)).toEqual([3])
      await keys.press('Delete')
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('Deux')))
      expect(await marked(SELECTED)).toEqual([])
      expect(await focused()).toBe('editor')
      // After a delete at the end, the caret is at the start of the previous block.
      await keys.type('x')
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('xDeux')))
      await keys.press('z', ['Control'])
      await keys.press('z', ['Control'])
      expect(await json(page)).toEqual(doc(p('Un'), p('Trois'), p('Deux'), p('Deux')))
    },
  },
  {
    id: 'B5',
    task: 'M6-T12',
    title: 'a composition started in block mode types at the caret and replaces nothing',
    budget: 4,
    async run(keys) {
      await need('blockCommands', 'blockKeys')
      await mount({ blockActions: true, content: doc(p('Un'), p('Caf'), p('Trois')) }, 'Caf')
      await keys.press('Escape')
      expect(await marked(SELECTED)).toEqual([1])
      // A block key pressed during the composition is the input method's.
      await keys.compose(['´', { key: 'ArrowUp', keyCode: 229, modifiers: ['Control', 'Shift'] }])
      keys.count++
      await commit(page, 'é')
      expect(await json(page)).toEqual(doc(p('Un'), p('Café'), p('Trois')))
      expect(await marked(SELECTED)).toEqual([])
      expect(
        await page.evaluate(
          "e2e.view.state.selection.empty && e2e.view.state.selection.from === e2e.after('Café')",
        ),
      ).toBe(true)
    },
  },
  {
    id: 'B6',
    task: 'M6-T13',
    title: 'Shift-F10 opens the actions menu: focus in it, roles and states, then back to the text',
    budget: 9,
    async run(keys) {
      await need('blockCommands', 'blockKeys', 'actionsMenu')
      await mount({ blockActions: true, content: doc(p('Un'), p('Deux'), p('Trois')) }, 'Deux')
      const inMenu = 'e2e.menu.contains(document.activeElement)'
      const activeLabel = () => page.evaluate<string>('document.activeElement.textContent')
      await keys.press('F10', ['Shift'])
      await page.waitFor(inMenu)
      expect(await page.evaluate('document.activeElement.getAttribute("role")')).toBe('menuitem')
      const [menu, ...others] = await visible('menu')
      expect(others).toEqual([])
      expect(name(menu as AXNode)).not.toBe('')
      const items = await visible('menuitem')
      expect(items.map(name)).toEqual([
        'Move up',
        'Move down',
        'Duplicate',
        'Delete',
        'Select block',
      ])
      const duplicate = items.find((item) => name(item) === 'Duplicate') as AXNode
      expect(property(duplicate, 'keyshortcuts')).toBe('Control+Shift+D')
      expect(items.filter((item) => property(item, 'focused') === true).map(name)).toEqual([
        await activeLabel(),
      ])
      await keys.press('ArrowDown')
      await page.waitFor(`${inMenu} && document.activeElement.textContent === 'Move down'`)
      await keys.press('ArrowUp')
      await page.waitFor(`${inMenu} && document.activeElement.textContent === 'Move up'`)
      await keys.press('Enter')
      await page.waitFor("e2e.focused() === 'editor'")
      expect(await page.evaluate('e2e.menu.hidden')).toBe(true)
      expect(await json(page)).toEqual(doc(p('Deux'), p('Un'), p('Trois')))
      await announces(1, 3)
      // The first block cannot move up: the item says so, and stays focusable.
      await keys.press('F10', ['Shift'])
      await page.waitFor(inMenu)
      const moveUp = (await visible('menuitem')).find((item) => name(item) === 'Move up')
      expect(property(moveUp as AXNode, 'disabled')).toBe(true)
      await keys.press('Escape')
      await page.waitFor("e2e.focused() === 'editor'")
      expect(await json(page)).toEqual(doc(p('Deux'), p('Un'), p('Trois')))
      await keys.press('ContextMenu')
      await page.waitFor(inMenu)
      await keys.press('Tab')
      await page.waitFor("e2e.focused() === 'editor'")
      expect(await page.evaluate('e2e.menu.hidden')).toBe(true)
      await keys.type('!')
      expect(await json(page)).toEqual(doc(p('Deux!'), p('Un'), p('Trois')))
    },
  },
  {
    id: 'B7',
    task: 'M6-T14',
    title: "drag a block by the host's handle: the indicator shows the boundary, the drop moves it",
    budget: 0,
    async run() {
      await need('blockCommands', 'blockDrag')
      const content = doc(p('Un'), p('Deux'), p('Trois'), p('Quatre'))
      await mount({ blockActions: true, content })
      const first = await blockBox(0)
      await page.hover({ x: (first.left + first.right) / 2, y: (first.top + first.bottom) / 2 })
      await page.waitFor('e2e.handleState()?.index === 0 && !e2e.handle.hidden')
      const data = await page.startDrag(await page.centre('.host-handle'))
      expect(data.items.length).toBeGreaterThan(0)
      const target = await lowerHalf(2)
      await page.dragOver(target, data)
      await page.waitFor("e2e.blocksWith('belisama-drop-after').join() === '2'")
      expect(await marked('belisama-drop-before')).toEqual([])
      await page.drop(target, data)
      expect(await json(page)).toEqual(doc(p('Deux'), p('Trois'), p('Un'), p('Quatre')))
      await announces(3, 4)
      await page.waitFor(
        "e2e.blocksWith('belisama-drop-after').length + e2e.blocksWith('belisama-drop-before').length === 0",
      )
    },
  },
  {
    id: 'B8',
    task: 'M6-T15',
    title: 'a file dropped and a file pasted reach the host port and become blocks, offline',
    budget: 1,
    async run(keys) {
      await need('filesPort')
      const requests = await page.evaluate<number>('e2e.requests()')
      await mount({ blockActions: true, files: true, content: doc(p('Un'), p('Deux')) }, 'Un')
      const photo = join(folder, 'photo.png')
      writeFileSync(photo, Buffer.from(BASE64, 'base64'))
      const file = { items: [], files: [photo], dragOperationsMask: 1 }
      const target = await lowerHalf(0)
      await page.dragOver(target, file)
      await page.waitFor("e2e.blocksWith('belisama-drop-after').join() === '0'")
      await page.drop(target, file)
      await page.waitFor('e2e.portCalls.length === 1')
      expect(await page.evaluate('e2e.portCalls[0].source')).toBe('drop')
      expect(
        await page.evaluate('e2e.portCalls[0].files.map((f) => f.name + " " + f.type)'),
      ).toEqual(['photo.png image/png'])
      expect(await json(page)).toEqual(doc(p('Un'), p('Deux')))
      expect(await page.evaluate('e2e.release()')).toBe(1)
      await page.waitFor('e2e.editor.getJSON().content.length === 3')
      expect(await json(page)).toEqual(doc(p('Un'), figure('photo.png'), p('Deux')))
      await page.evaluate("e2e.select(e2e.after('Deux'))")
      await keys.paste({ png: BASE64 })
      await page.waitFor('e2e.portCalls.length === 2')
      expect(await page.evaluate('e2e.portCalls[1].source')).toBe('paste')
      expect(await page.evaluate('e2e.portCalls[1].files.map((f) => f.type)')).toEqual([
        'image/png',
      ])
      expect(await page.evaluate('e2e.release()')).toBe(1)
      await page.waitFor('e2e.editor.getJSON().content.length === 4')
      expect(await json(page)).toEqual(
        doc(p('Un'), figure('photo.png'), p('Deux'), figure('image.png')),
      )
      expect(await page.evaluate('e2e.portCalls.some((call) => call.aborted())')).toBe(false)
      expect(await lastAnnounced()).not.toBe(null)
      // Nothing was requested: no resource, and no other origin (the setup checks that too).
      expect(await page.evaluate('e2e.requests()')).toBe(requests)
      expect(page.foreign).toEqual([])
    },
  },
]

describe('M6-T8: block journeys, keyboard first', () => {
  for (const journey of JOURNEYS) {
    const pending = PENDING.has(journey.task)
    const label = `${journey.id} (${journey.task}): ${journey.title}${pending ? ' [expected to fail until its task is done]' : ''}`
    it(label, async () => {
      const keys = keysOf(page)
      const result = { journey: journey.id, task: journey.task, budget: journey.budget }
      if (pending) {
        const reason = await journey.run(keys).then(
          () => 'passed',
          (error: Error) => error.message,
        )
        results.push({ ...result, keys: '-', status: `expected failure (${reason})` })
        expect(reason).toMatch(LACKS)
        return
      }
      try {
        await journey.run(keys)
      } catch (error) {
        results.push({ ...result, keys: keys.count, status: 'FAILED' })
        throw error
      }
      const within = keys.count <= journey.budget
      results.push({ ...result, keys: keys.count, status: within ? 'passed' : 'OVER BUDGET' })
      expect(keys.count).toBeLessThanOrEqual(journey.budget)
    })
  }
})

describe('M6-T21: block mode lets Tab through (ADR 0010, section 2.5)', () => {
  it('Escape then Tab leaves the editor from a list item, where Tab sinks the item', async () => {
    const content = doc(ul(li(p('Un')), li(p('Deux'))), p('Trois'))
    await mount({ blockActions: true, content }, 'Deux')
    await page.press('Tab')
    expect(await focused()).toBe('editor')
    expect(await json(page)).toEqual(doc(ul(li(p('Un'), ul(li(p('Deux'))))), p('Trois')))
    await mount({ blockActions: true, content }, 'Deux')
    await page.press('Escape')
    expect(await marked(SELECTED)).toEqual([0])
    await page.press('Tab')
    expect(await focused()).not.toBe('editor')
    expect(await page.evaluate('e2e.view.dom.contains(document.activeElement)')).toBe(false)
    expect(await json(page)).toEqual(content)
  })
})
