// SPDX-License-Identifier: CECILL-C
// The keyboard path through every feature, with real key events (ADR 0007, section 5; the M4
// criterion E2E-K1): every key documented by core's and blocks' READMEs, the slash menu and the
// figure's fields. `Mod` is Control here (Linux). After each step, the focus is inside the page:
// never lost, and Tab or Shift-Tab always leaves a field.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { type Modifier, newPage, type Page } from '../scripts/lib/page.ts'
import {
  blockquote,
  code,
  doc,
  em,
  embed,
  figure,
  gallery,
  h,
  type Json,
  json,
  li,
  load,
  p,
  posAfter,
  quote,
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

const focused = () => page.evaluate<string>('e2e.focused()')

afterEach(async () => {
  expect(await focused()).not.toBe('body')
})

const ol = (...items: Json[]): Json => ({
  type: 'ordered_list',
  attrs: { order: 1 },
  content: items,
})
const br: Json = { type: 'hard_break' }

/** Presses a key, then checks the document and that the focus is still in the page. */
async function step(key: string, modifiers: Modifier[], expected: Json): Promise<void> {
  await page.press(key, modifiers)
  expect(await json(page)).toEqual(expected)
  expect(await focused()).not.toBe('body')
}

const ALT_FIELD = '.belisama-figure-alt-field'
const CREDIT_FIELD = '.belisama-figure-credit-field'
const focusIs = (selector: string) =>
  page.waitFor(`document.activeElement?.matches(${JSON.stringify(selector)})`)
const caretIn = () => page.evaluate<string>('e2e.view.state.selection.$from.parent.type.name')

describe("E2E-K1: core's keymap", () => {
  it('E2E-K1: Mod-b, Mod-i and Mod-e toggle strong, emphasis and code on the selection', async () => {
    await load(page, doc(p('one two')))
    for (const _ of 'two') await page.press('ArrowLeft', ['Shift'])
    for (const [key, mark] of [
      ['b', strong],
      ['i', em],
      ['e', code],
    ] as const) {
      await step(key, ['Control'], doc(p('one ', text('two', [mark]))))
      await step(key, ['Control'], doc(p('one two')))
    }
  })

  it('E2E-K1: Mod-Alt-1 to Mod-Alt-3 set the allowed headings, Mod-Alt-0 the paragraph', async () => {
    await load(page, doc(p('Title')))
    await step('1', ['Control', 'Alt'], doc(h(1, 'Title')))
    await step('2', ['Control', 'Alt'], doc(h(2, 'Title')))
    await step('3', ['Control', 'Alt'], doc(h(3, 'Title')))
    await step('4', ['Control', 'Alt'], doc(h(3, 'Title'))) // not an allowed level
    await step('0', ['Control', 'Alt'], doc(p('Title')))
  })

  it('E2E-K1: Mod-Shift-8, Mod-Shift-7 and Mod-Shift-b wrap in lists and quotes, and lift out', async () => {
    await load(page, doc(p('Item')))
    await step('*', ['Control', 'Shift'], doc(ul(li(p('Item')))))
    await step('&', ['Control', 'Shift'], doc(ol(li(p('Item')))))
    await step('*', ['Control', 'Shift'], doc(ul(li(p('Item')))))
    await step('*', ['Control', 'Shift'], doc(p('Item')))
    await step('B', ['Control', 'Shift'], doc(blockquote(p('Item'))))
    await step('B', ['Control', 'Shift'], doc(p('Item')))
  })

  it('E2E-K1: Shift-Enter and Mod-Enter insert a hard break', async () => {
    await load(page, doc(p('ab')), 2)
    await step('Enter', ['Shift'], doc(p('a', br, 'b')))
    await step('Enter', ['Control'], doc(p('a', br, br, 'b')))
  })

  it('E2E-K1: Enter splits a list item; Tab and Shift-Tab sink and lift it', async () => {
    await load(page, doc(ul(li(p('a')))))
    await page.press('Enter')
    await page.type('b')
    expect(await json(page)).toEqual(doc(ul(li(p('a')), li(p('b')))))
    await step('Tab', [], doc(ul(li(p('a'), ul(li(p('b')))))))
    expect(await focused()).toBe('editor')
    await step('Tab', ['Shift'], doc(ul(li(p('a')), li(p('b')))))
    expect(await focused()).toBe('editor')
  })

  it('E2E-K1: Mod-z undoes; Shift-Mod-z and Mod-y redo', async () => {
    await load(page, doc(p('a')))
    await page.type('b')
    await step('z', ['Control'], doc(p('a')))
    await step('Z', ['Control', 'Shift'], doc(p('ab')))
    await step('z', ['Control'], doc(p('a')))
    await step('y', ['Control'], doc(p('ab')))
  })

  it('E2E-K1: Backspace right after an input rule undoes it and keeps the typed text', async () => {
    await load(page, doc(p()))
    await page.type('# ')
    expect(await json(page)).toEqual(doc(h(1)))
    await step('Backspace', [], doc(p('# ')))
  })

  it('E2E-K1: Tab and Shift-Tab outside a list leave the editor, so focus is never trapped', async () => {
    await load(page, doc(p('Text')))
    await page.press('Tab')
    expect(await focused()).toBe('after')
    await page.press('Tab', ['Shift'])
    expect(await focused()).toBe('editor')
    await page.press('Tab', ['Shift'])
    expect(await focused()).toBe('before')
    expect(await json(page)).toEqual(doc(p('Text')))
  })
})

describe('E2E-K1: the slash menu', () => {
  const active = () =>
    page.evaluate<string | undefined>(
      'e2e.editor.menu.state().items.find((item) => item.active)?.id',
    )
  const ids = () => page.evaluate<string[]>('e2e.editor.menu.state().items.map((item) => item.id)')

  it('E2E-K1: the arrows move the active entry and stop at the ends; Escape closes and keeps the text', async () => {
    await load(page, doc(p()))
    await page.type('/')
    const entries = await ids()
    expect(entries.length).toBeGreaterThan(2)
    expect(await active()).toBe(entries[0])
    await page.press('ArrowUp')
    expect(await active()).toBe(entries[0])
    await page.press('ArrowDown')
    await page.press('ArrowDown')
    expect(await active()).toBe(entries[2])
    await page.press('ArrowUp')
    expect(await active()).toBe(entries[1])
    for (const _ of entries) await page.press('ArrowDown')
    expect(await active()).toBe(entries.at(-1))
    await page.press('Escape')
    expect(await page.evaluate('e2e.editor.menu.state().open')).toBe(false)
    expect(await json(page)).toEqual(doc(p('/')))
    expect(await focused()).toBe('editor')
  })

  it('E2E-K1: Enter runs the active entry; with no result, Enter goes to the document', async () => {
    await load(page, doc(p()))
    await page.type('/attrib')
    expect(await ids()).toEqual(['quote'])
    await page.press('Enter')
    expect(await json(page)).toEqual(doc(quote([p()]))) // it replaced the empty paragraph
    expect(await page.evaluate('e2e.view.state.selection.$from.node(-1).type.name')).toBe(
      'quote_body',
    )
    await page.press('z', ['Control']) // one undo brings `/query` back
    expect(await json(page)).toEqual(doc(p('/attrib')))

    await load(page, doc(p()))
    await page.type('/§')
    expect(await ids()).toEqual([])
    await page.press('Enter')
    expect(await json(page)).toEqual(doc(p('/§'), p()))
    expect(await focused()).toBe('editor')
  })

  it('E2E-K1: the image and embed entries ask the pickers, insert their answers and give the focus back', async () => {
    await load(page, doc(p('Intro'), p()))
    await page.type('/image')
    await page.press('Enter')
    await page.waitFor("e2e.view.state.doc.child(1).type.name === 'figure'")
    expect(await focused()).toBe('editor')
    expect(await json(page)).toEqual(doc(p('Intro'), figure('Picture One', ['One'])))
    await load(page, doc(p('Intro'), p()))
    await page.type('/embed')
    await page.press('Enter')
    await page.waitFor("e2e.view.state.doc.lastChild.type.name === 'embed'")
    expect(await json(page)).toEqual(
      doc(p('Intro'), embed('https://example.org/videos/1', 'A talk')),
    )
    expect(await focused()).toBe('editor')
    await load(page, doc(p()))
    await page.type('/gallery')
    await page.press('Enter')
    await page.waitFor("e2e.view.state.doc.firstChild.type.name === 'gallery'")
    expect(await json(page)).toEqual(
      doc(gallery(figure('Picture One', ['One']), figure('Picture Two', ['Two']))),
    )
    expect(await focused()).toBe('editor')
  })
})

describe('E2E-K1: the blocks', () => {
  it("E2E-K1: the figure's caption: Shift-Enter breaks it, Enter leaves it for a paragraph after", async () => {
    await load(page, doc(figure('A cat', ['Tom'])))
    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await step('Enter', ['Shift'], doc(figure('A cat', ['Tom', br])))
    await step('Backspace', [], doc(figure('A cat', ['Tom'])))
    await step('Enter', [], doc(figure('A cat', ['Tom']), p()))
    expect(await caretIn()).toBe('paragraph')
  })

  it("E2E-K1: Tab reaches the figure's fields from the caption and the selected figure; they commit, Escape returns, Tab and Shift-Tab leave", async () => {
    await load(page, doc(p('Before'), figure('A cat', ['Tom'])))
    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await page.press('Tab')
    await focusIs(ALT_FIELD)
    await page.press('End')
    await page.type(' sat')
    await page.press('Enter')
    expect(await json(page)).toEqual(doc(p('Before'), figure('A cat sat', ['Tom'])))
    await focusIs(ALT_FIELD)
    await page.press('Tab')
    await focusIs(CREDIT_FIELD)
    await page.type('Ann')
    await page.press('Tab') // leaves the fields; `change` commits the credit
    expect(await focused()).toBe('after')
    expect(await json(page)).toEqual(
      doc(p('Before'), figure('A cat sat', ['Tom'], { credit: 'Ann' })),
    )
    await page.press('Tab', ['Shift']) // the fields are tab stops no more
    expect(await focused()).toBe('editor')

    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await page.press('Tab')
    await focusIs(ALT_FIELD)
    await page.press('Tab', ['Shift'])
    expect(await focused()).toBe('editor')

    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await page.press('Tab')
    await focusIs(ALT_FIELD)
    await page.press('Escape')
    expect(await focused()).toBe('editor')
    expect(await page.evaluate('e2e.view.state.selection.from')).toBe(await posAfter(page, 'Tom'))

    await page.evaluate('e2e.selectNode(8)')
    await page.press('Tab')
    await focusIs(ALT_FIELD)
    await page.press('Escape')
    expect(await focused()).toBe('editor')
    expect(await json(page)).toEqual(
      doc(p('Before'), figure('A cat sat', ['Tom'], { credit: 'Ann' })),
    )
  })

  it('E2E-K1: the gallery: Enter in a caption leaves it; Backspace and Delete on its only figure remove it', async () => {
    await load(page, doc(gallery(figure('One', ['First']), figure('Two', ['Second']))))
    await page.evaluate(`e2e.select(${await posAfter(page, 'First')})`)
    await step('Enter', [], doc(gallery(figure('One', ['First']), figure('Two', ['Second'])), p()))
    expect(await caretIn()).toBe('paragraph')

    for (const key of ['Backspace', 'Delete']) {
      await load(page, doc(p('a'), gallery(figure('One', ['First'])), p('b')))
      await page.evaluate('e2e.selectNode(4)')
      expect(await page.evaluate('e2e.view.state.selection.node?.type.name')).toBe('figure')
      await step(key, [], doc(p('a'), p('b')))
    }
  })

  it('E2E-K1: the quote: Enter in the empty last paragraph reaches the attribution, Enter there leaves the quote, Backspace removes an empty quote', async () => {
    await load(page, doc(quote([p('Words')], ['Ann'])))
    await page.evaluate(`e2e.select(${await posAfter(page, 'Words')})`)
    await step('Enter', [], doc(quote([p('Words'), p()], ['Ann'])))
    await step('Enter', [], doc(quote([p('Words')], ['Ann'])))
    expect(await caretIn()).toBe('quote_attribution')
    expect(await page.evaluate('e2e.view.state.selection.from')).toBe(await posAfter(page, 'Ann'))
    await step('Enter', [], doc(quote([p('Words')], ['Ann']), p()))
    expect(await caretIn()).toBe('paragraph')

    await load(page, doc(p('a'), quote([p()]), p('b')), 6)
    expect(await caretIn()).toBe('paragraph')
    await step('Backspace', [], doc(p('a'), p(), p('b')))
  })
})
