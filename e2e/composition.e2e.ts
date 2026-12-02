// SPDX-License-Identifier: CECILL-C
// Compositions through Chromium's input-method path (ADR 0007, section 5; the M4 criteria E2E-C1
// to E2E-C4). Keys pressed during a composition reach the page as an input method delivers them,
// as key downs 229 "Process" (page.compose). ProseMirror stops every key down while it composes,
// and nothing binds "Process", so those never reach belisama's own guards; the steps in Safari's
// form (the key's own name with key code 229, `safari`) do, when Safari sends them just after
// `compositionend`, and each would fail without its guard (checked by removing each guard once).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Modifier, newPage, type Page } from '../scripts/lib/page.ts'
import {
  commit,
  doc,
  embed,
  figure,
  h,
  json,
  li,
  link,
  load,
  p,
  posAfter,
  quote,
  settle,
  strong,
  text,
  ul,
} from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('editor.html')
})

afterAll(async () => {
  await page?.close()
})

const content = () => page.evaluate<string>('e2e.view.dom.textContent')
const canUndo = () => page.evaluate<boolean>("e2e.editor.can('undo')")
const menuOpen = () => page.evaluate<boolean>('e2e.editor.menu.state().open')
const run = (call: string) => page.evaluate<string>(`e2e.editor.run(${call})`)
/** A key in Safari's form during or just after a composition: its own name, key code 229. */
const safari = (key: string, modifiers?: Modifier[]) => ({
  key,
  keyCode: 229 as const,
  ...(modifiers && { modifiers }),
})

describe('E2E-C1: compositions give the committed text once, as one undo step', () => {
  it('E2E-C1: a dead-key composition gives one é, and one undo step removes it', async () => {
    await page.open('editor.html') // freshly loaded: the history is empty
    expect(await canUndo()).toBe(false)
    await page.evaluate('e2e.editor.view.focus()')
    await page.press('End')
    await page.compose(['´', 'é'], 'é')
    await page.waitFor('!e2e.editor.view.composing')
    expect(await json(page)).toEqual(doc(p('Café')))
    expect(await content()).toBe('Café')
    await page.press('z', ['Control'])
    await page.waitFor("e2e.editor.view.dom.textContent === 'Caf'")
    expect(await json(page)).toEqual(doc(p('Caf')))
    expect(await canUndo()).toBe(false)
  })

  it('E2E-C1: ^ then ê gives one ê, and one undo step removes it', async () => {
    await load(page, doc(p('for')))
    expect(await canUndo()).toBe(false)
    await page.compose(['^', 'ê'], 'ê')
    await page.waitFor('!e2e.view.composing')
    expect(await json(page)).toEqual(doc(p('forê')))
    await page.press('z', ['Control'])
    await page.waitFor("e2e.view.dom.textContent === 'for'")
    expect(await json(page)).toEqual(doc(p('for')))
    expect(await canUndo()).toBe(false)
  })

  it('E2E-C1: three updates then a commit give the committed text once, removed by one undo', async () => {
    await load(page, doc(p('Un ')))
    expect(await canUndo()).toBe(false)
    await page.compose(['k', 'ka', 'kan'], '漢')
    await page.waitFor('!e2e.view.composing')
    expect(await json(page)).toEqual(doc(p('Un 漢')))
    expect(await content()).toBe('Un 漢')
    await page.press('z', ['Control'])
    await page.waitFor("e2e.view.dom.textContent === 'Un '")
    expect(await json(page)).toEqual(doc(p('Un ')))
    expect(await canUndo()).toBe(false)
  })
})

describe('E2E-C2: keys and text during a composition run nothing before compositionend', () => {
  const cases: {
    name: string
    start: ReturnType<typeof doc>
    at: (page: Page) => Promise<number>
    steps: (string | { key: string })[]
    committed: string
    during: ReturnType<typeof doc>
    end: ReturnType<typeof doc>
  }[] = [
    {
      name: 'a paragraph: `/` and Enter',
      start: doc(p('One'), p()),
      at: async () => 6,
      steps: ['/', { key: 'Enter' }, '/h'],
      committed: '/h',
      during: doc(p('One'), p('/h')),
      end: doc(p('One'), p('/h')),
    },
    {
      name: 'a list item: `**x**` and Tab',
      start: doc(ul(li(p('a')), li(p('b ')))),
      at: (page) => posAfter(page, 'b '),
      steps: ['*', '**', { key: 'Tab' }, '**x', '**x*', '**x**'],
      committed: '**x**',
      during: doc(ul(li(p('a')), li(p('b **x**')))),
      // prosemirror-inputrules looks at the text once more after compositionend, as if typed.
      end: doc(ul(li(p('a')), li(p('b ', text('x', [strong]))))),
    },
    {
      name: 'a heading: `# ` and Backspace',
      start: doc(h(2, 'Title'), p('next')),
      at: async () => 1,
      steps: ['#', { key: 'Backspace' }, '# '],
      committed: '# ',
      during: doc(h(2, '# Title'), p('next')),
      end: doc(h(1, 'Title'), p('next')), // the rule runs after compositionend, as if typed
    },
    {
      name: "a figure's caption: `/` and Enter",
      start: doc(figure('A cat', ['Tom'])),
      at: (page) => posAfter(page, 'Tom'),
      steps: ['/', { key: 'Enter' }, '/c'],
      committed: '/c',
      during: doc(figure('A cat', ['Tom/c'])),
      end: doc(figure('A cat', ['Tom/c'])),
    },
    {
      name: "the quote's attribution: `- ` and Enter",
      start: doc(quote([p('Words')], ['Ann'])),
      at: (page) => posAfter(page, 'Ann'),
      steps: ['-', { key: 'Enter' }, '- '],
      committed: '- ',
      during: doc(quote([p('Words')], ['Ann- '])),
      end: doc(quote([p('Words')], ['Ann- '])),
    },
  ]

  for (const { name, start, at, steps, committed, during, end } of cases) {
    it(`E2E-C2: ${name}`, async () => {
      await load(page, start)
      await page.evaluate(`e2e.select(${await at(page)})`)
      const menus = await page.evaluate<number>('e2e.menus.length')
      await page.compose(steps)
      expect(await page.evaluate('e2e.view.composing')).toBe(true)
      expect(await json(page)).toEqual(during)
      expect(await menuOpen()).toBe(false)
      expect(await page.evaluate('e2e.menus.length')).toBe(menus)
      await commit(page, committed)
      expect(await json(page)).toEqual(end)
      expect(await menuOpen()).toBe(false)
      expect(await page.evaluate('e2e.menus.length')).toBe(menus)
    })
  }
})

describe("E2E-C2: keys in Safari's form, during and just after a composition, run nothing", () => {
  it("E2E-C2: Enter and `/` in Safari's form neither split the paragraph nor open the menu", async () => {
    await load(page, doc(p('One'), p()))
    await page.evaluate('e2e.select(6)')
    await page.compose([safari('/'), 'k', safari('Enter'), safari('/'), 'ka'], 'か')
    await page.waitFor('!e2e.view.composing')
    await page.compose([safari('Enter'), safari('/')]) // as Safari sends them after the commit
    await settle(page)
    expect(await json(page)).toEqual(doc(p('One'), p('か')))
    expect(await menuOpen()).toBe(false)
    await page.press('Enter') // the same key in its usual form splits it
    expect(await json(page)).toEqual(doc(p('One'), p('か'), p()))
  })

  it("E2E-C2: Backspace in Safari's form does not undo the input rule that ran after the commit", async () => {
    await load(page, doc(h(2, 'Title'), p('next')))
    await page.evaluate('e2e.select(1)')
    await page.compose(['#', safari('Backspace'), '# '])
    await commit(page, '# ')
    expect(await json(page)).toEqual(doc(h(1, 'Title'), p('next')))
    await page.compose([safari('Backspace')])
    await settle(page)
    expect(await json(page)).toEqual(doc(h(1, 'Title'), p('next')))
    await page.press('Backspace') // the usual Backspace undoes the rule, as the README says
    expect(await json(page)).toEqual(doc(h(2, '# Title'), p('next')))
  })

  it("E2E-C2: a mark shortcut in Safari's form toggles no mark", async () => {
    await load(page, doc(p('One ')))
    await page.evaluate(`e2e.select(${await posAfter(page, 'One ')})`)
    await page.compose(['k', safari('b', ['Control']), 'ka'], 'か')
    await page.waitFor('!e2e.view.composing')
    await page.compose([safari('b', ['Control'])])
    await settle(page)
    expect(await page.evaluate('e2e.view.state.storedMarks')).toBe(null)
    await page.type('x')
    expect(await json(page)).toEqual(doc(p('One かx')))
    await page.press('b', ['Control']) // the usual shortcut does toggle it
    await page.type('y')
    expect(await json(page)).toEqual(doc(p('One かx', text('y', [strong]))))
  })

  it("E2E-C2: the open slash menu ignores the arrows, Enter and Escape in Safari's form", async () => {
    await load(page, doc(p()))
    await page.type('/')
    await page.compose(['a', safari('Enter'), 'at'], 'attrib')
    await page.waitFor('!e2e.view.composing')
    await settle(page)
    const ids = 'e2e.editor.menu.state().items.map((item) => [item.id, item.active])'
    expect(await page.evaluate(ids)).toEqual([['quote', true]])
    await page.compose([safari('ArrowDown'), safari('Enter'), safari('Escape')])
    await settle(page)
    expect(await menuOpen()).toBe(true)
    expect(await json(page)).toEqual(doc(p('/attrib')))
    await page.press('Enter') // the usual Enter runs the active entry
    expect(await json(page)).toEqual(doc(quote([p()])))
  })
})

describe('E2E-C3: programmatic changes wait for compositionend', () => {
  it('E2E-C3: a command, setLink and two picker answers are queued, then applied in order', async () => {
    await load(page, doc(p('Caf'), p()))
    await page.evaluate('e2e.pickers.defer = true')
    try {
      // Both pickers are asked before the composition; their answers come during it.
      await page.type('/image\n')
      await page.type('/embed\n')
      await page.waitFor('e2e.pickers.waiting.length === 2')
      expect(await json(page)).toEqual(doc(p('Caf'), p()))
      const settled = await page.evaluate<number>('e2e.settled.length')
      await page.evaluate('e2e.select(4)')
      // The input method selects the clause it converts, so that setLink has a range to check.
      await page.compose([{ text: 'ka', selection: [0, 2] }])
      expect(await page.evaluate('[e2e.view.composing, e2e.view.state.selection.empty]')).toEqual([
        true,
        false,
      ])
      const during = doc(p('Cafka'), p())
      expect(await json(page)).toEqual(during)
      expect(await run("'setHeading', 2")).toBe('queued')
      expect(await run("'selectText', 1, 4")).toBe('queued')
      expect(await run("'setLink', 'https://example.org/cafe'")).toBe('queued')
      expect(await run("'selectText', 5")).toBe('queued')
      expect(await page.evaluate('e2e.answer()')).toBe(true)
      expect(await page.evaluate('e2e.answer()')).toBe(true)
      expect(await page.evaluate('e2e.view.composing')).toBe(true)
      expect(await json(page)).toEqual(during)
      expect(await page.evaluate('e2e.settled.length')).toBe(settled)
      await commit(page, 'か')
      expect(await page.evaluate(`e2e.settled.slice(${settled})`)).toEqual([
        { name: 'setHeading', outcome: 'done' },
        { name: 'selectText', outcome: 'done' },
        { name: 'setLink', outcome: 'done' },
        { name: 'selectText', outcome: 'done' },
        { name: 'insertFigure', outcome: 'done' },
        { name: 'insertEmbed', outcome: 'done' },
      ])
      expect(await json(page)).toEqual(
        doc(
          h(2, text('Caf', [link('https://example.org/cafe')]), 'か'),
          figure('Picture One', ['One']),
          // The figure went after the heading, and the embed replaced the empty paragraph
          // that held the caret then, as typing would.
          embed('https://example.org/videos/1', 'A talk'),
        ),
      )
      expect(await content()).not.toContain('ka')
    } finally {
      await page.evaluate('e2e.pickers.defer = false')
    }
  })

  it('E2E-C3: a setJSON during a composition is queued and replaces the document after it', async () => {
    await load(page, doc(p('Caf')))
    const settled = await page.evaluate<number>('e2e.settled.length')
    await page.compose(['´'])
    const replacement = doc(p('Replaced'))
    expect(await page.evaluate(`e2e.editor.setJSON(${JSON.stringify(replacement)})`)).toBe('queued')
    await page.compose(['é'])
    expect(await page.evaluate('e2e.view.composing')).toBe(true)
    expect(await json(page)).toEqual(doc(p('Café')))
    await commit(page, 'é')
    expect(await page.evaluate(`e2e.settled.slice(${settled})`)).toEqual([
      { name: 'setJSON', outcome: 'done' },
    ])
    expect(await json(page)).toEqual(replacement)
    expect(await content()).toBe('Replaced')
  })
})

describe("E2E-C4: compositions in the figure's fields", () => {
  const field = (name: string) => `.belisama-figure-${name}-field`
  const value = (name: string) =>
    page.evaluate<string>(`document.querySelector('${field(name)}').value`)
  const changes = () => page.evaluate<number>('e2e.changes.count')

  it('E2E-C4: the alternative text and the credit change once, after the composition and the field commit', async () => {
    await load(page, doc(figure('A cat', ['Tom'])))
    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await page.press('Tab') // from the caption to the alternative-text field
    await page.waitFor(`document.activeElement.matches('${field('alt')}')`)
    await page.press('End')
    const before = await changes()

    await page.compose([' ', ' ´', { key: 'Enter' }, safari('Enter'), safari('Escape'), ' é'])
    expect(await json(page)).toEqual(doc(figure('A cat', ['Tom'])))
    await page.compose([], ' é')
    await page.waitFor(`document.querySelector('${field('alt')}').value === 'A cat é'`)
    // Safari sends the Enter that ends a composition just after it, with key code 229.
    await page.compose([safari('Enter'), safari('Escape')])
    await settle(page)
    expect(await changes()).toBe(before)
    expect(await page.evaluate(`document.activeElement.matches('${field('alt')}')`)).toBe(true)
    expect(await json(page)).toEqual(doc(figure('A cat', ['Tom'])))
    await page.press('Enter') // the field commits on Enter
    await page.waitFor("e2e.editor.getJSON().content[0].attrs.alt === 'A cat é'")
    expect(await changes()).toBe(before + 1)
    expect(await json(page)).toEqual(doc(figure('A cat é', ['Tom'])))

    await page.press('Tab') // to the credit field
    await page.waitFor(`document.activeElement.matches('${field('credit')}')`)
    await page.compose(['ゆ', safari('Enter'), 'ゆき'], '雪')
    await page.compose([safari('Enter')])
    await settle(page)
    expect(await value('credit')).toBe('雪')
    expect(await changes()).toBe(before + 1)
    await page.press('Tab') // leaving the field fires change, which commits it
    await page.waitFor("e2e.editor.getJSON().content[0].attrs.credit === '雪'")
    expect(await changes()).toBe(before + 2)
    expect(await json(page)).toEqual(doc(figure('A cat é', ['Tom'], { credit: '雪' })))

    // Each commit is one undo step.
    expect(await run("'undo'")).toBe('done')
    expect(await json(page)).toEqual(doc(figure('A cat é', ['Tom'])))
    expect(await run("'undo'")).toBe('done')
    expect(await json(page)).toEqual(doc(figure('A cat', ['Tom'])))
    expect(await page.evaluate("e2e.editor.can('undo')")).toBe(false)
    await settle(page)
  })
})
