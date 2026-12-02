// SPDX-License-Identifier: CECILL-C
// Narrow screens and touch (ADR 0007, section 5; the M4 criteria E2E-N1 to E2E-N3): the page at
// 320 × 640 CSS pixels as a phone, with touch emulation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'
import {
  blockquote,
  doc,
  embed,
  figure,
  gallery,
  json,
  link,
  load,
  p,
  quote,
  text,
} from './support/editor.ts'

let page: Page

/** No hyphen, space or slash for a line to break at after the host: only overflow-wrap breaks it. */
const LONG_URL = `https://example.org/${'averylongpathsegmentwithoutanyspace'.repeat(8)}`

/** A long address as text and as a link, a figure, a gallery, an embed and a quote. */
const WIDE = doc(
  p(`See ${LONG_URL} for more.`),
  p(text(LONG_URL, [link(LONG_URL)])),
  figure('A cat', ['Tom']),
  gallery(figure('One', ['First']), figure('Two', ['Second'])),
  embed(LONG_URL),
  embed('https://example.org/videos/1', 'A talk with a long title that has to wrap on a phone'),
  quote([p('Words')], ['Ann']),
  p(),
)

beforeAll(async () => {
  page = await newPage()
  await page.open('editor.html')
  await page.viewport(320, 640, { mobile: true, touch: true })
})

afterAll(async () => {
  await page?.close()
})

/** Every element that belisama's stylesheets size as a target, with its height and min-height. */
const TARGETS = [
  '.belisama-menu-option',
  '.belisama-figure-field input',
  '.belisama-figure-view .belisama-figure-caption',
  '.belisama-quote-attribution',
  '.belisama-embed-link',
]
const measure = () =>
  page.evaluate<{ selector: string; height: number; minHeight: string }[]>(`(() => {
    const found = []
    for (const selector of ${JSON.stringify(TARGETS)})
      for (const element of document.querySelectorAll(selector))
        found.push({ selector, height: element.getBoundingClientRect().height, minHeight: getComputedStyle(element).minHeight })
    return found
  })()`)

describe('E2E-N1: no horizontal scroll at 320 CSS pixels', () => {
  it('E2E-N1: a long URL, a figure, a gallery and an embed fit in 320 × 640 with touch', async () => {
    await load(page, WIDE)
    await page.waitFor(
      "[...document.images].every((image) => image.complete) && document.fonts.status === 'loaded'",
    )
    const size = await page.evaluate<number[]>(
      '[innerWidth, document.documentElement.clientWidth, document.documentElement.scrollWidth, navigator.maxTouchPoints]',
    )
    expect(size[0]).toBe(320)
    expect(size[3]).toBeGreaterThan(0)
    expect(size[2]).toBeLessThanOrEqual(size[1] as number)
    expect(await page.evaluate('e2e.view.dom.scrollWidth <= e2e.view.dom.clientWidth')).toBe(true)
    expect(await page.evaluate("document.querySelectorAll('.player-placeholder').length")).toBe(2)
  })
})

describe('E2E-N2: touch targets', () => {
  const openMenu = async () => {
    await page.type('/')
    await page.waitFor("document.querySelectorAll('.belisama-menu-option').length > 0")
  }

  it('E2E-N2: every target is at least 44 CSS pixels high by default', async () => {
    await load(page, WIDE)
    await openMenu()
    const targets = await measure()
    expect(new Set(targets.map(({ selector }) => selector))).toEqual(new Set(TARGETS))
    for (const target of targets) {
      expect(target.minHeight, target.selector).toBe('44px')
      expect(target.height, target.selector).toBeGreaterThanOrEqual(44)
    }
    await page.press('Escape')
  })

  it('E2E-N2: with --belisama-target-size: 24px, every target is at least 24 CSS pixels high', async () => {
    await page.evaluate(
      "document.documentElement.style.setProperty('--belisama-target-size', '24px')",
    )
    try {
      await load(page, WIDE)
      await openMenu()
      const targets = await measure()
      expect(new Set(targets.map(({ selector }) => selector))).toEqual(new Set(TARGETS))
      for (const target of targets) {
        expect(target.minHeight, target.selector).toBe('24px')
        expect(target.height, target.selector).toBeGreaterThanOrEqual(24)
      }
      await page.press('Escape')
    } finally {
      await page.evaluate("document.documentElement.style.removeProperty('--belisama-target-size')")
    }
  })
})

describe('E2E-N3: the slash menu with a finger', () => {
  it("E2E-N3: tapping an option of the page's renderer runs its entry, as a click does", async () => {
    await load(page, doc(p('Intro'), p()))
    await page.type('/')
    await page.waitFor("document.getElementById('article-option-blockquote') !== null")
    await page.tap('#article-option-blockquote')
    await page.waitFor("e2e.selected.at(-1) === 'blockquote'")
    expect(await json(page)).toEqual(doc(p('Intro'), blockquote(p())))
    expect(await page.evaluate('e2e.editor.menu.state().open')).toBe(false)
    expect(await page.evaluate('e2e.focused()')).toBe('editor')
    await page.type('Typed')
    expect(await json(page)).toEqual(doc(p('Intro'), blockquote(p('Typed'))))
  })
})
