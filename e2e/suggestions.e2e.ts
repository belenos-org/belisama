// SPDX-License-Identifier: CECILL-C
// The M5 entry points in Chromium (plan task M4-T7; ADR 0005; ADR 0007, section 5): suggestions
// shown, applied and ignored with real key events and during a real composition, a figure-like
// suggestion that loads nothing, and dictation during a composition. Each test is named after the
// M5 criterion it shows in a real browser, prefixed by `E2E` (decision of 2026-12-02).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'
import { commit, doc, json, load, p, settle } from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('review.html')
})

afterAll(async () => {
  await page?.close()
})

const SENTENCE = 'A very long sentence.'
const shorter = {
  id: 's-1',
  range: { from: 3, to: 12 },
  expected: 'very long',
  replacement: { text: 'short' },
  label: 'Shorter',
}
const phrase = {
  id: 's-2',
  range: { from: 13, to: 21 },
  expected: 'sentence',
  replacement: { text: 'phrase' },
  label: 'Plainer',
}
const add = (list: unknown[]) =>
  page.evaluate<string>(`e2e.editor.run('addSuggestions', ${JSON.stringify(list)})`)
const held = () =>
  page.evaluate<{ id: string; state: string }[]>(
    'e2e.suggestionsOf().map(({ id, state }) => ({ id, state }))',
  )
const shown = () =>
  page.evaluate<{ deleted: string[]; inserted: string[] }>(`({
    deleted: [...e2e.view.dom.querySelectorAll('del.belisama-suggestion-deleted')].map((e) => e.textContent),
    inserted: [...e2e.view.dom.querySelectorAll('ins.belisama-suggestion-inserted')].map((e) => e.textContent),
  })`)
const events = (from: number) => page.evaluate(`e2e.events.slice(${from})`)
const count = (list: string) => page.evaluate<number>(`e2e.${list}.length`)

describe('suggestions with real key events', () => {
  it('E2E FR-SU8: a suggestion is shown as a diff in the text, and the document does not change', async () => {
    await load(page, doc(p(SENTENCE)), 1)
    expect(await add([shorter])).toBe('done')
    expect(await shown()).toEqual({ deleted: ['very long'], inserted: ['short'] })
    expect(await json(page)).toEqual(doc(p(SENTENCE)))
    expect(await page.evaluate('e2e.view.dom.textContent')).toBe('A very longshort sentence.')
    expect(await page.evaluate("e2e.editor.can('undo')")).toBe(false)
  })

  it('E2E FR-SU15: the opt-in keys reach the suggestion, announce it and apply it as one undo step', async () => {
    await load(page, doc(p(SENTENCE)), 1)
    await page.type('So, ')
    await add([{ ...shorter, range: { from: 7, to: 16 } }])
    const from = await count('events')
    const announced = await count('announced')
    await page.press('ArrowDown', ['Alt', 'Shift'])
    await page.waitFor(`e2e.announced.length > ${announced}`)
    expect(await page.evaluate(`e2e.announced.slice(${announced})`)).toEqual([
      'Suggestion: Shorter. Deletes: very long. Inserts: short.',
    ])
    await page.press('Enter', ['Alt', 'Shift'])
    expect(await page.evaluate('e2e.pressed.slice(-2)')).toEqual([
      'nextSuggestion:done',
      'applySuggestion:done',
    ])
    expect(await json(page)).toEqual(doc(p('So, A short sentence.')))
    expect(await events(from)).toEqual([{ id: 's-1', state: 'applied' }])
    expect(await held()).toEqual([])
    await page.press('z', ['Control']) // one step: the suggestion only, not the typed text
    expect(await json(page)).toEqual(doc(p(`So, ${SENTENCE}`)))
    expect(await held()).toEqual([])
    await page.press('z', ['Control'])
    expect(await json(page)).toEqual(doc(p(SENTENCE)))
  })

  it('E2E FR-SU16: the opt-in keys ignore a suggestion; the document is untouched', async () => {
    await load(page, doc(p(SENTENCE)), 1)
    await add([shorter, phrase])
    const from = await count('events')
    await page.press('ArrowDown', ['Alt', 'Shift'])
    await page.press('ArrowDown', ['Alt', 'Shift'])
    await page.press('Backspace', ['Alt', 'Shift'])
    expect(await page.evaluate('e2e.pressed.slice(-1)')).toEqual(['ignoreSuggestion:done'])
    expect(await events(from)).toEqual([{ id: 's-2', state: 'ignored' }])
    expect(await held()).toEqual([{ id: 's-1', state: 'pending' }])
    expect(await shown()).toEqual({ deleted: ['very long'], inserted: ['short'] })
    expect(await json(page)).toEqual(doc(p(SENTENCE)))
    expect(await page.evaluate("e2e.editor.can('undo')")).toBe(false)
  })

  it('E2E FR-SU19: without the opt-in modifiers, the same keys edit the text: belisama binds none', async () => {
    await load(page, doc(p(SENTENCE)), 13)
    await add([phrase])
    const pressed = await count('pressed')
    await page.press('Backspace')
    expect(await json(page)).toEqual(doc(p('A very longsentence.')))
    expect(await count('pressed')).toBe(pressed)
    expect(await held()).toEqual([{ id: 's-2', state: 'pending' }])
  })
})

describe('suggestions during a real composition', () => {
  it('E2E FR-SU14: commands and keys during a composition apply nothing before compositionend', async () => {
    await load(page, doc(p(SENTENCE)))
    await add([shorter, phrase])
    const from = await count('events')
    const pressed = await count('pressed')
    await page.compose([' ', ' k', { key: 'Enter' }, ' ka'])
    expect(await page.evaluate("e2e.editor.run('applySuggestion', 's-1')")).toBe('queued')
    expect(
      await add([
        { id: 's-3', range: { from: 1, to: 2 }, expected: 'A', replacement: { text: 'One' } },
      ]),
    ).toBe('queued')
    expect(await page.evaluate("e2e.editor.run('ignoreSuggestion', 's-2')")).toBe('queued')
    // An input method delivers Alt+Shift+Enter as a 229 key down: the host's keys do not run.
    await page.compose([{ key: 'Enter' }, ' kan'])
    expect(await count('pressed')).toBe(pressed)
    expect(await page.evaluate('e2e.view.composing')).toBe(true)
    expect(await json(page)).toEqual(doc(p(`${SENTENCE} kan`)))
    expect(await held()).toEqual([
      { id: 's-1', state: 'pending' },
      { id: 's-2', state: 'pending' },
    ])
    // Only the calls on held suggestions report `queued`: the added one is checked after.
    expect(await events(from)).toEqual([
      { id: 's-1', state: 'queued' },
      { id: 's-2', state: 'queued' },
    ])
    await commit(page, ' 漢')
    expect(await json(page)).toEqual(doc(p('A short sentence. 漢')))
    expect(await events(from + 2)).toEqual([
      { id: 's-1', state: 'applied' },
      { id: 's-3', state: 'pending' },
      { id: 's-2', state: 'ignored' },
    ])
    expect(await held()).toEqual([{ id: 's-3', state: 'pending' }])
    expect(await page.evaluate('e2e.view.dom.textContent')).toBe('AOne short sentence. 漢')
  })
})

describe('a figure-like suggestion', () => {
  it('E2E FR-SU10: showing a suggestion that inserts figures loads nothing: no request reaches the origin guard', async () => {
    const requests: string[] = []
    const stop = page.browser.on((event) => {
      if (event.method === 'Fetch.requestPaused') {
        requests.push(String((event.params.request as { url?: unknown }).url))
      }
    })
    try {
      await load(page, doc(p('Intro'), p('End')), 1)
      const figure = (src: string, alt: string) => ({
        type: 'figure',
        attrs: { src, alt, credit: '', width: null, height: null },
        content: [{ type: 'text', text: alt }],
      })
      expect(
        await add([
          {
            id: 'figures',
            range: { from: 7, to: 7 },
            expected: '',
            replacement: {
              blocks: [
                figure('https://example.org/cat.png', 'A remote cat'),
                figure('https://belisama.test/never.png', 'A local cat'),
              ],
            },
            label: 'Add pictures',
          },
        ]),
      ).toBe('done')
      expect(await held()).toEqual([{ id: 'figures', state: 'pending' }])
      const widgets = await page.evaluate<string>(
        "[...e2e.view.dom.querySelectorAll('.belisama-suggestion-inserted-block')].map((e) => e.textContent).join('|')",
      )
      expect(widgets).toContain('A remote cat')
      expect(widgets).toContain('A local cat')
      expect(
        await page.evaluate(
          "document.querySelectorAll('img, iframe, video, audio, source, link[rel=preload], script:not([src])').length",
        ),
      ).toBe(0)
      await page.evaluate(
        'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))',
      )
      await settle(page)
      expect(requests).toEqual([])
      expect(await json(page)).toEqual(doc(p('Intro'), p('End')))
      expect(await page.evaluate("e2e.editor.run('ignoreSuggestion', 'figures')")).toBe('done')
    } finally {
      stop()
    }
  })
})

describe('dictation', () => {
  it('E2E FR-D2: after text typed with real keys, a dictated phrase is one undo step', async () => {
    await load(page, doc(p()))
    await page.type('Typed ')
    await page.evaluate('e2e.startDictation()')
    expect(await page.evaluate("e2e.dictation().interim('dict')")).toBe('done')
    expect(
      await page.evaluate(
        "e2e.view.dom.querySelector('span.belisama-dictation-interim')?.textContent",
      ),
    ).toBe('dict')
    expect(await json(page)).toEqual(doc(p('Typed ')))
    expect(await page.evaluate("e2e.dictation().commit('dictated.')")).toBe('done')
    expect(await json(page)).toEqual(doc(p('Typed dictated.')))
    expect(
      await page.evaluate("e2e.view.dom.querySelector('.belisama-dictation-interim')"),
    ).toBeNull()
    await page.press('z', ['Control'])
    expect(await json(page)).toEqual(doc(p('Typed ')))
    await page.press('z', ['Control'])
    expect(await json(page)).toEqual(doc(p()))
  })

  it('E2E FR-D6: during a real composition, interim text is dropped and a commit waits, then goes to its mapped bookmark', async () => {
    await load(page, doc(p('Hello world')))
    await page.evaluate('e2e.startDictation()') // the bookmark: the end of "Hello world"
    await page.evaluate('e2e.select(1)')
    const settled = await count('settled')
    await page.compose(['k', 'ka'])
    expect(await page.evaluate("e2e.dictation().interim(' there')")).toBe('refused')
    expect(await page.evaluate("e2e.dictation().commit(' there')")).toBe('queued')
    expect(
      await page.evaluate("e2e.view.dom.querySelector('.belisama-dictation-interim')"),
    ).toBeNull()
    expect(await json(page)).toEqual(doc(p('kaHello world')))
    await commit(page, 'か')
    expect(await json(page)).toEqual(doc(p('かHello world there')))
    expect(await page.evaluate(`e2e.settled.slice(${settled}).map((s) => s.outcome)`)).toEqual([
      'done',
    ])
  })
})
