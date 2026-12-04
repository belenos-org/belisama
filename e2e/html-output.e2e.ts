// SPDX-License-Identifier: CECILL-C
// `./html` output shown read-only by a host (M6-T29, after the lot 3 judge; ADR 0010, sections 4,
// 6 and 8): what Chromium's accessibility tree gives of a task list and of a table, and a table
// wider than a 320 CSS pixel phone in the region markup the core README documents, which a
// keyboard scrolls while the page does not scroll sideways (WCAG 1.4.10, 2.1.1).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AXNode, newPage, type Page } from '../scripts/lib/page.ts'
import { doc, type Json, li, p, ul } from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('html-output.html')
})

afterAll(async () => {
  await page?.close()
})

const role = (node: AXNode) => String(node.role?.value ?? '')
const name = (node: AXNode) => String(node.name?.value ?? '')
const property = (node: AXNode, key: string) =>
  node.properties?.find((candidate) => candidate.name === key)?.value.value
const live = async (wanted: string) =>
  (await page.axTree()).filter((node) => !node.ignored && role(node) === wanted)
const show = async (document: Json) =>
  expect(await page.evaluate(`e2e.show(${JSON.stringify(document)})`)).toBe('done')

const task = (checked: boolean, ...content: Json[]): Json => ({
  type: 'list_item',
  attrs: { checked },
  content,
})
const cell = (type: string, value: string): Json => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [p(value)],
})
/** A table of texts, its first row the header row. */
const table = (...rows: string[][]): Json => ({
  type: 'table',
  content: rows.map((row, index) => ({
    type: index === 0 ? 'table_head' : 'table_row',
    content: row.map((value) => cell(index === 0 ? 'table_header' : 'table_cell', value)),
  })),
})
const COLUMNS = Array.from({ length: 8 }, (_, index) => index + 1)
/** Eight columns of long words: far wider than a phone. */
const WIDE = table(
  COLUMNS.map((column) => `Heading${column}`),
  COLUMNS.map((column) => `Measurement${column}withoutanyspace`),
)

describe('M6-T29: tasks in ./html output', () => {
  it('each task is a disabled checkbox that gives its state; a plain item has none', async () => {
    await show(doc(ul(task(false, p('Milk')), task(true, p('Eggs')), li(p('Bread')))))
    const boxes = await live('checkbox')
    expect(boxes.map((box) => [property(box, 'checked'), property(box, 'disabled')])).toEqual([
      ['false', true],
      ['true', true],
    ])
    expect((await live('listitem')).length).toBe(3)
    // Without `./tasks`, as in ./html output, the box has no accessible name (ADR 0010, section 4
    // names it in `./tasks` only): measured here so that a change is seen; reported at M6-T29 for
    // the maintainer's decision.
    expect(boxes.map(name)).toEqual(['', ''])
  })
})

describe('M6-T29: a table in ./html output, in the region markup of the core README', () => {
  it('has the roles of a table, and its wrapper is a named, focusable region', async () => {
    await show(doc(p('Intro'), table(['Name', 'Role'], ['Ada', 'Math'], ['Bob', 'Art'])))
    expect((await live('table')).length).toBe(1)
    expect((await live('row')).length).toBe(3)
    expect((await live('columnheader')).map(name)).toEqual(['Name', 'Role'])
    expect((await live('cell')).map(name)).toEqual(['Ada', 'Math', 'Bob', 'Art'])
    const regions = await live('region')
    expect(regions.map(name)).toEqual(['Table, 3 rows, 2 columns'])
    expect(property(regions[0] as AXNode, 'focusable')).toBe(true)
  })

  it('at 320 CSS pixels a wide table scrolls in its region, by keyboard, and the page does not', async () => {
    await page.viewport(320, 640, { mobile: true, touch: true })
    try {
      await show(doc(p('Intro'), WIDE, p('Outro')))
      const size = await page.evaluate<number[]>(
        '[innerWidth, document.documentElement.clientWidth, document.documentElement.scrollWidth]',
      )
      expect(size[0]).toBe(320)
      expect(size[2]).toBeLessThanOrEqual(size[1] as number)
      const region = "document.querySelector('.belisama-table')"
      expect(await page.evaluate(`${region}.scrollWidth > ${region}.clientWidth`)).toBe(true)
      const regions = await live('region')
      expect(regions.map(name)).toEqual(['Table, 2 rows, 8 columns'])
      expect(property(regions[0] as AXNode, 'focusable')).toBe(true)
      // The writer reaches it with Tab, and the arrows scroll it.
      await page.evaluate('document.activeElement?.blur()')
      await page.press('Tab')
      expect(await page.evaluate(`document.activeElement === ${region}`)).toBe(true)
      await page.press('ArrowRight')
      await page.waitFor(`${region}.scrollLeft > 0`)
      expect(await page.evaluate('document.documentElement.scrollLeft')).toBe(0)
    } finally {
      await page.viewport(1280, 800)
    }
  })
})
