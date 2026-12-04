// SPDX-License-Identifier: CECILL-C
// The journeys of M6's third lot (M6-T20): the outer acceptance check of M6-T21 to M6-T27
// (ADR 0010, section 8). Each journey is what a writer does in a host page
// (e2e/pages/lot3-journeys.ts) to make and use a code block, a task list or a table, with the
// keyboard alone where it can be done so, and with the mouse where the journey is the mouse's (a
// click on a checkbox); the host's own calls (Markdown in and out, read-only) are not keys. Each
// one counts the writer's keys and must stay within its budget, so that a later change that makes
// a journey longer fails here.
//
// A journey listed in `PENDING` is an expected failure: it must fail, and for the one reason
// that the packages lack the part it needs (the page's `missing()`), so that a journey cannot
// pass by accident before its task, nor fail for an unrelated reason unseen. The task that
// delivers the part removes its journeys from `PENDING`; an entry left behind fails, since the
// journey then no longer fails as expected. The journeys use the names of ADR 0010, sections 2 to
// 6, so that they pass unchanged once their parts exist. Keys use ProseMirror's names: `Mod` is
// Control in the end-to-end image (Linux).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AXNode, newPage, type Page, takeProblems } from '../scripts/lib/page.ts'
import { doc, type Json, json, li, p, settle, ul } from './support/editor.ts'
import { type Keys, keysOf } from './support/journeys.ts'

/** The journeys of lot 3 that are expected to fail until their task is done, with that task. */
const PENDING = new Map<string, string>([])

/** The reason a journey fails before its task. */
const LACKS = /^M6 lot 3 lacks /

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('lot3-journeys.html')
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
    `\nLot 3 journeys (M6-T20): ${results.filter((result) => result.status === 'passed').length} of ${results.length} pass\n` +
      results
        .map(
          ({ journey, task, keys, budget, status }) =>
            `  ${journey.padEnd(4)} ${task.padEnd(8)} keys ${String(keys).padStart(3)} / ${String(budget).padStart(3)}  ${status}`,
        )
        .join('\n'),
  )
  await page?.close()
})

/** Fails, naming them, when the packages lack parts of lot 3 that the journey needs. */
async function need(...parts: string[]): Promise<void> {
  const missing = await page.evaluate<string[]>('e2e.missing()')
  const absent = parts.filter((part) => missing.includes(part))
  if (absent.length > 0) throw new Error(`M6 lot 3 lacks ${absent.join(', ')}`)
}

type Setup = { content?: Json; markdown?: string; readOnlyHook?: boolean }
/** Recreates the editor with a journey's document; the caret after `after`, or at the end. */
async function mount(setup: Setup, after?: string): Promise<void> {
  expect(await page.evaluate<string>(`e2e.mount(${JSON.stringify(setup)})`)).toBe('ok')
  await caret(after)
}
/** Puts the caret after `after`, or at the end of the text, as the host would (not a key). */
const caret = (after?: string) =>
  page.evaluate(
    `e2e.select(${after === undefined ? 'e2e.end()' : `e2e.after(${JSON.stringify(after)})`})`,
  )

const codeBlock = (language: string, value = ''): Json => ({
  type: 'code_block',
  attrs: { language },
  ...(value !== '' && { content: [{ type: 'text', text: value }] }),
})
/** A task item: core's JSON writer writes `checked` only when it is a boolean (ADR 0010, 2.6). */
const task = (checked: boolean, ...content: Json[]): Json => ({
  type: 'list_item',
  attrs: { checked },
  content,
})

const focused = () => page.evaluate<string>('e2e.focused()')
const announcements = () => page.evaluate<number>('e2e.announced.length')
/** Waits until the live region has received a non-empty text since `count` announcements. */
const announcedSince = (count: number) =>
  page.waitFor(`e2e.announced.slice(${count}).some((text) => text.trim() !== '')`)
type Checkbox = { checked: boolean; disabled: boolean; tabIndex: number; label: string | null }
const checkboxes = () => page.evaluate<Checkbox[]>('e2e.checkboxes()')
const clickCheckbox = async (index: number) =>
  page.click(await page.evaluate(`e2e.checkboxPoint(${index})`))
type Cell = { type: string; text: string; align: unknown }
type Table = { rows: string[]; cells: Cell[][] }
const table = () => page.evaluate<Table | null>('e2e.table()')
const texts = async () => (await table())?.cells.map((row) => row.map((one) => one.text))
const cell = () => page.evaluate<{ row: number; column: number } | null>('e2e.cell()')
const getMarkdown = () => page.evaluate<string>('e2e.getMarkdown()')
const setMarkdown = (markdown: string) =>
  page.evaluate<string>(`e2e.setMarkdown(${JSON.stringify(markdown)})`)

const role = (node: AXNode) => String(node.role?.value ?? '')
const name = (node: AXNode) => String(node.name?.value ?? '')
const property = (node: AXNode, key: string) =>
  node.properties?.find((candidate) => candidate.name === key)?.value.value
/** The nodes of the accessibility tree with this role, ignored ones left out. */
const withRole = async (wanted: string) =>
  (await page.axTree()).filter((node) => !node.ignored && role(node) === wanted)
/** Each checkbox of the tree as its name, its checked state and whether it is disabled. */
const axCheckboxes = async () =>
  (await withRole('checkbox')).map((box) => [
    name(box),
    property(box, 'checked'),
    property(box, 'disabled') ?? false,
  ])
/** How many nodes of the tree have each role of a table. */
const tableRoles = async () =>
  Object.fromEntries(
    await Promise.all(
      ['table', 'row', 'columnheader', 'cell'].map(
        async (wanted) => [wanted, (await withRole(wanted)).length] as const,
      ),
    ),
  )

/**
 * Chromium reports a violation of the page's Content-Security-Policy each time markup holding an
 * inline handler or style is parsed, even in an inert document where nothing runs or loads: the
 * test's own clipboard write does it, and so does ProseMirror's parse of the pasted HTML (measured
 * on 2026-12-02, e2e/paste.e2e.ts). Those reports, and only those, are expected after an HTML paste.
 */
const INERT_PARSE =
  /^Content-Security-Policy: (script-src-attr|style-src-attr|style-src-elem) refused inline$/
async function takeInertParseReports(): Promise<void> {
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))')
  await settle(page)
  expect(takeProblems().filter((problem) => !INERT_PARSE.test(problem))).toEqual([])
}

/** A table between two paragraphs, as GFM writes it (ADR 0010, section 6). */
const TABLE_MD = 'Intro\n\n| Name | Role |\n| --- | --- |\n| Ada | Math |\n\nOutro'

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
    id: 'C1',
    task: 'M6-T23',
    title: '"```js " makes a code block in js; two lines typed with Enter stay one block',
    budget: 21,
    async run(keys) {
      await need('codeBlock')
      await mount({ content: doc(p()) })
      await keys.type('```js ')
      expect(await json(page)).toEqual(doc(codeBlock('js')))
      await keys.type('let a = 1\nb = 2')
      expect(await json(page)).toEqual(doc(codeBlock('js', 'let a = 1\nb = 2')))
      // The block names its language for assistive technologies (ADR 0010, section 3).
      const groups = (await page.axTree()).filter(
        (node) => !node.ignored && role(node) === 'group' && String(node.name?.value ?? '') !== '',
      )
      expect(groups).toHaveLength(1)
    },
  },
  {
    id: 'C2',
    task: 'M6-T23',
    title: 'Mod-Enter leaves a code block into a new paragraph; so does a triple Enter at its end',
    budget: 6,
    async run(keys) {
      await need('codeBlock')
      await mount({ content: doc(codeBlock('js', 'let a = 1')) })
      await keys.press('Enter', ['Control'])
      await keys.type('x')
      expect(await json(page)).toEqual(doc(codeBlock('js', 'let a = 1'), p('x')))
      await mount({ content: doc(codeBlock('js', 'a')) })
      await keys.press('Enter')
      await keys.press('Enter')
      expect(await json(page)).toEqual(doc(codeBlock('js', 'a\n\n')))
      // The third Enter removes the two trailing newlines and leaves the block.
      await keys.press('Enter')
      await keys.type('y')
      expect(await json(page)).toEqual(doc(codeBlock('js', 'a'), p('y')))
    },
  },
  {
    id: 'C3',
    task: 'M6-T23',
    title: 'Tab in a code block is not handled (the focus moves on); Shift-Enter types a newline',
    budget: 3,
    async run(keys) {
      await need('codeBlock')
      const content = doc(p('Intro'), codeBlock('js', 'a'))
      await mount({ content })
      await keys.press('Tab')
      // WCAG 2.1.2: no keyboard trap; the next control of the page has the focus.
      expect(await page.evaluate('document.activeElement.id')).toBe('after')
      expect(await json(page)).toEqual(content)
      await caret()
      await keys.press('Enter', ['Shift'])
      await keys.type('b')
      // A newline in the code's text, not a hard break.
      expect(await json(page)).toEqual(doc(p('Intro'), codeBlock('js', 'a\nb')))
    },
  },
  {
    id: 'C4',
    task: 'M6-T23',
    title:
      'Markdown round trip of a fence: one code block in ts with the exact text, same fence out',
    budget: 0,
    async run() {
      await need('codeBlock')
      await mount({})
      const fence = '```ts\nlet a = 1\n\nb()\n```'
      expect(await setMarkdown(fence)).toBe('done')
      expect(await json(page)).toEqual(doc(codeBlock('ts', 'let a = 1\n\nb()')))
      expect((await getMarkdown()).trimEnd()).toBe(fence)
    },
  },
  {
    id: 'K1',
    task: 'M6-T25',
    title: '"[ ] " in a list item makes a task; Mod-Shift-9 makes and unmakes one on a plain item',
    budget: 10,
    async run(keys) {
      await need('tasks')
      await mount({ content: doc(ul(li(p()))) })
      await keys.type('[ ] ')
      expect(await json(page)).toEqual(doc(ul(task(false, p()))))
      await keys.type('Milk')
      expect(await json(page)).toEqual(doc(ul(task(false, p('Milk')))))
      expect(await checkboxes()).toMatchObject([{ checked: false, disabled: false }])
      // Assistive technologies get a checkbox, named by the task's text, with its state.
      expect(await axCheckboxes()).toEqual([['Done: Milk', 'false', false]])
      await mount({ content: doc(ul(li(p('Eggs')))) })
      // Ctrl+Shift+9 as a US layout reports it: the key "(" on the digit 9.
      await keys.press('(', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(ul(task(false, p('Eggs')))))
      await keys.press('(', ['Control', 'Shift'])
      expect(await json(page)).toEqual(doc(ul(li(p('Eggs')))))
      expect(await checkboxes()).toEqual([])
    },
  },
  {
    id: 'K2',
    task: 'M6-T25',
    title: 'Mod-Enter toggles a task in one undo step, announced; a click on its checkbox too',
    budget: 2,
    async run(keys) {
      await need('tasks')
      const content = doc(ul(task(false, p('Milk')), task(false, p('Eggs'))))
      await mount({ content }, 'Milk')
      const before = await announcements()
      await keys.press('Enter', ['Control'])
      expect(await json(page)).toEqual(doc(ul(task(true, p('Milk')), task(false, p('Eggs')))))
      await announcedSince(before)
      expect((await checkboxes()).map((box) => box.checked)).toEqual([true, false])
      await keys.press('z', ['Control'])
      expect(await json(page)).toEqual(content)
      // One Tab stop per editor: the checkboxes are out of the tab order while editable.
      expect((await checkboxes()).map((box) => [box.checked, box.tabIndex])).toEqual([
        [false, -1],
        [false, -1],
      ])
      expect((await checkboxes()).every((box) => (box.label ?? '') !== '')).toBe(true)
      await clickCheckbox(1)
      await page.waitFor('e2e.getJSON().content[0].content[1].attrs.checked === true')
      expect(await json(page)).toEqual(doc(ul(task(false, p('Milk')), task(true, p('Eggs')))))
      expect((await checkboxes()).map((box) => box.checked)).toEqual([false, true])
    },
  },
  {
    id: 'K3',
    task: 'M6-T25',
    title:
      "read-only: the checkbox is disabled and a click changes nothing; with the host's hook, the host is told",
    budget: 0,
    async run() {
      await need('tasks')
      const content = doc(ul(task(false, p('Milk')), task(true, p('Eggs'))))
      await mount({ content })
      expect(await page.evaluate('e2e.editor.setEditable(false)')).toBe('done')
      expect((await checkboxes()).map((box) => [box.checked, box.disabled])).toEqual([
        [false, true],
        [true, true],
      ])
      await clickCheckbox(0)
      await settle(page)
      expect(await json(page)).toEqual(content)
      expect((await checkboxes()).map((box) => box.checked)).toEqual([false, true])
      expect(await axCheckboxes()).toEqual([
        ['Done: Milk', 'false', true],
        ['Done: Eggs', 'true', true],
      ])
      // With `onReadOnlyToggle`, the checkbox is enabled and a tab stop; belisama only reports.
      await mount({ content, readOnlyHook: true })
      expect(await page.evaluate('e2e.editor.setEditable(false)')).toBe('done')
      expect((await checkboxes()).map((box) => [box.disabled, box.tabIndex])).toEqual([
        [false, 0],
        [false, 0],
      ])
      await clickCheckbox(0)
      await page.waitFor('e2e.readOnlyToggles.length === 1')
      expect(await page.evaluate('e2e.readOnlyToggles')).toEqual([[0, true]])
      expect(await json(page)).toEqual(content)
    },
  },
  {
    id: 'T1',
    task: 'M6-T27',
    title:
      'the slash entry "Table" inserts a table with a header row and a body row, caret in its first cell',
    budget: 12,
    async run(keys) {
      await need('tables', 'tableEditing')
      await mount({ content: doc(p('Intro'), p()) })
      await keys.type('/table')
      const labels = await page.evaluate<string[]>(
        'e2e.editor.menu.state().items.map((item) => item.label)',
      )
      const index = labels.indexOf('Table')
      expect(index).toBeGreaterThanOrEqual(0)
      for (let step = 0; step < index; step++) await keys.press('ArrowDown')
      await keys.press('Enter')
      expect((await page.evaluate<string[]>('e2e.blockTypes()')).slice(0, 2)).toEqual([
        'paragraph',
        'table',
      ])
      const inserted = (await table()) as Table
      expect(inserted.rows[0]).toBe('table_head')
      expect(inserted.rows.length).toBeGreaterThanOrEqual(2)
      expect(inserted.rows.slice(1).every((row) => row === 'table_row')).toBe(true)
      expect(inserted.cells[0]?.every((one) => one.type === 'table_header')).toBe(true)
      expect(inserted.cells.flat().every((one) => one.text === '')).toBe(true)
      expect(await cell()).toEqual({ row: 0, column: 0 })
      // A table for assistive technologies: rows, column headers and cells.
      const width = inserted.cells[0]?.length ?? 0
      expect(await tableRoles()).toEqual({
        table: 1,
        row: inserted.rows.length,
        columnheader: width,
        cell: width * (inserted.rows.length - 1),
      })
      await keys.type('Name')
      expect((await texts())?.[0]?.[0]).toBe('Name')
      expect(await page.evaluate('e2e.getJSON().content[0]')).toEqual(p('Intro'))
    },
  },
  {
    id: 'T2',
    task: 'M6-T27',
    title:
      'Tab moves cell by cell, adds a row from the last cell (announced); Shift-Tab moves back',
    budget: 8,
    async run(keys) {
      await need('tables', 'tableEditing')
      await mount({ markdown: TABLE_MD }, 'Name')
      await keys.press('Tab')
      expect(await cell()).toEqual({ row: 0, column: 1 })
      await keys.press('Tab')
      expect(await cell()).toEqual({ row: 1, column: 0 })
      await keys.press('Tab')
      expect(await cell()).toEqual({ row: 1, column: 1 })
      const before = await announcements()
      await keys.press('Tab')
      expect(await cell()).toEqual({ row: 2, column: 0 })
      await announcedSince(before)
      await keys.type('Bob')
      expect(await texts()).toEqual([
        ['Name', 'Role'],
        ['Ada', 'Math'],
        ['Bob', ''],
      ])
      await keys.press('Tab', ['Shift'])
      expect(await cell()).toEqual({ row: 1, column: 1 })
      expect(await focused()).toBe('editor')
    },
  },
  {
    id: 'T3',
    task: 'M6-T27',
    title: 'ArrowDown from the last row leaves the table; Escape then Tab moves the focus out',
    budget: 3,
    async run(keys) {
      await need('tables', 'tableEditing', 'blockModeTab')
      await mount({ markdown: TABLE_MD }, 'Ada')
      await keys.press('ArrowDown')
      // ProseMirror reads the browser's selection on its next selectionchange event.
      await page.waitFor("e2e.cell() === null && e2e.caretBlock() === 'Outro'")
      await caret('Ada')
      await keys.press('Escape')
      expect(await page.evaluate('e2e.blockMode()')).toBe(true)
      // Block mode lets Tab through (ADR 0010, section 2.5): no keyboard trap in a table.
      await keys.press('Tab')
      expect(await focused()).toBe('after')
      expect(await texts()).toEqual([
        ['Name', 'Role'],
        ['Ada', 'Math'],
      ])
    },
  },
  {
    id: 'T4',
    task: 'M6-T26',
    title:
      'a pasted HTML table becomes a valid table: header from its first row, a span split into cells',
    budget: 1,
    async run(keys) {
      await need('tables')
      await mount({ content: doc(p('Intro'), p()) })
      const html =
        '<table><tbody><tr><td>Name</td><td>Role</td><td>Team</td></tr>' +
        '<tr><td colspan="2"><p>Ada</p></td><td><p>Math</p></td></tr></tbody></table>'
      await keys.paste({ html, text: 'Name\tRole\tTeam\nAda\t\tMath' })
      await takeInertParseReports()
      const pasted = (await table()) as Table
      expect(pasted).not.toBe(null)
      expect(pasted.rows).toEqual(['table_head', 'table_row'])
      expect(pasted.cells.map((row) => row.map((one) => one.type))).toEqual([
        ['table_header', 'table_header', 'table_header'],
        ['table_cell', 'table_cell', 'table_cell'],
      ])
      expect(await texts()).toEqual([
        ['Name', 'Role', 'Team'],
        ['Ada', '', 'Math'],
      ])
      // The document passes every check of a load (ADR 0010, section 2.4).
      expect(await page.evaluate('e2e.valid()')).toBe('done')
    },
  },
  {
    id: 'T5',
    task: 'M6-T26',
    title: 'Markdown round trip of a table keeps its alignment and its content',
    budget: 0,
    async run() {
      await need('tables')
      await mount({})
      expect(await setMarkdown('| a | b |\n|:--|--:|\n| 1 | 2 |')).toBe('done')
      const loaded = (await table()) as Table
      expect(loaded.rows).toEqual(['table_head', 'table_row'])
      expect(loaded.cells).toEqual([
        [
          { type: 'table_header', text: 'a', align: 'left' },
          { type: 'table_header', text: 'b', align: 'right' },
        ],
        [
          { type: 'table_cell', text: '1', align: 'left' },
          { type: 'table_cell', text: '2', align: 'right' },
        ],
      ])
      const first = await json(page)
      const written = await getMarkdown()
      expect(written).toMatch(/\|\s*:-+\s*\|\s*-+:\s*\|/)
      expect(await setMarkdown(written)).toBe('done')
      expect(await json(page)).toEqual(first)
      expect(await getMarkdown()).toBe(written)
    },
  },
]

describe('M6-T20: lot 3 journeys, keyboard first', () => {
  it('lists each pending journey under its own task', () => {
    const tasks = new Map(JOURNEYS.map((journey) => [journey.id, journey.task]))
    for (const [id, task] of PENDING) expect(tasks.get(id), id).toBe(task)
  })
  // A control, so that a pending journey cannot fail later because of the page itself: its
  // helpers work on the parts that exist today.
  it("the host page's helpers work on what exists: Markdown in and out, the caret, a click", async () => {
    await mount({ markdown: 'Intro\n\n* Milk' })
    expect(await json(page)).toEqual(doc(p('Intro'), ul(li(p('Milk')))))
    expect((await getMarkdown()).trimEnd()).toBe('Intro\n\n* Milk')
    expect(await page.evaluate('e2e.blockTypes()')).toEqual(['paragraph', 'bullet_list'])
    expect(await page.evaluate('e2e.caretBlock()')).toBe('Milk')
    expect([await table(), await cell(), await checkboxes()]).toEqual([null, null, []])
    expect(await page.evaluate("e2e.run('toggleStrong')")).toBe('done')
    expect(await page.evaluate('e2e.valid()')).toBe('done')
    await page.click(await page.centre('#after'))
    expect(await focused()).toBe('after')
  })
  for (const journey of JOURNEYS) {
    const pending = PENDING.has(journey.id)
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

describe('M6-T29: after the lot 3 judge', () => {
  it('Backspace inside a code block deletes one character; the block stays', async () => {
    await mount({ content: doc(p('Intro'), codeBlock('js', 'let a\nb')) }, 'let')
    await page.press('Backspace')
    expect(await json(page)).toEqual(doc(p('Intro'), codeBlock('js', 'le a\nb')))
    await caret()
    await page.press('Backspace')
    expect(await json(page)).toEqual(doc(p('Intro'), codeBlock('js', 'le a\n')))
  })

  it('read-only, a table is a named, focusable region holding the roles of a table', async () => {
    await mount({ markdown: TABLE_MD })
    expect(await withRole('region')).toEqual([])
    expect(await page.evaluate('e2e.editor.setEditable(false)')).toBe('done')
    const regions = await withRole('region')
    expect(regions.map(name)).toEqual(['Table, 2 rows, 2 columns'])
    expect(property(regions[0] as AXNode, 'focusable')).toBe(true)
    expect(await tableRoles()).toEqual({ table: 1, row: 2, columnheader: 2, cell: 2 })
    expect((await withRole('columnheader')).map(name)).toEqual(['Name', 'Role'])
    // The keyboard reaches it: from the button before the editor, Tab stops on the read-only
    // editor, then on the region.
    await page.evaluate("document.getElementById('before').focus()")
    await page.press('Tab')
    expect(await focused()).toBe('editor')
    await page.press('Tab')
    expect(await page.evaluate("document.activeElement.matches('.belisama-table')")).toBe(true)
    expect(await page.evaluate('e2e.editor.setEditable(true)')).toBe('done')
    expect(await withRole('region')).toEqual([])
  })
})

describe('M6-T27: a composition started over a cell selection (ADR 0010, sections 6 and 8)', () => {
  it('a dead-key composition types in the anchor cell, and no selected cell is cleared', async () => {
    await mount({ markdown: TABLE_MD }, 'Ada')
    // Shift and the arrows select cells from the end of a cell: here both columns of both rows,
    // from the body row up to the header row.
    await page.press('ArrowRight', ['Shift'])
    await page.press('ArrowUp', ['Shift'])
    expect(await page.evaluate<number>('e2e.view.state.selection.ranges.length')).toBe(4)
    // What the editor holds when the input method starts, before ProseMirror reads the DOM.
    await page.evaluate(`document.addEventListener('compositionstart', () => {
      e2e.cellsAtStart = '$anchorCell' in e2e.view.state.selection
    }, { capture: true, once: true })`)
    await page.compose(['´', 'é'], 'é')
    expect(await page.evaluate('e2e.cellsAtStart')).toBe(false)
    await page.waitFor('!e2e.view.composing')
    expect(await texts()).toEqual([
      ['Name', 'Role'],
      ['Adaé', 'Math'],
    ])
    expect(await cell()).toEqual({ row: 1, column: 0 })
    expect(await page.evaluate('e2e.valid()')).toBe('done')
  })
})
