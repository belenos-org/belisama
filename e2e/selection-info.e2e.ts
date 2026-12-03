// SPDX-License-Identifier: CECILL-C
// The selection-toolbar state in Chromium (M6-T10, ADR 0009 section 6): `selectionInfo`'s
// rectangle is the real box of the selected text, over several lines too, which happy-dom, laying
// nothing out, cannot show.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'
import { doc, type Json, load, p, posAfter } from './support/editor.ts'

type Rect = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}
type Info = { empty: boolean; from: number; to: number; rect: Rect | null; marks: string[] }

const hr: Json = { type: 'horizontal_rule' }
let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('selection.html')
})

afterAll(async () => {
  await page?.close()
})

const info = () => page.evaluate<Info>('e2e.info()')
const LONG = 'The first words of a paragraph long enough to wrap over several lines in the column'

describe('M6-T10: selectionInfo in Chromium', () => {
  it('M6-T10-3: a multi-line range gives the bounding box of its DOM Range', async () => {
    await load(page, doc(p(LONG)))
    const from = (await posAfter(page, 'The ')) - 4
    const to = await posAfter(page, 'in the column')
    await page.evaluate(`e2e.select(${from}, ${to})`)
    const [start, end] = await Promise.all([
      page.evaluate<Rect>(`e2e.view.coordsAtPos(${from}, 1)`),
      page.evaluate<Rect>(`e2e.view.coordsAtPos(${to}, -1)`),
    ])
    const { empty, rect } = await info()
    expect(empty).toBe(false)
    if (rect === null) throw new Error('no rectangle for a range')
    // Several lines: the box goes from the first line's top to the last line's bottom.
    expect(end.top).toBeGreaterThan(start.bottom)
    expect(rect.top).toBeCloseTo(start.top, 0)
    expect(rect.bottom).toBeCloseTo(end.bottom, 0)
    expect(rect.height).toBeGreaterThan(2 * (start.bottom - start.top))
    expect(rect.right - rect.left).toBeCloseTo(rect.width, 5)
    // The same box as the browser's own selection, which ProseMirror drew from the state.
    const drawn = await page.evaluate<Rect>('e2e.domSelectionRect().toJSON()')
    expect(rect).toEqual({
      left: drawn.left,
      top: drawn.top,
      right: drawn.right,
      bottom: drawn.bottom,
      width: drawn.width,
      height: drawn.height,
    })
  })

  it('M6-T10-4: a node selection gives the rectangle of the node’s element', async () => {
    await load(page, doc(p('before'), hr, p('after')))
    const at = (await posAfter(page, 'before')) + 1
    await page.evaluate(`e2e.selectNode(${at})`)
    const { rect, marks } = await info()
    const element = await page.evaluate<Rect>(
      `e2e.view.nodeDOM(${at}).getBoundingClientRect().toJSON()`,
    )
    expect(marks).toEqual([])
    expect(rect?.width).toBeGreaterThan(0)
    expect(rect).toEqual({
      left: element.left,
      top: element.top,
      right: element.right,
      bottom: element.bottom,
      width: element.width,
      height: element.height,
    })
  })

  it('M6-T10-1: a caret gives no rectangle', async () => {
    await load(page, doc(p('caret')))
    expect(await info()).toMatchObject({ empty: true, rect: null, marks: [] })
  })
})
