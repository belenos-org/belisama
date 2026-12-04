// SPDX-License-Identifier: CECILL-C
// The automated pre-check of the manual checks MC-1 to MC-5 (docs/reports/manual-checks.md) on
// the built demo page (dist/demo/, scripts/build-demo.ts), in headless Chromium through the
// repository's CDP driver (ADR 0007). Each test names the step it pre-checks. The demo has no test
// handle: the tests read the document from its JSON panel and act as a person does, through keys,
// taps, compositions (CDP's input-method path, not an operating-system IME) and the page's own
// controls. What a machine cannot do stays in the maintainer's session: screen-reader speech,
// operating-system dead keys and IMEs, AZERTY, real paste from office suites, Firefox, touch feel.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AXNode, type Modifier, newPage, type Page, WAIT_BOUND } from '../scripts/lib/page.ts'

/** The built demo, served under https://belisama.test/ like the end-to-end pages. */
const ROOT = fileURLToPath(new URL('../dist/demo/', import.meta.url))

type Json = {
  type: string
  attrs?: Record<string, unknown>
  content?: Json[]
  text?: string
  marks?: Json[]
}

let page: Page

beforeAll(async () => {
  page = await newPage({ root: ROOT })
})

afterAll(async () => {
  if (!page) return
  await page.close()
})

const nextFrame = () => page.evaluate('new Promise((done) => requestAnimationFrame(done))')

/** Polls `probe` on each animation frame until `accept` holds; fails after the driver's bound. */
async function until<T>(
  what: string,
  probe: () => Promise<T>,
  accept: (value: T) => boolean,
  bound = WAIT_BOUND,
): Promise<T> {
  const start = Date.now()
  let value = await probe()
  while (!accept(value)) {
    if (Date.now() - start > bound) {
      throw new Error(`until: ${what}: still ${JSON.stringify(value)} after ${bound} ms`)
    }
    await nextFrame()
    value = await probe()
  }
  return value
}

/** Opens a freshly loaded demo at a viewport. */
async function open(
  width = 1280,
  height = 800,
  options: { mobile?: boolean; touch?: boolean } = {},
): Promise<void> {
  await page.viewport(width, height, options)
  await page.open('index.html')
  await page.waitFor("document.querySelector('.belisama-editor') !== null")
  await page.evaluate(`(() => {
    window.__ended = 0
    document.addEventListener('compositionend', () => { window.__ended += 1 }, true)
  })()`)
}

/** The output panels, in the page's order. */
const PANELS = { JSON: 0, Markdown: 1, HTML: 2 } as const

/**
 * The text of an output panel. The demo builds a panel only while it is open and refreshes it
 * after a pause in the typing, marking it `aria-busy` until then (beads belisama-i43): this opens
 * the panel, as a person does, and waits until it has caught up with the document.
 */
async function panel(name: keyof typeof PANELS): Promise<string> {
  const index = PANELS[name]
  await page.evaluate(`document.querySelectorAll('.outputs details')[${index}].open = true`)
  const text = await until(
    `the ${name} panel to catch up`,
    () =>
      page.evaluate<string | null>(`(() => {
        const pre = document.querySelectorAll('.outputs pre')[${index}]
        return pre.hasAttribute('aria-busy') ? null : pre.textContent
      })()`),
    (value) => value !== null,
  )
  return text ?? ''
}

/** The document, as the demo's JSON panel shows it. */
const json = async (): Promise<Json> => JSON.parse(await panel('JSON')) as Json

type Block = { path: string[]; node: Json; text: string }
/** Every textblock of a document, with the types of its ancestors and its text. */
function textblocks(node: Json, path: string[] = []): Block[] {
  const content = node.content ?? []
  const inline =
    content.length > 0 &&
    content.every((child) => child.type === 'text' || child.type === 'hard_break')
  if (
    inline ||
    (content.length === 0 &&
      ['paragraph', 'heading', 'figure', 'quote_attribution'].includes(node.type))
  ) {
    return [{ path, node, text: content.map((child) => child.text ?? '\n').join('') }]
  }
  return content.flatMap((child) => textblocks(child, [...path, node.type]))
}
const blockWith = (document: Json, value: string) =>
  textblocks(document).find((block) => block.text.includes(value))
const lastBlock = (document: Json) => textblocks(document).at(-1) as Block
const allText = (document: Json) =>
  textblocks(document)
    .map((block) => block.text)
    .join('\n')
const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1
/** The last text node that is `value`, or else the last one that holds it. */
function textNode(document: Json, value: string): Json | undefined {
  const texts: Json[] = []
  const walk = (node: Json) => {
    if (node.text !== undefined) texts.push(node)
    for (const child of node.content ?? []) walk(child)
  }
  walk(document)
  return (
    texts.findLast((node) => node.text === value) ??
    texts.findLast((node) => node.text?.includes(value))
  )
}
/** The marks' types on that text node. */
const marksOn = (document: Json, value: string): string[] =>
  (textNode(document, value)?.marks ?? []).map((mark) => mark.type)
/** The top-level nodes' types. */
const tops = (document: Json) => (document.content ?? []).map((node) => node.type)

/** What has focus: `body`, `editor`, or the focused control's name. */
const focused = () =>
  page.evaluate<string>(`(() => {
    const element = document.activeElement
    if (!element || element === document.body) return 'body'
    if (element.classList.contains('belisama-editor')) return 'editor'
    const name = element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.textContent || element.tagName
    return name.trim()
  })()`)

/** Presses a key; the focus must still be in the page (never on the body). */
async function key(name: string, modifiers: Modifier[] = []): Promise<void> {
  await page.press(name, modifiers)
  expect(await focused(), `focus after ${[...modifiers, name].join('+')}`).not.toBe('body')
}

/**
 * Focuses the editor and puts the caret just after the first occurrence of `value` in its text, or
 * the last one.
 */
async function caretAfter(value: string, which: 'first' | 'last' = 'first'): Promise<void> {
  // ProseMirror puts its own selection back 20 ms after the editor gains focus: focus first.
  await page.evaluate(`(() => {
    const editor = document.querySelector('.belisama-editor')
    if (document.activeElement === editor) return
    editor.focus()
    return new Promise((done) => setTimeout(done, 50))
  })()`)
  const found = await page.evaluate<boolean>(`new Promise((resolve) => {
    const editor = document.querySelector('.belisama-editor')
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
    const nodes = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node)
    if (${JSON.stringify(which)} === 'last') nodes.reverse()
    for (const node of nodes) {
      if (node.parentElement.closest('[contenteditable=false]')) continue
      const at = node.data.indexOf(${JSON.stringify(value)})
      if (at < 0) continue
      const done = () => setTimeout(() => resolve(true), 0)
      document.addEventListener('selectionchange', done, { once: true })
      setTimeout(done, 200)
      getSelection().collapse(node, at + ${value.length})
      return
    }
    resolve(false)
  })`)
  expect(found, `the editor's text holds "${value}"`).toBe(true)
}

/** How long ProseMirror treats a caret at the document's start as the focus's doing, in ms. */
const FOCUS_WINDOW = 200

/**
 * Moves the focus out of the editor and back, so that a check starts from a known focus, then
 * lets that focus age as a person's would before the next key. For 200 ms after the editor gains
 * focus, ProseMirror takes a collapsed caret at the start of the document for the browser resetting
 * the selection on focus, and puts its own selection back (prosemirror-view, `DOMObserver.flush`):
 * a Ctrl+Home sent by CDP within that window is undone.
 */
async function refocusEditor(): Promise<void> {
  await page.evaluate(`(() => {
    const editor = document.querySelector('.belisama-editor')
    editor.blur()
    editor.focus()
    return new Promise((done) => setTimeout(done, ${FOCUS_WINDOW + 50}))
  })()`)
}

/** Whether the selection is a caret at the end of the text of the element `selector` matches. */
const caretAtEndOf = (selector: string) =>
  page.evaluate<boolean>(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    const selection = getSelection()
    if (!selection.isCollapsed || !element.contains(selection.anchorNode)) return false
    const range = document.createRange()
    range.selectNodeContents(element)
    range.setStart(selection.anchorNode, selection.anchorOffset)
    return range.toString() === ''
  })()`)

/**
 * Ends a composition with `committed`, then waits until the editor has read it. ProseMirror ends
 * its composition 20 ms after `compositionend` (`scheduleComposeEnd`) and then puts its selection
 * back into the DOM, which would undo a caret move made before: the wait outlasts that timer.
 */
async function commit(committed: string): Promise<void> {
  const before = await page.evaluate<number>('window.__ended')
  await page.compose([], committed)
  await page.waitFor(`window.__ended > ${before}`)
  await page.evaluate('new Promise((done) => setTimeout(done, 50))')
  await nextFrame()
}

/** The selector of the first visible button whose text or label is `name`, inside `within`. */
const buttonExpression = (name: string, within = 'document') =>
  `[...${within}.querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') || button.textContent).trim() === ${JSON.stringify(name)} && button.checkVisibility())`

/** Focuses a control of the page and presses `keyName` on it, as a keyboard user does. */
async function pressButton(name: string, keyName = 'Enter', within = 'document'): Promise<void> {
  const found = await page.evaluate<boolean>(`(() => {
    const button = ${buttonExpression(name, within)}
    if (!button) return false
    button.scrollIntoView({ block: 'center' })
    button.focus()
    return document.activeElement === button
  })()`)
  expect(found, `the button "${name}" can take the focus`).toBe(true)
  await key(keyName)
}

/** Scrolls an element into view, then taps its centre with a touch event. */
async function tapOn(selector: string): Promise<void> {
  const found = await page.evaluate<boolean>(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return false
    element.scrollIntoView({ block: 'center' })
    return true
  })()`)
  expect(found, `an element matches ${selector}`).toBe(true)
  await nextFrame()
  await page.tap(selector)
}

const attribute = (selector: string, name: string) =>
  page.evaluate<string | null>(
    `document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(name)}) ?? null`,
  )
const textAt = (selector: string) =>
  page.evaluate<string | null>(
    `document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`,
  )
const toolbarButton = (label: string) => `.toolbar button[aria-label="${label}"]`
const noHorizontalScroll = () =>
  page.evaluate<{ scrollWidth: number; clientWidth: number; innerWidth: number }>(
    '({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, innerWidth })',
  )

// ─── The page itself ──────────────────────────────────────────────────────────────────────────

describe('The demo page itself', () => {
  it('setup: the demo asks for no file it does not ship (no /favicon.ico: it declares a data: icon)', async () => {
    await open()
    await new Promise((done) => setTimeout(done, 500)) // a favicon request comes after the load event
    expect(page.errors).toEqual([])
    expect(
      await page.evaluate("document.querySelector('link[rel=icon]')?.getAttribute('href')"),
    ).toBe('data:,')
  })
})

// ─── MC-1 step 1 and MC-2: three viewports with touch ─────────────────────────────────────────

const VIEWPORTS = [
  [360, 800],
  [768, 1024],
  [1280, 800],
] as const
/** No hyphen, space or slash after the host: only overflow-wrap can break it. */
const LONG_URL = `https://example.org/${'averylongpathsegmentwithoutanyspace'.repeat(6)}`

describe.each(VIEWPORTS)('MC-1.1 and MC-2 at %i × %i with touch', (width, height) => {
  beforeAll(async () => {
    await open(width, height, { mobile: true, touch: true })
  })

  it(`MC-1.1 (${width} × ${height}): a tap places the caret; a long URL typed in a paragraph leaves no horizontal scroll`, async () => {
    expect(await page.evaluate('[innerWidth, navigator.maxTouchPoints > 0]')).toEqual([width, true])
    await tapOn('.belisama-editor > p:last-child')
    expect(await focused()).toBe('editor')
    expect(
      await page.evaluate(
        "document.querySelector('.belisama-editor > p:last-child').contains(getSelection().anchorNode)",
      ),
    ).toBe(true)
    await page.type(LONG_URL)
    expect(lastBlock(await json()).text).toBe(LONG_URL)
    await page.waitFor(
      "[...document.images].every((image) => image.complete) && document.fonts.status === 'loaded'",
    )
    const size = await noHorizontalScroll()
    expect(size.scrollWidth, JSON.stringify(size)).toBeLessThanOrEqual(size.clientWidth)
    expect(size.clientWidth).toBeLessThanOrEqual(width)
  })

  it(`MC-1.1 (${width} × ${height}): the toolbar and the link panel act by tap`, async () => {
    await key('Enter')
    await tapOn(toolbarButton('Bold'))
    await page.waitFor(
      `document.querySelector('${toolbarButton('Bold')}').getAttribute('aria-pressed') === 'true'`,
    )
    expect(await focused()).toBe('editor')
    await page.type('tapped')
    expect(marksOn(await json(), 'tapped')).toEqual(['strong'])
    await tapOn(toolbarButton('Bold'))
    await page.type(' plain')
    expect(marksOn(await json(), ' plain')).toEqual([])

    for (const _ of 'plain') await page.press('ArrowLeft', ['Shift'])
    await tapOn(toolbarButton('Link'))
    await page.waitFor("!document.getElementById('link-panel').hidden")
    expect(await attribute(toolbarButton('Link'), 'aria-expanded')).toBe('true')
    expect(await focused()).toBe('Address')
    await page.type('https://example.org/tap')
    await tapOn('#link-panel button[type=submit]')
    await page.waitFor("document.getElementById('link-panel').hidden")
    expect(marksOn(await json(), 'plain')).toEqual(['link'])
    expect(await focused()).toBe('editor')

    const before = await json()
    await tapOn(toolbarButton('Link'))
    await page.waitFor("!document.getElementById('link-panel').hidden")
    await tapOn('#link-panel .panel-actions button:last-child') // Cancel
    await page.waitFor("document.getElementById('link-panel').hidden")
    expect(await attribute(toolbarButton('Link'), 'aria-expanded')).toBe('false')
    expect(await json()).toEqual(before)
    expect(await focused()).toBe('editor')
  })

  it(`MC-2 (${width} × ${height}): / opens the menu inside the viewport; 'head' filters, the arrows move, Enter selects, Escape keeps /query, a tap selects`, async () => {
    await page.press('End')
    await key('Enter')
    await page.type('/')
    await page.waitFor("document.querySelectorAll('.belisama-menu-option').length > 0")
    const box = await page.evaluate<{ left: number; right: number }>(
      "(() => { const box = document.querySelector('.menu-panel').getBoundingClientRect(); return { left: box.left, right: box.right } })()",
    )
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(width)
    await page.type('head')
    const options = () =>
      page.evaluate<string[]>(
        "[...document.querySelectorAll('.belisama-menu-option')].map((option) => option.textContent + (option.getAttribute('aria-selected') === 'true' ? '*' : ''))",
      )
    expect(await options()).toEqual(['Heading 1*', 'Heading 2', 'Heading 3'])
    await key('ArrowDown')
    expect(await options()).toEqual(['Heading 1', 'Heading 2*', 'Heading 3'])
    await key('ArrowDown')
    await key('ArrowUp')
    expect(await options()).toEqual(['Heading 1', 'Heading 2*', 'Heading 3'])
    await key('Enter')
    let document = await json()
    expect(lastBlock(document).node).toEqual({ type: 'heading', attrs: { level: 2 } })
    expect(await page.evaluate("document.querySelector('.menu-panel')")).toBeNull()

    await page.type('Title')
    await key('Enter')
    await page.type('/head')
    await page.waitFor("document.querySelectorAll('.belisama-menu-option').length === 3")
    await key('Escape')
    expect(await page.evaluate("document.querySelector('.menu-panel')")).toBeNull()
    document = await json()
    expect(lastBlock(document).node).toEqual({
      type: 'paragraph',
      content: [{ type: 'text', text: '/head' }],
    })

    for (const _ of '/head') await key('Backspace')
    await page.type('/')
    await page.waitFor("document.getElementById('article-option-blockquote') !== null")
    await tapOn('#article-option-blockquote')
    await page.waitFor("document.querySelector('.menu-panel') === null")
    document = await json()
    expect(lastBlock(document).path.at(-1)).toBe('blockquote')
    expect(await focused()).toBe('editor')
    await page.type('Quoted')
    expect(blockWith(await json(), 'Quoted')?.path.at(-1)).toBe('blockquote')
    const size = await noHorizontalScroll()
    expect(size.scrollWidth, JSON.stringify(size)).toBeLessThanOrEqual(size.clientWidth)
  })
})

describe('MC-2 by ear: the menu keeps its elements while it stays open', () => {
  beforeAll(async () => {
    await open()
  })

  // A screen reader follows the active option through aria-activedescendant. When the listbox or
  // the option elements are new at each key, Orca finds no common ancestor with the previous
  // option and says the list's name and size again ("Insert menu, Liste à 5 éléments") before
  // the option (docs/reports/manual-checks.md, "MC-2 by ear: the menu's speech").
  it('MC-2 by ear: a filter key and an arrow key keep the listbox element and the unchanged options; only opening makes new ones', async () => {
    await caretAfter('Shift-Tab lifts')
    await key('End', ['Control'])
    await key('Enter')
    await page.type('/h')
    await page.waitFor("document.querySelectorAll('.belisama-menu-option').length > 0")
    const options = () =>
      page.evaluate<string[]>(
        "[...document.querySelectorAll('.belisama-menu-option')].map((option) => option.textContent + (option.getAttribute('aria-selected') === 'true' ? '*' : ''))",
      )
    const option = (label: string) =>
      `[...document.querySelectorAll('.belisama-menu-option')].find((option) => option.textContent === '${label}')`
    await page.evaluate(`(() => {
      window.__panel = document.querySelector('.menu-panel')
      window.__listbox = document.querySelector('.belisama-menu')
      window.__heading2 = ${option('Heading 2')}
      window.__heading3 = ${option('Heading 3')}
    })()`)
    const same = () =>
      page.evaluate<boolean[]>(`[
        window.__panel === document.querySelector('.menu-panel'),
        window.__listbox === document.querySelector('.belisama-menu'),
        window.__heading2 === ${option('Heading 2')},
        window.__heading3 === ${option('Heading 3')},
      ]`)

    await page.type('e')
    expect(await options()).toEqual(['Heading 1*', 'Heading 2', 'Heading 3'])
    expect(await same()).toEqual([true, true, true, true])

    await key('ArrowDown')
    expect(await options()).toEqual(['Heading 1', 'Heading 2*', 'Heading 3'])
    expect(await same()).toEqual([true, true, true, true])
    expect(
      await page.evaluate(
        "document.querySelector('.belisama-editor').getAttribute('aria-activedescendant') === window.__heading2.id",
      ),
    ).toBe(true)

    // No result, then results again: still the same listbox.
    await page.type('zz')
    await page.waitFor("document.querySelector('.menu-empty') !== null")
    expect(await options()).toEqual([])
    await key('Backspace')
    await key('Backspace')
    await page.waitFor("document.querySelector('.menu-empty') === null")
    expect(await options()).toEqual(['Heading 1*', 'Heading 2', 'Heading 3'])
    expect((await same()).slice(0, 2)).toEqual([true, true])

    // A click on a reused option still selects it.
    await tapOn('#article-option-heading-3')
    await page.waitFor("document.querySelector('.menu-panel') === null")
    expect(lastBlock(await json()).node).toEqual({ type: 'heading', attrs: { level: 3 } })

    await page.type('/')
    await page.waitFor("document.querySelector('.menu-panel') !== null")
    expect(
      await page.evaluate("window.__listbox === document.querySelector('.belisama-menu')"),
    ).toBe(false)
    await key('Escape')
  })
})

describe('MC-2: brand and colour scheme', () => {
  beforeAll(async () => {
    await open()
  })

  type Contrast = {
    text: number
    option: number
    focus: number
    /** Lot 3 (M6-T29): a code block's text and its least contrasted token, on its background. */
    code: number
    token: number
    /** A table's header text on --belisama-table-header-background. */
    header: number
    /** The outline of a selected cell on the cell's background (non-text, 3:1). */
    selectedCell: number
    brand: string | null
    scheme: string
  }
  /**
   * WCAG contrast ratios of the editor's text, the active menu option, the focus ring, a code
   * block's text, a table's header text and the outline of the selected cells.
   */
  const contrasts = () =>
    page.evaluate<Contrast>(`(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })
      /** A colour as painted over \`under\` (black by default), so that its alpha counts. */
      const rgb = (css, under = '#000') => {
        context.fillStyle = under
        context.fillRect(0, 0, 1, 1)
        context.fillStyle = '#000'
        context.fillStyle = css
        context.fillRect(0, 0, 1, 1)
        return [...context.getImageData(0, 0, 1, 1).data]
      }
      const luminance = (css, under) => {
        const [r, g, b] = rgb(css, under).slice(0, 3).map((value) => {
          const c = value / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const ratio = (a, b) => {
        const [x, y] = [luminance(a, b), luminance(b)].sort((m, n) => n - m)
        return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
      }
      const token = (name) => {
        const probe = document.createElement('span')
        probe.style.color = 'var(' + name + ')'
        document.querySelector('.toolbar').append(probe)
        const value = getComputedStyle(probe).color
        probe.remove()
        return value
      }
      const editor = getComputedStyle(document.querySelector('.belisama-editor'))
      const active = document.querySelector('.belisama-menu-option[aria-selected=true]')
      const option = active && getComputedStyle(active)
      const code = getComputedStyle(document.querySelector('.belisama-code'))
      const tokens = [...document.querySelectorAll('.belisama-code span[class]')]
      const header = getComputedStyle(document.querySelector('.belisama-table th'))
      /** A cell's background: its own, painted over the editor's. */
      const background = (cell) =>
        'rgb(' + rgb(getComputedStyle(cell).backgroundColor, editor.backgroundColor).slice(0, 3) + ')'
      const selected = [...document.querySelectorAll('.belisama-table .selectedCell')]
      return {
        text: ratio(editor.color, editor.backgroundColor),
        option: option ? ratio(option.color, option.backgroundColor) : 0,
        focus: ratio(token('--belisama-color-focus'), token('--belisama-color-surface')),
        code: ratio(code.color, code.backgroundColor),
        token: Math.min(...tokens.map((span) => ratio(getComputedStyle(span).color, code.backgroundColor))),
        header: ratio(header.color, header.backgroundColor),
        selectedCell: selected.length === 0 ? 0 : Math.min(...selected.map((cell) => ratio(getComputedStyle(cell).outlineColor, background(cell)))),
        brand: document.documentElement.dataset.brand ?? null,
        scheme: document.documentElement.style.colorScheme,
      }
    })()`)

  it('MC-2: the brand and scheme switches change the theme by keyboard; text, active option and focus ring keep their contrast', async () => {
    const seen = new Set<string>()
    const results: Contrast[] = []
    for (const brandSteps of [0, 1, 2]) {
      await page.evaluate("document.getElementById('brand').focus()")
      await key('Home')
      for (let step = 0; step < brandSteps; step++) await key('ArrowDown')
      for (const schemeSteps of [1, 2]) {
        await page.evaluate("document.getElementById('scheme').focus()")
        await key('Home')
        for (let step = 0; step < schemeSteps; step++) await key('ArrowDown')
        // Two selected cells, a header cell and a body cell, from the end of the last header cell.
        await caretAfter('In this page')
        await key('ArrowDown', ['Shift'])
        await page.waitFor("document.querySelectorAll('.selectedCell').length === 2")
        const { selectedCell } = await contrasts()
        await caretAfter('belisama demo')
        await page.press('End')
        await page.type(' /')
        await page.waitFor(
          "document.querySelector('.belisama-menu-option[aria-selected=true]') !== null",
        )
        const measured = { ...(await contrasts()), selectedCell }
        results.push(measured)
        seen.add(
          await page.evaluate<string>(
            "getComputedStyle(document.querySelector('.belisama-editor')).backgroundColor + getComputedStyle(document.querySelector('.belisama-editor')).color",
          ),
        )
        await key('Escape')
        await key('Backspace')
        await key('Backspace')
      }
    }
    expect(results.map(({ brand, scheme }) => `${brand}/${scheme}`)).toEqual([
      'null/light',
      'null/dark',
      'atelier/light',
      'atelier/dark',
      'signal/light',
      'signal/dark',
    ])
    expect(seen.size, 'each brand and scheme gives the editor its own colours').toBe(6)
    for (const result of results) {
      const where = `${result.brand}/${result.scheme}: ${JSON.stringify(result)}`
      expect(result.text, where).toBeGreaterThanOrEqual(4.5)
      expect(result.option, where).toBeGreaterThanOrEqual(4.5)
      expect(result.focus, where).toBeGreaterThanOrEqual(3)
      expect(result.code, where).toBeGreaterThanOrEqual(4.5)
      expect(result.token, where).toBeGreaterThanOrEqual(4.5)
      expect(result.header, where).toBeGreaterThanOrEqual(4.5)
      expect(result.selectedCell, where).toBeGreaterThanOrEqual(3)
    }
    console.info(`MC-2 contrasts: ${JSON.stringify(results)}`)
    expect(allText(await json())).toContain('belisama demo\n')
  })

  it('MC-2: in forced colours, code, table headers and the selected cells keep their contrast', async () => {
    const forced = (value: string) =>
      page.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'forced-colors', value }],
      })
    await forced('active')
    try {
      expect(await page.evaluate("matchMedia('(forced-colors: active)').matches")).toBe(true)
      await caretAfter('In this page')
      await key('ArrowDown', ['Shift'])
      await page.waitFor("document.querySelectorAll('.selectedCell').length === 2")
      const measured = await contrasts()
      const where = JSON.stringify(measured)
      expect(measured.text, where).toBeGreaterThanOrEqual(4.5)
      expect(measured.code, where).toBeGreaterThanOrEqual(4.5)
      expect(measured.token, where).toBeGreaterThanOrEqual(4.5)
      expect(measured.header, where).toBeGreaterThanOrEqual(4.5)
      expect(measured.selectedCell, where).toBeGreaterThanOrEqual(3)
      console.info(`MC-2 forced colours: ${where}`)
    } finally {
      await forced('none')
      await caretAfter('belisama demo')
    }
  })
})

// ─── MC-1 step 2: keyboard only ───────────────────────────────────────────────────────────────

describe('MC-1.2: keyboard only', () => {
  beforeAll(async () => {
    await open()
  })

  const toolbarFocus = () =>
    page.evaluate<{ name: string; stops: number }>(`(() => {
      const buttons = [...document.querySelectorAll('.toolbar button')]
      return { name: document.activeElement?.getAttribute('aria-label') ?? '', stops: buttons.filter((button) => button.tabIndex === 0).length }
    })()`)

  it('MC-1.2: Tab from the page start reaches the toolbar; arrows, Home and End move in it with one tab stop; Tab reaches Article body', async () => {
    expect(await focused()).toBe('body')
    const path: string[] = []
    for (
      let step = 0;
      step < 6 && !(await page.evaluate<boolean>("!!document.activeElement.closest('.toolbar')"));
      step++
    ) {
      await key('Tab')
      path.push(await focused())
    }
    expect(path).toEqual(['Brand', 'Colour scheme', 'Undo'])
    expect(await toolbarFocus()).toEqual({ name: 'Undo', stops: 1 })
    await key('ArrowRight')
    expect(await toolbarFocus()).toEqual({ name: 'Redo', stops: 1 })
    await key('End')
    expect(await toolbarFocus()).toEqual({ name: 'Divider', stops: 1 })
    await key('ArrowRight') // wraps
    expect(await toolbarFocus()).toEqual({ name: 'Undo', stops: 1 })
    await key('ArrowLeft')
    expect(await toolbarFocus()).toEqual({ name: 'Divider', stops: 1 })
    await key('Home')
    expect(await toolbarFocus()).toEqual({ name: 'Undo', stops: 1 })
    await key('Tab')
    expect(await focused()).toBe('editor')
    expect(await page.evaluate("document.activeElement.getAttribute('aria-label')")).toBe(
      'Article body',
    )
    await key('Tab', ['Shift'])
    expect(await toolbarFocus()).toEqual({ name: 'Undo', stops: 1 })
  })

  it('MC-1.2: every shortcut shown in the toolbar tooltips acts', async () => {
    const tooltips = await page.evaluate<string[]>(
      "[...document.querySelectorAll('.toolbar button[data-tooltip]')].map((button) => button.dataset.tooltip)",
    )
    expect(tooltips.filter((tip) => tip.includes('('))).toEqual([
      'Undo (Ctrl-z)',
      'Redo (Shift-Ctrl-z)',
      'Paragraph (Ctrl-Alt-0)',
      'Heading 1 (Ctrl-Alt-1)',
      'Heading 2 (Ctrl-Alt-2)',
      'Heading 3 (Ctrl-Alt-3)',
      'Bold (Ctrl-b)',
      'Italic (Ctrl-i)',
      'Inline code (Ctrl-e)',
      'Quote (Ctrl-Shift-b)',
      'Bulleted list (Ctrl-Shift-8)',
      'Numbered list (Ctrl-Shift-7)',
    ])
    await key('Tab') // back into the editor
    await key('End', ['Control'])
    await page.type('Shortcut test')
    for (const _ of 'test') await key('ArrowLeft', ['Shift'])
    const pressed = (label: string) => attribute(toolbarButton(label), 'aria-pressed')

    for (const [letter, mark, label] of [
      ['b', 'strong', 'Bold'],
      ['i', 'em', 'Italic'],
      ['e', 'code', 'Inline code'],
    ] as const) {
      await key(letter, ['Control'])
      expect(marksOn(await json(), 'test'), label).toEqual([mark])
      expect(await pressed(label)).toBe('true')
      await key(letter, ['Control'])
      expect(marksOn(await json(), 'test'), label).toEqual([])
      expect(await pressed(label)).toBe('false')
    }
    for (const level of [1, 2, 3]) {
      await key(String(level), ['Control', 'Alt'])
      expect(blockWith(await json(), 'Shortcut')?.node.type).toBe('heading')
      expect(blockWith(await json(), 'Shortcut')?.node.attrs).toEqual({ level })
      expect(await pressed(`Heading ${level}`)).toBe('true')
    }
    await key('0', ['Control', 'Alt'])
    expect(blockWith(await json(), 'Shortcut')?.node.type).toBe('paragraph')
    expect(await pressed('Paragraph')).toBe('true')
    for (const [character, container, label] of [
      ['B', 'blockquote', 'Quote'],
      ['*', 'bullet_list', 'Bulleted list'],
      ['&', 'ordered_list', 'Numbered list'],
    ] as const) {
      await key(character, ['Control', 'Shift'])
      expect(blockWith(await json(), 'Shortcut')?.path.slice(1), label).toContain(container)
      expect(await pressed(label)).toBe('true')
      await key(character, ['Control', 'Shift'])
      expect(blockWith(await json(), 'Shortcut')?.path, label).toEqual(['doc'])
      expect(await pressed(label)).toBe('false')
    }
    await key('End')
    const before = await json()
    await page.type('!')
    await key('z', ['Control'])
    expect(await json()).toEqual(before)
    await key('Z', ['Control', 'Shift'])
    expect(blockWith(await json(), 'Shortcut')?.text).toBe('Shortcut test!')
  })

  it('MC-1.2: Enter, Tab and Shift-Tab in a list split, nest and lift, and the focus stays in the editor', async () => {
    await caretAfter('Tab nests, Shift-Tab lifts')
    await key('Enter')
    await page.type('Nested')
    expect(blockWith(await json(), 'Nested')?.path).toEqual(['doc', 'bullet_list', 'list_item'])
    await key('Tab')
    expect(await focused()).toBe('editor')
    expect(blockWith(await json(), 'Nested')?.path).toEqual([
      'doc',
      'bullet_list',
      'list_item',
      'bullet_list',
      'list_item',
    ])
    await key('Tab', ['Shift'])
    expect(await focused()).toBe('editor')
    expect(blockWith(await json(), 'Nested')?.path).toEqual(['doc', 'bullet_list', 'list_item'])
  })

  it('MC-1.2: the link panel opens from the toolbar, submits with Enter, cancels with its button and Escape; the focus comes back to the editor', async () => {
    await key('End', ['Control']) // out of the list: there, Shift-Tab lifts the item
    await page.type(' Zanzibar')
    for (const _ of 'Zanzibar') await key('ArrowLeft', ['Shift'])
    const openPanel = async () => {
      await key('Tab', ['Shift']) // the toolbar's tab stop
      await key('End')
      for (const _ of [1, 2, 3, 4]) await key('ArrowLeft')
      expect(await focused()).toBe('Link')
      await key('Enter')
      await page.waitFor("!document.getElementById('link-panel').hidden")
      expect(await focused()).toBe('Address')
    }
    await openPanel()
    await page.type('https://example.org/keys')
    await key('Enter')
    await page.waitFor("document.getElementById('link-panel').hidden")
    expect(await focused()).toBe('editor')
    expect(textNode(await json(), 'Zanzibar')?.marks).toEqual([
      { type: 'link', attrs: { href: 'https://example.org/keys', title: null } },
    ])

    const before = await json()
    await openPanel()
    await key('Tab') // Apply
    await key('Tab') // Remove link
    await key('Tab') // Cancel
    expect(await focused()).toBe('Cancel')
    await key('Enter')
    await page.waitFor("document.getElementById('link-panel').hidden")
    expect(await focused()).toBe('editor')
    await openPanel()
    await page.type('https://example.org/other')
    await key('Escape')
    await page.waitFor("document.getElementById('link-panel').hidden")
    expect(await focused()).toBe('editor')
    expect(await json()).toEqual(before)
  })
})

describe('MC-1: the AZERTY heading keys', () => {
  it.skip('MC-1 AZERTY: Ctrl-Alt-1 to Ctrl-Alt-3 on a French AZERTY layout — not checkable: CDP sends key events, not a keyboard layout; Chromium never maps them through the operating system’s AZERTY tables', () => {})

  it('MC-1 AZERTY (by key code): Ctrl+Alt with the keys an AZERTY layout reports on Digit1 to Digit3 (&, é, ") sets headings 1 to 3 in Chromium', async () => {
    await open()
    await caretAfter('Suggestions: the fake model')
    const level = async () => blockWith(await json(), 'Suggestions: the fake model')?.node
    for (const [character, digit, wanted] of [
      ['&', 1, 1],
      ['é', 2, 2],
      ['"', 3, 3],
    ] as const) {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await page.send('Input.dispatchKeyEvent', {
          type,
          key: character,
          code: `Digit${digit}`,
          windowsVirtualKeyCode: 48 + digit,
          modifiers: 1 | 2, // Alt and Control
        })
      }
      expect((await level())?.attrs, `Ctrl+Alt+${character}`).toEqual({ level: wanted })
    }
    expect(await focused()).toBe('editor')
  })
})

// ─── MC-1 step 3: compositions ────────────────────────────────────────────────────────────────

describe('MC-1.3: compositions through Chromium’s input-method path (CDP, not an operating-system IME)', () => {
  beforeAll(async () => {
    await open()
  })

  it('MC-1.3: ´ then é, and ^ then ê, in a paragraph give each composed character once', async () => {
    await caretAfter('Shift-Tab lifts') // only to focus; the paragraph is the last one
    await key('End', ['Control'])
    await page.type('Caf')
    await page.compose(['´', 'é'])
    await commit('é')
    await page.type(' for')
    await page.compose(['^', 'ê'])
    await commit('ê')
    const block = await until(
      'the paragraph',
      async () => lastBlock(await json()),
      (b) => b.text === 'Café forê',
    )
    expect(block.path).toEqual(['doc'])
    expect(block.node.type).toBe('paragraph')
    expect(
      await page.evaluate("document.querySelector('.belisama-editor > p:last-child').textContent"),
    ).toBe('Café forê')
  })

  it('MC-1.3: ´ then é in a heading, ^ then ê in a list item give each composed character once', async () => {
    await refocusEditor()
    await key('Home', ['Control'])
    await key('End')
    expect(await caretAtEndOf('.belisama-editor h1'), 'the caret at the end of the heading').toBe(
      true,
    )
    await page.compose(['´', 'é'])
    await commit('é')
    let block = await until(
      'the heading',
      async () => blockWith(await json(), 'belisama demo') as Block,
      (b) => b.text === 'belisama demoé',
    )
    expect(block.node.type).toBe('heading')
    await caretAfter('A list item')
    await page.compose(['^', 'ê'])
    await commit('ê')
    block = await until(
      'the list item',
      async () => blockWith(await json(), 'A list item') as Block,
      (b) => b.text === 'A list itemê',
    )
    expect(block.path).toEqual(['doc', 'bullet_list', 'list_item'])
    const text = allText(await json())
    expect(occurrences(text, 'é')).toBe(2) // Café and demoé
    expect(occurrences(text, 'ê')).toBe(2) // forê and itemê
  })

  it('MC-1.3: a composition in the slash-menu query gives the composed character once and filters as the typed character does', async () => {
    const options = () =>
      page.evaluate<string[]>(
        "[...document.querySelectorAll('.belisama-menu-option')].map((option) => option.textContent)",
      )
    await key('End', ['Control'])
    await key('Enter')
    await page.type('/')
    await page.waitFor("document.querySelectorAll('.belisama-menu-option').length > 0")
    await page.compose(['´', 'é'])
    await commit('é')
    const block = await until(
      'the query',
      async () => lastBlock(await json()),
      (b) => b.text === '/é',
    )
    expect(block.node.type).toBe('paragraph')
    expect(await page.evaluate("document.querySelector('.menu-panel') !== null")).toBe(true)
    const composed = await options()
    await key('Escape')
    await key('Backspace')
    await key('Backspace')
    await page.type('/é') // the same character, typed
    await page.waitFor("document.querySelector('.menu-panel') !== null")
    expect(await options()).toEqual(composed)
    await key('Escape')
    expect(lastBlock(await json()).text).toBe('/é')
  })

  it('MC-1.3: "Bold in 3 s" fired during a composition is queued; the composed text stays intact and bold applies after it (a real 3 s wait)', async () => {
    await key('Enter')
    await page.type('Then ')
    await pressButton('Bold in 3 s')
    expect(await textAt('.checks-status')).toBe('Bold in 3 s: start composing now.')
    expect(await focused()).toBe('editor')
    await page.compose(['^']) // a dead key pressed: the composition stays open
    await page.waitFor(
      "document.querySelector('.checks-status').textContent === 'toggleStrong: queued'",
      5000,
    )
    expect(lastBlock(await json()).text).not.toContain('ê')
    await page.compose(['^', 'ê'])
    await commit('ê')
    await page.waitFor(
      "document.querySelector('.checks-status').textContent === 'toggleStrong: done after the composition'",
    )
    expect(lastBlock(await json()).text).toBe('Then ê')
    expect(marksOn(await json(), 'Then ê')).toEqual([])
    expect(await attribute(toolbarButton('Bold'), 'aria-pressed')).toBe('true')
    await page.type('bold')
    const block = lastBlock(await json())
    expect(block.text).toBe('Then êbold')
    expect(marksOn(await json(), 'bold')).toEqual(['strong'])
  })
})

// ─── MC-1 step 4 and MC-5 part C: paste (the browser's native paste, not an office suite) ─────

describe('MC-1.4 and MC-5 C: native paste of office-like and hostile HTML', () => {
  beforeAll(async () => {
    await open()
  })

  /**
   * Chromium reports a Content-Security-Policy violation for each inline style or handler of
   * pasted markup, even parsed in an inert document (M4 report, as e2e/paste.e2e.ts): those
   * reports, and only those, are taken here; every other problem still fails the test, and the
   * editor's DOM is checked after each paste.
   */
  const INERT_PARSE =
    /^Content-Security-Policy: (script-src-attr|style-src-attr|style-src-elem) refused inline$/
  async function paste(html: string, text: string, part: string): Promise<Json> {
    await page.paste({ html, text })
    expect((await page.pasted()).at(-1)?.html).toContain(part)
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))')
    for (let index = page.errors.length - 1; index >= 0; index--) {
      if (INERT_PARSE.test(page.errors[index] ?? '')) page.errors.splice(index, 1)
    }
    const traces = await page.evaluate<string[]>(`(() => {
      const root = document.querySelector('.belisama-editor')
      const found = []
      for (const element of root.querySelectorAll('script, style, iframe, object, embed, svg, math, [id^="docs-"]'))
        found.push(element.tagName)
      for (const element of root.querySelectorAll('*')) {
        if (element.closest('.belisama-figure-view, .belisama-live')) continue
        for (const { name, value } of element.attributes) {
          if (/^on/i.test(name) || name === 'style') found.push(name)
          if (/^(href|src)$/i.test(name) && /^\\s*javascript:/i.test(value)) found.push(name + '=' + value)
        }
      }
      return found
    })()`)
    expect(traces).toEqual([])
    return json()
  }
  /** Google Docs' clipboard HTML: a normal-weight wrapper, and bold and italic as span styles. */
  const DOCS =
    '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Plain </span><span style="font-weight:700">heavy</span><span style="font-weight:400"> and </span><span style="font-style:italic;font-weight:400">slanted</span><span style="font-weight:400"> </span><a href="https://example.org/docs"><span style="font-weight:400">linked</span></a></p><ul><li dir="ltr"><p dir="ltr"><span>First item</span></p></li><li dir="ltr"><p dir="ltr"><span>Second item</span></p></li></ul></b>'
  const DOCS_TEXT = 'Plain heavy and slanted linked\nFirst item\nSecond item'

  it('MC-5 C1 (Google Docs markup): the wrapper makes nothing bold; the link and the list are kept', async () => {
    await caretAfter('Shift-Tab lifts')
    await key('End', ['Control'])
    const document = await paste(DOCS, DOCS_TEXT, 'docs-internal-guid-1')
    expect(allText(document)).toContain('Plain heavy and slanted linked\nFirst item\nSecond item')
    expect(marksOn(document, 'Plain ')).toEqual([])
    expect(marksOn(document, ' and ')).toEqual([])
    expect(marksOn(document, 'linked')).toEqual(['link'])
    expect(blockWith(document, 'First item')?.path).toEqual(['doc', 'bullet_list', 'list_item'])
    expect(blockWith(document, 'Second item')?.path).toEqual(['doc', 'bullet_list', 'list_item'])
  })

  // Found by this pre-check on 2026-12-02: under the demo's Content-Security-Policy (no inline
  // styles), Chromium keeps a pasted `style` attribute out of the CSSOM, so ProseMirror's style
  // rules never matched and Google Docs' bold and italic spans were lost; core now also reads them
  // from the attribute.
  it('MC-5 C1 (Google Docs markup): only the bold word is bold and the italic word is italic', async () => {
    await caretAfter('Shift-Tab lifts')
    await key('End', ['Control'])
    await key('Enter')
    const document = await paste(DOCS, DOCS_TEXT, 'font-weight:700')
    expect({ heavy: marksOn(document, 'heavy'), slanted: marksOn(document, 'slanted') }).toEqual({
      heavy: ['strong'],
      slanted: ['em'],
    })
  })

  it('MC-1.4 and MC-5 C2 (hostile HTML): no script, no handler; the javascript: link is removed and its text kept', async () => {
    await key('End', ['Control'])
    await key('Enter')
    const html =
      '<p>Unsafe <a href="javascript:alert(1)">trap</a> and <a href="https://example.org/ok" onclick="alert(2)">safe</a><script>alert(3)</script><img src="x" onerror="alert(4)"></p>'
    const document = await paste(html, 'Unsafe trap and safe', 'javascript:alert(1)')
    expect(allText(document)).toContain('Unsafe trap and safe')
    expect(marksOn(document, 'trap')).toEqual([])
    expect(marksOn(document, 'safe')).toEqual(['link'])
    expect(JSON.stringify(document)).not.toMatch(/javascript:|onclick|onerror|alert/)
  })
})

// ─── MC-3: the blocks ─────────────────────────────────────────────────────────────────────────

const SEA = 'A calm blue sea under a pale sky'
const dialogOpen = () => page.waitFor("document.querySelector('dialog.picker[open]') !== null")
const dialogClosed = () => page.waitFor("document.querySelector('dialog.picker') === null")
const figures = (document: Json) => {
  const found: Json[] = []
  const walk = (node: Json) => {
    if (node.type === 'figure') found.push(node)
    for (const child of node.content ?? []) walk(child)
  }
  walk(document)
  return found
}
const altOf = (document: Json, caption: string) =>
  figures(document).find((figure) => figure.content?.[0]?.text === caption)?.attrs

describe('MC-3 steps 1 and 2 by keyboard (1280 × 800)', () => {
  beforeAll(async () => {
    await open()
  })

  it('MC-3.1 (keyboard): /image and Enter open the picker; an arrow chooses a picture, Tab and Enter insert it; the focus comes back to the editor', async () => {
    await caretAfter('Shift-Tab lifts')
    await key('End', ['Control'])
    await page.type('/image')
    await key('Enter')
    await dialogOpen()
    expect(await page.evaluate("document.activeElement.closest('dialog.picker') !== null")).toBe(
      true,
    )
    expect(await page.evaluate("document.querySelector('dialog.picker h2').textContent")).toBe(
      'Choose a picture',
    )
    await page.press('ArrowDown') // the next radio: Forest
    await page.press('Tab')
    expect(await focused()).toBe('Insert')
    await page.press('Enter')
    await dialogClosed()
    const document = await until('the figure', json, (d) => tops(d).at(-1) === 'figure')
    expect(document.content?.at(-1)?.attrs).toMatchObject({
      alt: 'A green forest in morning light',
      credit: 'Demo picture',
    })
    expect(document.content?.at(-1)?.content).toEqual([{ type: 'text', text: 'Forest' }])
    await until('the focus', focused, (name) => name === 'editor')
  })

  it('MC-3.2 (keyboard): /gallery; Tab and Space choose more pictures; Insert makes a gallery of them', async () => {
    await caretAfter('Forest', 'last') // the caption of the figure just inserted
    await key('Enter')
    let document = await json()
    expect(tops(document).at(-1)).toBe('paragraph')
    await page.type('/gallery')
    await key('Enter')
    await dialogOpen()
    expect(await page.evaluate("document.querySelector('dialog.picker h2').textContent")).toBe(
      'Choose pictures',
    )
    await page.press('Tab')
    await page.press(' ') // Forest
    await page.press('Tab')
    await page.press(' ') // Dunes
    await page.press('Tab')
    expect(await focused()).toBe('Insert')
    await page.press('Enter')
    await dialogClosed()
    document = await until('the gallery', json, (d) => tops(d).at(-1) === 'gallery')
    expect(document.content?.at(-1)?.content?.map((figure) => figure.content?.[0]?.text)).toEqual([
      'Sea',
      'Forest',
      'Dunes',
    ])
    await until('the focus', focused, (name) => name === 'editor')
  })

  it('MC-3.1 (keyboard): Cancel in the picker inserts nothing and keeps /image', async () => {
    await key('End', ['Control'])
    await key('Enter')
    const before = await json()
    await page.type('/image')
    await key('Enter')
    await dialogOpen()
    await page.press('Escape')
    await dialogClosed()
    await until('the focus', focused, (name) => name === 'editor')
    expect(tops(await json())).toEqual(tops(before))
  })
})

describe('MC-3 steps 1 and 2 by tap (360 × 800 with touch)', () => {
  it('MC-3.1 (tap): tapping the Image option, a picture and Insert inserts it', async () => {
    await open(360, 800, { mobile: true, touch: true })
    await tapOn('.belisama-editor > p:last-child')
    await page.type('/ima')
    await page.waitFor("document.getElementById('article-option-image') !== null")
    await tapOn('#article-option-image')
    await dialogOpen()
    await page.tap('dialog.picker label.picker-option:nth-of-type(3)') // Dunes
    expect(await page.evaluate("document.querySelectorAll('dialog.picker input')[2].checked")).toBe(
      true,
    )
    await page.tap('dialog.picker button[value=insert]')
    await dialogClosed()
    const document = await until('the figure', json, (d) => tops(d).at(-1) === 'figure')
    expect(document.content?.at(-1)?.attrs).toMatchObject({ alt: 'Orange sand dunes at sunset' })
    const size = await noHorizontalScroll()
    expect(size.scrollWidth, JSON.stringify(size)).toBeLessThanOrEqual(size.clientWidth)
  })

  it('MC-3.2 (tap): tapping the Gallery option, one more picture and Insert makes a gallery', async () => {
    await open(360, 800, { mobile: true, touch: true })
    await tapOn('.belisama-editor > p:last-child')
    await page.type('/gal')
    await page.waitFor("document.getElementById('article-option-gallery') !== null")
    await tapOn('#article-option-gallery')
    await dialogOpen()
    await page.tap('dialog.picker label.picker-option:nth-of-type(2)') // Forest
    await page.tap('dialog.picker button[value=insert]')
    await dialogClosed()
    const document = await until('the gallery', json, (d) => tops(d).at(-1) === 'gallery')
    expect(document.content?.at(-1)?.content?.map((figure) => figure.content?.[0]?.text)).toEqual([
      'Sea',
      'Forest',
    ])
  })
})

describe('MC-3 steps 3 and 4: the figure’s fields and its caption', () => {
  beforeAll(async () => {
    await open()
  })
  const ALT_FIELD = '.belisama-figure-alt-field'
  const focusIs = (selector: string) =>
    page.waitFor(`document.activeElement?.matches(${JSON.stringify(selector)})`)

  it('MC-3.3: Tab from a caption reaches the alternative text; Enter commits it; Tab reaches the credit; Escape commits and returns to the caption’s end', async () => {
    await caretAfter('Sea')
    await key('Tab')
    await focusIs(ALT_FIELD)
    expect(await page.evaluate('document.activeElement.value')).toBe(SEA)
    await key('End')
    await page.type(' at noon')
    await key('Enter')
    expect(altOf(await json(), 'Sea')?.alt).toBe(`${SEA} at noon`)
    await focusIs(ALT_FIELD)
    await key('Tab')
    await focusIs('.belisama-figure-credit-field')
    await key('End')
    await page.type(' 2')
    await key('Escape')
    expect(await focused()).toBe('editor')
    expect(altOf(await json(), 'Sea')?.credit).toBe('Demo picture 2')
    await page.type('Z') // at the caption's end
    expect(figures(await json()).map((figure) => figure.content?.[0]?.text)).toContain('SeaZ')
    await key('Backspace')
  })

  it('MC-3.3: an emptied alternative text is refused: Enter restores it and a message says why', async () => {
    await caretAfter('Sea')
    await key('Tab')
    await focusIs(ALT_FIELD)
    const old = await page.evaluate<string>('document.activeElement.value')
    await key('End')
    for (const _ of old) await key('Backspace')
    expect(await page.evaluate('document.activeElement.value')).toBe('')
    expect(await page.evaluate("document.activeElement.getAttribute('aria-invalid')")).toBe('true')
    await key('Enter')
    expect(await page.evaluate('document.activeElement.value')).toBe(old)
    expect(await textAt('.belisama-figure-error')).toBe(
      'Describe the image: the alternative text cannot be empty.',
    )
    expect(altOf(await json(), 'Sea')?.alt).toBe(old)
    await key('Escape')
    expect(await focused()).toBe('editor')
  })

  it('MC-3.4: Enter in a caption makes a paragraph after the figure, and after the gallery for a figure in a gallery', async () => {
    await caretAfter('Sea')
    await key('Enter')
    let document = await json()
    const at = (document.content ?? []).findIndex((node) => node.type === 'figure')
    expect(document.content?.[at + 1]).toEqual({ type: 'paragraph' })
    await page.type('After the figure')
    document = await json()
    expect(document.content?.[at + 1]).toEqual({
      type: 'paragraph',
      content: [{ type: 'text', text: 'After the figure' }],
    })

    await caretAfter('Forest')
    await key('Enter')
    await page.type('After the gallery')
    document = await json()
    const gallery = (document.content ?? []).findIndex((node) => node.type === 'gallery')
    expect(document.content?.[gallery + 1]).toEqual({
      type: 'paragraph',
      content: [{ type: 'text', text: 'After the gallery' }],
    })
    expect(document.content?.[gallery]?.content).toHaveLength(2)
  })
})

// ─── MC-4: suggestions and dictation ──────────────────────────────────────────────────────────

const SUGGESTIONS = 'section[aria-labelledby=suggestions-title]'
const DICTATION = 'section[aria-labelledby=dictation-title]'
const held = () => textAt('#suggestions-held')
const current = () => textAt('.suggestion-item[aria-current=true] .suggestion-label')
const labels = () =>
  page.evaluate<string[]>(
    "[...document.querySelectorAll('.suggestion-item .suggestion-label')].map((label) => label.textContent)",
  )
const statusOf = (section: string) => textAt(`${section} .review-status`)

describe('MC-4 A: suggestions by keyboard', () => {
  beforeAll(async () => {
    await open()
  })

  it('MC-4 A1: Ask the fake model adds 4 suggestions, refuses 1, changes nothing, and gives the focus back', async () => {
    const before = await json()
    await pressButton('Ask the fake model')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (4)'",
    )
    expect(await statusOf(SUGGESTIONS)).toBe('Fake model: 4 suggestions added, 1 refused (anchor).')
    expect(await focused()).toBe('editor')
    expect(await json()).toEqual(before)
    expect(
      await page.evaluate(
        "document.querySelectorAll('.belisama-editor del, .belisama-editor ins, .belisama-editor [class*=suggestion]').length > 0",
      ),
    ).toBe(true)
  })

  it('MC-4 A2: Add hand-written suggestions (Space) adds 4 more; the label with markup is shown as text', async () => {
    await pressButton('Add hand-written suggestions', ' ')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (8)'",
    )
    expect(await focused()).toBe('editor')
    expect(await labels()).toContain(
      '<img src=x onerror=alert(1)> A label with markup, shown as text',
    )
    expect(
      await page.evaluate(
        `document.querySelector('${SUGGESTIONS}').querySelectorAll('img').length`,
      ),
    ).toBe(0)
  })

  it('MC-4 A3: Alt+Shift+PageDown visits each suggestion in list order and wraps; Alt+Shift+PageUp goes back', async () => {
    const count = (await labels()).length
    const index = () =>
      page.evaluate<number>(
        "[...document.querySelectorAll('.suggestion-item')].findIndex((item) => item.getAttribute('aria-current') === 'true')",
      )
    const visited: number[] = []
    for (let step = 0; step < count; step++) {
      await key('PageDown', ['Alt', 'Shift'])
      visited.push(await index())
    }
    const start = visited[0] as number
    expect(start).toBeGreaterThanOrEqual(0)
    expect(visited).toEqual(visited.map((_, step) => (start + step) % count))
    await key('PageDown', ['Alt', 'Shift'])
    expect(await index()).toBe(start) // wrapped
    await key('PageUp', ['Alt', 'Shift'])
    expect(await index()).toBe(visited.at(-1))
    expect(await focused()).toBe('editor')
  })

  it('MC-4 A4: Alt+Shift+Enter applies the current one; one Ctrl+Z restores the text and the suggestion does not come back', async () => {
    const before = await json()
    const label = await current()
    await key('Enter', ['Alt', 'Shift'])
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (7)'",
    )
    expect(await json()).not.toEqual(before)
    expect(await labels()).not.toContain(label)
    await key('z', ['Control'])
    await until('the undo', json, (document) => JSON.stringify(document) === JSON.stringify(before))
    expect(await held()).toBe('Held suggestions (7)')
    expect(await labels()).not.toContain(label)
  })

  it('MC-4 A5: Alt+Shift+Backspace ignores the current one without changing the document', async () => {
    const before = await json()
    await key('PageDown', ['Alt', 'Shift'])
    const label = await current()
    await key('Backspace', ['Alt', 'Shift'])
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (6)'",
    )
    expect(await json()).toEqual(before)
    expect(await labels()).not.toContain(label)
  })

  it('MC-4 A7: the Review buttons act (Enter, once Space) and give the focus back; Apply all is one Ctrl+Z; with nothing held they are unavailable', async () => {
    await key('PageDown', ['Alt', 'Shift'])
    const first = await current()
    await pressButton('Next')
    expect(await focused()).toBe('editor')
    const second = await current()
    expect(second).not.toBe(first)
    await pressButton('Previous', ' ')
    expect(await focused()).toBe('editor')
    expect(await current()).toBe(first)

    let before = await json()
    await pressButton('Apply current')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (5)'",
    )
    expect(await json()).not.toEqual(before)
    expect(await focused()).toBe('editor')

    before = await json()
    await key('PageDown', ['Alt', 'Shift'])
    await pressButton('Ignore current')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (4)'",
    )
    expect(await json()).toEqual(before)
    expect(await focused()).toBe('editor')

    await pressButton('Apply all')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (0)'",
    )
    expect(await json()).not.toEqual(before)
    expect(await focused()).toBe('editor')
    await key('z', ['Control'])
    await until(
      'one undo of Apply all',
      json,
      (document) => JSON.stringify(document) === JSON.stringify(before),
    )

    await pressButton('Ask the fake model')
    await page.waitFor("!/\\(0\\)/.test(document.getElementById('suggestions-held').textContent)")
    before = await json()
    await pressButton('Ignore all')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (0)'",
    )
    expect(await json()).toEqual(before)
    expect(await focused()).toBe('editor')
    const disabled = await page.evaluate<Record<string, string | null>>(
      `Object.fromEntries([...document.querySelectorAll('${SUGGESTIONS} [role=group][aria-label=Review] button')].map((button) => [button.textContent, button.getAttribute('aria-disabled')]))`,
    )
    expect(disabled).toEqual({
      Previous: 'true',
      Next: 'true',
      'Apply current': 'true',
      'Ignore current': 'true',
      'Apply all': 'true',
      'Ignore all': 'true',
    })
  })

  it("MC-4 A8: an item's Apply and Ignore are named with its label and act on that item only", async () => {
    await open() // a fresh page: the hand-written suggestions need the demo's own text
    await pressButton('Add hand-written suggestions')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (4)'",
    )
    const tree = await page.axTree()
    const names = tree
      .filter((node) => !node.ignored && node.role?.value === 'button')
      .map((node) => String(node.name?.value ?? ''))
    expect(names).toContain('Apply Heading level 2')
    expect(names).toContain('Ignore Emphasis on one word')
    const item = (label: string, action: string) =>
      `[...document.querySelectorAll('.suggestion-item')].find((item) => item.querySelector('.suggestion-label').textContent === ${JSON.stringify(label)}).querySelector('button[id$=-${action}]')`
    await page.evaluate(`${item('Heading level 2', 'apply')}.focus()`)
    await key('Enter')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (3)'",
    )
    expect(blockWith(await json(), 'belisama demo')?.node.attrs).toEqual({ level: 2 })
    expect(await labels()).toEqual(expect.not.arrayContaining(['Heading level 2']))
    expect(await focused()).toBe('editor')
    const before = await json()
    await page.evaluate(`${item('Emphasis on one word', 'ignore')}.focus()`)
    await key('Enter')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (2)'",
    )
    expect(await json()).toEqual(before)
    expect(await labels()).toHaveLength(2)
    expect(await focused()).toBe('editor')
  })

  it('MC-4 A6: a letter typed inside a pending suggestion makes it out of date (its Apply unavailable); Ctrl+Z makes it pending again', async () => {
    await open()
    await pressButton('Ask the fake model')
    await page.waitFor(
      "document.getElementById('suggestions-held').textContent === 'Held suggestions (4)'",
    )
    const row = (field: string) =>
      page.evaluate<string | null>(`(() => {
        const item = [...document.querySelectorAll('.suggestion-item')].find((one) => one.querySelector('del')?.textContent === 'a number of')
        return item ? ${field} : null
      })()`)
    expect(await row('item.dataset.state')).toBe('pending')
    await caretAfter('a num')
    await page.type('x')
    await page.waitFor(
      "[...document.querySelectorAll('.suggestion-item')].some((item) => item.dataset.state === 'stale')",
    )
    expect(await row('item.dataset.state')).toBe('stale')
    expect(await row("item.querySelector('.suggestion-state').textContent")).toContain(
      'out of date',
    )
    expect(
      await row("item.querySelector('button[id$=-apply]').getAttribute('aria-disabled')"),
    ).toBe('true')
    await key('z', ['Control'])
    await page.waitFor(
      "![...document.querySelectorAll('.suggestion-item')].some((item) => item.dataset.state === 'stale')",
    )
    expect(await row('item.dataset.state')).toBe('pending')
    expect(
      await row("item.querySelector('button[id$=-apply]').getAttribute('aria-disabled')"),
    ).toBe('false')
    expect(await held()).toBe('Held suggestions (4)')
  })
})

describe('MC-4 C: dictation', () => {
  beforeAll(async () => {
    await open()
  })
  const pressed = (name: string) =>
    page.evaluate<string | null>(
      `${buttonExpression(name, `document.querySelector('${DICTATION}')`)}?.getAttribute('aria-pressed') ?? null`,
    )
  const disabled = () =>
    page.evaluate<Record<string, string | null>>(
      `Object.fromEntries([...document.querySelectorAll('${DICTATION} button')].map((button) => [button.textContent, button.getAttribute('aria-disabled')]))`,
    )
  const within = `document.querySelector('${DICTATION}')`

  it('MC-4 C1 and C2: Dictate starts at the caret; Next word shows interim words without changing the document; Cancel removes them', async () => {
    await caretAfter('Shift-Tab lifts')
    await key('End', ['Control'])
    await page.type('Notes:')
    await pressButton('Dictate', 'Enter', within)
    expect(await statusOf(DICTATION)).toBe('Dictation started: phrases go where the caret is now.')
    expect(await pressed('Dictate')).toBe('true')
    expect(await focused()).toBe('editor')
    const before = await json()
    await pressButton('Next word', 'Enter', within)
    await pressButton('Next word', 'Enter', within)
    expect(await textAt('.belisama-dictation-interim')).toBe(' The exhibition')
    expect(await json()).toEqual(before)
    expect(await focused()).toBe('editor')
    await pressButton('Cancel', 'Enter', within)
    expect(await statusOf(DICTATION)).toBe('Interim words cancelled.')
    expect(await page.evaluate("document.querySelector('.belisama-dictation-interim')")).toBeNull()
    expect(await json()).toEqual(before)
  })

  it('MC-4 C3: Commit now inserts the phrase; Ctrl+Z removes a word typed after it, then the phrase as one step, and nothing typed before', async () => {
    await pressButton('Commit now', 'Enter', within)
    expect(await statusOf(DICTATION)).toBe('Dictated: The exhibition opens on Friday.')
    expect(lastBlock(await json()).text).toBe('Notes: The exhibition opens on Friday.')
    expect(await focused()).toBe('editor')
    await page.type(' Yes')
    await key('z', ['Control'])
    expect(lastBlock(await json()).text).toBe('Notes: The exhibition opens on Friday.')
    await key('z', ['Control'])
    expect(lastBlock(await json()).text).toBe('Notes:')
  })

  it('MC-4 C4: a phrase streamed during a composition waits for its end, then goes after the composed character, once (a real wait of about 3 s)', async () => {
    await pressButton('Stream a phrase', 'Enter', within)
    expect(await focused()).toBe('editor')
    expect(await pressed('Stream a phrase')).toBe('true')
    await page.compose(['^']) // the dead key, pending
    await page.waitFor(
      `document.querySelector('${DICTATION} .review-status').textContent === 'The dictated phrase waits for the composition to end.'`,
      8000,
    )
    expect(lastBlock(await json()).text).not.toContain('Entry')
    await page.compose(['^', 'ê'])
    await commit('ê')
    await page.waitFor(
      `document.querySelector('${DICTATION} .review-status').textContent === 'The dictated phrase is inserted.'`,
    )
    expect(await textAt('.checks-status')).toBe('dictationCommit: done after the composition')
    const text = lastBlock(await json()).text
    expect(text).toBe('Notes:ê Entry is free for everyone.')
    expect(await pressed('Stream a phrase')).toBe('false')
  })

  it('MC-4 C6: Dictate again ends the dictation; the other controls become unavailable', async () => {
    await pressButton('Dictate', 'Enter', within)
    expect(await statusOf(DICTATION)).toBe('Dictation ended.')
    expect(await pressed('Dictate')).toBe('false')
    expect(await disabled()).toEqual({
      Dictate: 'false',
      'Stream a phrase': 'true',
      'Next word': 'true',
      'Commit now': 'true',
      Cancel: 'true',
    })
    expect(await focused()).toBe('editor')
  })
})

// ─── MC-5 part A and MC-1 step 5: structure for a screen reader ───────────────────────────────

describe('MC-5 A and MC-1.5: the accessibility tree (structure only, not speech)', () => {
  beforeAll(async () => {
    await open()
  })
  const role = (node: AXNode) => String(node.role?.value ?? '')
  const name = (node: AXNode) => String(node.name?.value ?? '')
  const property = (node: AXNode, key: string) =>
    node.properties?.find((candidate) => candidate.name === key)?.value.value

  it('MC-5 A1: every focusable element has a name; the toolbar buttons expose their pressed state; the editor is a multi-line textbox named Article body', async () => {
    const nodes = (await page.axTree()).filter((node) => !node.ignored)
    const unnamed = nodes.filter(
      (node) =>
        property(node, 'focusable') === true &&
        role(node) !== 'RootWebArea' &&
        name(node).trim() === '',
    )
    expect(unnamed.map((node) => `${role(node)}#${node.backendDOMNodeId}`)).toEqual([])
    const editors = nodes.filter(
      (node) => role(node) === 'textbox' && name(node) === 'Article body',
    )
    expect(editors).toHaveLength(1)
    expect(property(editors[0] as AXNode, 'multiline')).toBe(true)
    expect(property(editors[0] as AXNode, 'editable')).toBe('richtext')
    const toggles = [
      'Paragraph',
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Bold',
      'Italic',
      'Inline code',
      'Quote',
      'Bulleted list',
      'Numbered list',
    ]
    for (const label of toggles) {
      const button = nodes.find(
        (node) => name(node) === label && ['button', 'ToggleButton'].includes(role(node)),
      )
      expect(button, label).toBeDefined()
      expect(['true', 'false'], label).toContain(String(property(button as AXNode, 'pressed')))
    }
    const toolbar = nodes.filter((node) => role(node) === 'toolbar')
    expect(toolbar.map(name)).toEqual(['Formatting'])
    expect(nodes.filter((node) => role(node) === 'group').map(name)).toEqual(
      expect.arrayContaining([
        'History',
        'Text style',
        'Formatting',
        'Blocks',
        'Sources',
        'Review',
        'Dictation',
      ]),
    )
    expect(nodes.some((node) => role(node) === 'image' && name(node) === SEA)).toBe(true)
    expect(nodes.some((node) => name(node) === 'Image gallery')).toBe(true)
  })

  it('MC-5 A1: Tab from the top to the end of the page reaches only visible, named controls and never the body before the end', async () => {
    const path: { name: string; visible: boolean }[] = []
    for (let step = 0; step < 80; step++) {
      await page.press('Tab')
      const now = await page.evaluate<{ name: string; visible: boolean } | null>(`(() => {
        const element = document.activeElement
        if (!element || element === document.body) return null
        const box = element.getBoundingClientRect()
        const name = element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.textContent
        return { name: (name ?? '').trim().slice(0, 40), visible: box.width > 0 && box.height > 0 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) }
      })()`)
      if (now === null) break
      path.push(now)
    }
    expect(path.length).toBeGreaterThan(10)
    expect(path.length).toBeLessThan(80)
    expect(path.filter((stop) => !stop.visible || stop.name === '')).toEqual([])
    expect(path.map((stop) => stop.name)).toEqual(
      expect.arrayContaining([
        'Brand',
        'Colour scheme',
        'Undo',
        'Ask the fake model',
        'Dictate',
        'Bold in 3 s',
        'JSON',
      ]),
    )
    console.info(
      `MC-5 A1 tab order (${path.length} stops): ${path.map((stop) => stop.name).join(' → ')}`,
    )
  })

  it('MC-5 A1: a focused button keeps its name: the shortcut tooltip is not added to it', async () => {
    // Found with Orca on 2026-12-02 (20:22): the tooltip, generated content shown on
    // :focus-visible, joined the name of buttons named by their text ("Previous Previous
    // (Alt-Shift-ArrowUp)").
    await page.evaluate(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add hand-written suggestions').focus()`,
    )
    await page.press('Tab')
    expect(await page.evaluate('document.activeElement.textContent.trim()')).toBe('Previous')
    expect(await page.evaluate("document.activeElement.matches(':focus-visible')")).toBe(true)
    const nodes = (await page.axTree()).filter((node) => !node.ignored)
    const previous = nodes.filter(
      (node) => role(node) === 'button' && name(node).startsWith('Previous'),
    )
    expect(previous.map(name)).toEqual(['Previous'])
    await page.evaluate('document.activeElement.blur()')
  })

  it("MC-4 B: no key of the demo is one of the screen readers' own commands", async () => {
    // Found with Orca on 2026-12-02 (21:21), with real key presses: Orca takes Alt+Shift with
    // the arrows, Home and End for its table navigation, in browse and focus mode alike, and
    // says "Not in a table"; the page never sees them. NVDA and JAWS take Ctrl+Alt with the
    // arrows for theirs.
    const shortcuts = await page.evaluate<string[]>(
      "[...document.querySelectorAll('[aria-keyshortcuts]')].map((e) => e.getAttribute('aria-keyshortcuts'))",
    )
    const taken = /^(Alt\+Shift|Control\+Alt)\+(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End)$/
    expect(shortcuts.length).toBeGreaterThan(0)
    expect(shortcuts.filter((keys) => taken.test(keys))).toEqual([])
    const hint = await page.evaluate<string>("document.querySelector('.review-keys').textContent")
    expect(hint).not.toMatch(/[↑↓]/)
  })
})

// ─── M6-T16: the block handle, its actions menu, the selection toolbar and dropped files ──────

/** A 1 × 1 PNG, as a pasted file carries it. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** The index of the first top-level block whose text holds `value`. */
const topIndex = (document: Json, value: string) =>
  (document.content ?? []).findIndex((node) =>
    allText({ type: 'doc', content: [node] }).includes(value),
  )

/** A left click at a point of the viewport, with the mouse. */
async function click(at: { x: number; y: number }): Promise<void> {
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 })
}

/** The centre of the top-level block whose text holds `value`, scrolled into view. */
const blockCentre = (value: string) =>
  page.evaluate<{ x: number; y: number }>(`(() => {
    const block = [...document.querySelector('.belisama-editor').children].find((child) => child.textContent.includes(${JSON.stringify(value)}))
    block.scrollIntoView({ block: 'center' })
    const box = block.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })()`)

/** The focused menu item's role and label (its shown key left out). */
const activeItem = () =>
  page.evaluate<string>(
    "document.activeElement.getAttribute('role') + ': ' + document.activeElement.querySelector('span')?.textContent",
  )

describe('M6-T16: block actions in the demo (1280 × 800)', () => {
  beforeAll(async () => {
    await open()
  })

  it('keyboard: Shift+F10 opens the actions menu named by the handle, on Move up; ArrowDown and Enter move the block down; the focus comes back to the editor', async () => {
    const before = topIndex(await json(), 'A long address')
    await caretAfter('A long address')
    await key('F10', ['Shift'])
    await page.waitFor("!document.querySelector('.block-menu').hidden")
    await until('the active item', activeItem, (item) => item === 'menuitem: Move up')
    const handleId = await attribute('.block-handle', 'id')
    expect(await attribute('.block-menu', 'role')).toBe('menu')
    expect(await attribute('.block-menu', 'aria-labelledby')).toBe(handleId)
    await until(
      'aria-expanded',
      () => attribute('.block-handle', 'aria-expanded'),
      (v) => v === 'true',
    )
    expect(await attribute('.block-handle', 'aria-label')).toBe(
      `Block ${before + 1} of ${tops(await json()).length}: actions`,
    )
    await key('ArrowDown')
    await until('the active item', activeItem, (item) => item === 'menuitem: Move down')
    await key('Enter')
    expect(topIndex(await json(), 'A long address')).toBe(before + 1)
    expect(await focused()).toBe('editor')
    expect(await page.evaluate("document.querySelector('.block-menu').hidden")).toBe(true)
    await until(
      'aria-expanded',
      () => attribute('.block-handle', 'aria-expanded'),
      (v) => v === 'false',
    )
    await key('z', ['Control'])
    expect(topIndex(await json(), 'A long address')).toBe(before)
  })

  it('pointer: a click on the handle beside a block opens its menu; a click on Duplicate copies the block; Escape closes the menu', async () => {
    await page.hover(await blockCentre('belisama demo'))
    await until(
      'the handle',
      () => attribute('.block-handle', 'aria-label'),
      (v) => /^Block 1 of \d+: actions$/.test(String(v)),
    )
    const box = await page.evaluate<{ width: number; height: number }>(
      "(({ width, height }) => ({ width, height }))(document.querySelector('.block-handle').getBoundingClientRect())",
    )
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await click(await page.centre('.block-handle'))
    await until('the active item', activeItem, (item) => item === 'menuitem: Move up')
    await click(await page.centre('.block-menu [id$="-duplicate"]'))
    expect(tops(await json()).slice(0, 2)).toEqual(['heading', 'heading'])
    expect(await focused()).toBe('editor')
    await key('z', ['Control'])
    expect(tops(await json()).slice(0, 2)).toEqual(['heading', 'paragraph'])
    await click(await page.centre('.block-handle'))
    await until('the active item', activeItem, (item) => item === 'menuitem: Move up')
    await key('Escape')
    expect(await page.evaluate("document.querySelector('.block-menu').hidden")).toBe(true)
    expect(await focused()).toBe('editor')
  })

  it('pointer: a drag from the handle moves the block to where it is dropped, as one undo step', async () => {
    await page.hover(await blockCentre('belisama demo'))
    await until(
      'the handle',
      () => attribute('.block-handle', 'aria-label'),
      (v) => /^Block 1 of \d+: actions$/.test(String(v)),
    )
    const data = await page.startDrag(await page.centre('.block-handle'))
    const below = await page.evaluate<{ x: number; y: number }>(`(() => {
      const box = document.querySelector('.belisama-editor').children[2].getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.bottom - 2 }
    })()`)
    await page.dragOver(below, data)
    await page.drop(below, data)
    expect(tops(await json()).slice(0, 3)).toEqual(['paragraph', 'paragraph', 'heading'])
    await until('the focus back in the editor', focused, (name) => name === 'editor')
    await key('z', ['Control'])
    expect(tops(await json())[0]).toBe('heading')
  })

  it('M6-T19-5: hovering or focusing the handle outlines the block it moves, dashed; leaving or blurring it removes the outline', async () => {
    const targeted = () =>
      page.evaluate<string>(
        "[...document.querySelector('.belisama-editor').children].flatMap((child, index) => child.classList.contains('belisama-block-targeted') ? [index] : []).join()",
      )
    await page.hover(await blockCentre('belisama demo'))
    await until(
      'the handle',
      () => attribute('.block-handle', 'aria-label'),
      (v) => /^Block 1 of \d+: actions$/.test(String(v)),
    )
    expect(await targeted()).toBe('')
    await page.hover(await page.centre('.block-handle'))
    await until('the outline on hover', targeted, (v) => v === '0')
    expect(
      await page.evaluate<string>(
        "(({ outlineStyle, outlineWidth }) => outlineStyle + ' ' + outlineWidth)(getComputedStyle(document.querySelector('.belisama-block-targeted')))",
      ),
    ).toBe('dashed 2px')
    await page.hover(await blockCentre('belisama demo'))
    await until('no outline after leaving', targeted, (v) => v === '')
    await page.evaluate("document.querySelector('.block-handle').focus()")
    await until('the outline on focus', targeted, (v) => v === '0')
    await page.evaluate("document.querySelector('.block-handle').blur()")
    await until('no outline after blur', targeted, (v) => v === '')
    expect(page.errors).toEqual([])
  })

  it('the selection toolbar shows over a selection with its marks pressed, and hides when the focus leaves the editor', async () => {
    await caretAfter('Bold')
    for (let step = 0; step < 4; step++) await key('ArrowLeft', ['Shift'])
    await page.waitFor("!document.querySelector('.selection-toolbar').hidden")
    expect(await attribute('.selection-toolbar button[aria-label="Bold"]', 'aria-pressed')).toBe(
      'true',
    )
    expect(await attribute('.selection-toolbar button[aria-label="Italic"]', 'aria-pressed')).toBe(
      'false',
    )
    await key('Tab')
    expect(await page.evaluate("document.querySelector('.selection-toolbar').hidden")).toBe(true)
  })

  it('a picture pasted as a file becomes a figure whose source is its own bytes, read in the page; no request leaves it', async () => {
    await caretAfter('— A familiar saying')
    await page.paste({ png: PNG })
    const added = await until(
      'the pasted figure',
      async () =>
        (await json()).content?.find((node) =>
          String(node.attrs?.alt).startsWith('A picture from the file'),
        ),
      (node) => node !== undefined,
    )
    expect(String(added?.attrs?.src)).toMatch(/^data:image\/png;base64,/)
    expect(added?.attrs?.width).toBe(1)
    expect(page.foreign).toEqual([])
    expect(page.errors).toEqual([])
  })
})

describe('M6-T16: block actions in the demo by touch (360 × 800)', () => {
  it('touch: a tap on the handle opens the menu on the caret’s block; a tap on Move down moves it', async () => {
    await open(360, 800, { mobile: true, touch: true })
    const before = topIndex(await json(), 'A long address')
    await caretAfter('A long address')
    await until(
      'the handle',
      () => attribute('.block-handle', 'aria-label'),
      (v) => v?.startsWith(`Block ${before + 1} of `) === true,
    )
    await tapOn('.block-handle')
    await until('the active item', activeItem, (item) => item === 'menuitem: Move up')
    await tapOn('.block-menu [id$="-moveDown"]')
    expect(topIndex(await json(), 'A long address')).toBe(before + 1)
    expect(await page.evaluate("document.querySelector('.block-menu').hidden")).toBe(true)
    const { scrollWidth, clientWidth } = await noHorizontalScroll()
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  })
})

// ─── M6-T28: lot 3's blocks in the demo ───────────────────────────────────────────────────────

/** Text of one text node of the code block (the highlighter splits it around its tokens). */
const CODE = 'greet = (name'
/** The code block's language, the tasks' states and the alignments of the table's header row. */
const lot3 = (document: Json) => {
  const nodes: Json[] = []
  const walk = (node: Json) => {
    nodes.push(node)
    for (const child of node.content ?? []) walk(child)
  }
  walk(document)
  return {
    languages: nodes
      .filter((node) => node.type === 'code_block')
      .map((node) => node.attrs?.language),
    tasks: nodes
      .filter((node) => node.type === 'list_item')
      .map((node) => node.attrs?.checked ?? null),
    aligns: nodes
      .filter((node) => node.type === 'table_header')
      .map((node) => node.attrs?.align ?? null),
  }
}
/** The text of the table cell holding the selection's anchor, or `null` outside a cell. */
const cellText = () =>
  page.evaluate<string | null>(
    "getSelection().anchorNode?.parentElement?.closest('th, td')?.textContent ?? null",
  )
/** The text and class of each highlighted span in the editor's code blocks. */
const highlighted = () =>
  page.evaluate<string[][]>(
    "[...document.querySelectorAll('.belisama-editor pre.belisama-code [class^=tok-]')].map((span) => [span.textContent, span.className])",
  )

describe('M6-T28: code block, task list and table in the demo (1280 × 800)', () => {
  beforeAll(async () => {
    await open()
  })

  it('M6-T28-1: the demo shows a code block with its language, a list mixing tasks and plain items, and an aligned table; the outputs hold them; no console problem', async () => {
    const { languages, tasks, aligns } = lot3(await json())
    expect(languages).toEqual(['ts'])
    expect(tasks.filter((state) => state !== null)).toEqual([true, false])
    expect(tasks.filter((state) => state === null).length).toBeGreaterThan(0)
    expect(aligns).toEqual(['left', 'center', 'right'])
    expect(await attribute('.belisama-editor .belisama-code-view', 'role')).toBe('group')
    expect(await attribute('.belisama-editor .belisama-code-view', 'aria-label')).toBe('Code, ts')
    expect(
      await page.evaluate<number>(
        "document.querySelectorAll('.belisama-editor ul > li[data-checked] input[type=checkbox]').length",
      ),
    ).toBe(2)
    expect(await attribute('.belisama-editor .belisama-table th:last-child', 'data-align')).toBe(
      'right',
    )
    const markdown = await panel('Markdown')
    expect(markdown).toContain('```ts\n// Greets')
    expect(markdown).toMatch(/^\* \[x\] /m)
    expect(markdown).toMatch(/^\| :-- \| :-: \| --: \|$/m)
    const html = await panel('HTML')
    expect(html).toMatch(/<pre [^>]*data-language="ts"/)
    expect(html).toContain('<li data-checked="true">')
    expect(html).toContain('<th scope="col" data-align="right">')
    expect(page.foreign).toEqual([])
    expect(page.errors).toEqual([])
  })

  it('M6-T28-2: the fake highlighter colours the code block through codeHighlight, and a line typed in it is highlighted too', async () => {
    const spans = await highlighted()
    expect(spans).toContainEqual(['const', 'tok-keyword'])
    expect(spans).toContainEqual(['// Greets someone', 'tok-comment'])
    expect(spans.some(([, name]) => name === 'tok-string')).toBe(true)
    const keyword = await page.evaluate<string>(
      "getComputedStyle(document.querySelector('.belisama-editor .tok-keyword')).color",
    )
    const text = await page.evaluate<string>(
      "getComputedStyle(document.querySelector('.belisama-editor pre.belisama-code')).color",
    )
    expect(keyword).not.toBe(text)
    await caretAfter(' greet', 'last')
    await key('Enter')
    await page.type('let shown = 1')
    await until('the typed keyword highlighted', highlighted, (now) =>
      now.some(([value, name]) => value === 'let' && name === 'tok-keyword'),
    )
    expect(lot3(await json()).languages).toEqual(['ts'])
    for (let step = 0; step < 2; step++) await key('z', ['Control'])
    expect(allText(await json())).not.toContain('let shown')
    expect(page.errors).toEqual([])
  })

  it('M6-T28-3: the language field shows in a code block; Shift-Tab reaches it, Enter sets the language and renames the group, the focus comes back', async () => {
    await caretAfter('Plain items')
    expect(await page.evaluate('document.querySelector("#code-language").hidden')).toBe(true)
    await caretAfter(CODE)
    await page.waitFor('!document.querySelector("#code-language").hidden')
    expect(await page.evaluate('document.querySelector("#code-language-input").value')).toBe('ts')
    await key('Tab', ['Shift'])
    expect(await focused()).toBe('Code language')
    await page.evaluate('document.querySelector("#code-language-input").select()')
    await page.type('js')
    await key('Enter')
    expect(lot3(await json()).languages).toEqual(['js'])
    expect(await attribute('.belisama-editor .belisama-code-view', 'aria-label')).toBe('Code, js')
    expect(await focused()).toBe('editor')
    await key('z', ['Control'])
    expect(lot3(await json()).languages).toEqual(['ts'])
  })

  it('M6-T28-4: a click on a task’s checkbox toggles it as one undo step; the caret stays where it was', async () => {
    await caretAfter('Plain items')
    const before = lot3(await json()).tasks
    expect(await attribute('.belisama-editor li[data-checked="false"] input', 'aria-label')).toBe(
      'Done: Check it by keyboard',
    )
    const box = '.belisama-editor li[data-checked="false"] input'
    await page.evaluate(`document.querySelector('${box}').scrollIntoView({ block: 'center' })`)
    await click(await page.centre(box))
    await until(
      'the task checked',
      async () => lot3(await json()).tasks,
      (tasks) => tasks.filter((state) => state === true).length === 2,
    )
    expect(
      await page.evaluate(
        'document.querySelector(".belisama-editor li[data-checked] input:not(:checked)")',
      ),
    ).toBe(null)
    await caretAfter('Plain items')
    await key('z', ['Control'])
    expect(lot3(await json()).tasks).toEqual(before)
    expect(page.errors).toEqual([])
  })

  it('M6-T28-5: Tab and Shift-Tab move between the table’s cells; the focus stays in the editor', async () => {
    await caretAfter('Block')
    expect(await cellText()).toBe('Block')
    await key('Tab')
    expect(await cellText()).toBe('Entry')
    await key('Tab')
    expect(await cellText()).toBe('In this page')
    await key('Tab', ['Shift'])
    expect(await cellText()).toBe('Entry')
    expect(await focused()).toBe('editor')
    expect(lot3(await json()).aligns).toEqual(['left', 'center', 'right'])
  })
})

describe('M6-T28: code block and table at 320 × 640 with touch', () => {
  it('M6-T28-6: the page never scrolls sideways; code lines wrap and the table scrolls in its own wrapper', async () => {
    await open(320, 640, { mobile: true, touch: true })
    const { scrollWidth, clientWidth } = await noHorizontalScroll()
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
    const code = await page.evaluate<{ scroll: number; client: number; wrap: string }>(`(() => {
      const pre = document.querySelector('.belisama-editor pre.belisama-code')
      return { scroll: pre.scrollWidth, client: pre.clientWidth, wrap: getComputedStyle(pre).whiteSpace }
    })()`)
    expect(code.wrap).toBe('pre-wrap')
    expect(code.scroll).toBeLessThanOrEqual(code.client)
    const table = await page.evaluate<{ overflow: string; right: number }>(`(() => {
      const wrapper = document.querySelector('.belisama-editor .belisama-table')
      return { overflow: getComputedStyle(wrapper).overflowX, right: wrapper.getBoundingClientRect().right }
    })()`)
    expect(table.overflow).toBe('auto')
    expect(table.right).toBeLessThanOrEqual(320)
    expect(page.errors).toEqual([])
  })
})

// ─── belisama-i43: the demo's outputs and sample pictures, lightened ──────────────────────────

describe('belisama-i43: output panels built while open, and light sample pictures', () => {
  type PanelState = { open: boolean; busy: boolean; length: number }
  const panels = () =>
    page.evaluate<
      PanelState[]
    >(`[...document.querySelectorAll('.outputs details')].map((details) => {
      const pre = details.querySelector('pre')
      return { open: details.open, busy: pre.getAttribute('aria-busy') === 'true', length: pre.textContent.length }
    })`)
  const unbuilt: PanelState = { open: false, busy: true, length: 0 }

  it('belisama-i43-6: no panel is built at load; the JSON panel is built when opened and follows the typing; a closed panel stays unbuilt', async () => {
    await open()
    expect(await panels()).toEqual([unbuilt, unbuilt, unbuilt])
    expect(allText(await json())).toContain('belisama demo\n')
    await caretAfter('A quote.')
    await page.type(' Typed')
    expect(blockWith(await json(), 'A quote. Typed')?.path.at(-1)).toBe('blockquote')
    const [shown, ...closed] = await panels()
    expect(shown).toMatchObject({ open: true, busy: false })
    expect(closed).toEqual([unbuilt, unbuilt])
    expect(await panel('Markdown')).toContain('> A quote. Typed')
    expect(page.errors).toEqual([])
  })

  it('belisama-i43-7: the three sample pictures are 480 × 300 JPEG data: URLs of under 20 kB each, shown in the figure and the gallery', async () => {
    const figures: Json[] = []
    const walk = (node: Json) => {
      if (node.type === 'figure') figures.push(node)
      for (const child of node.content ?? []) walk(child)
    }
    walk(await json())
    expect(figures.map((figure) => blockWith(figure, '')?.text)).toEqual(['Sea', 'Forest', 'Dunes'])
    console.info(
      `belisama-i43 picture sizes: ${figures.map(({ attrs }) => String(attrs?.src).length).join(', ')} characters`,
    )
    for (const { attrs } of figures) {
      expect(String(attrs?.src)).toMatch(/^data:image\/jpeg;base64,/)
      expect(String(attrs?.src).length).toBeLessThan(20_000)
      expect([attrs?.width, attrs?.height]).toEqual([480, 300])
    }
    const decoded = await page.evaluate<number[][]>(
      "Promise.all([...document.querySelectorAll('.belisama-editor img')].map((img) => img.decode().then(() => [img.naturalWidth, img.naturalHeight])))",
    )
    expect(decoded).toEqual([
      [480, 300],
      [480, 300],
      [480, 300],
    ])
  })
})

describe('demo: Markdown on demand (maintainer, 2026-12-04 15:40, option A)', () => {
  /** The scripts of dist/demo/ whose source map holds markdown-it: the Markdown output's code. */
  const markdownChunks = () =>
    readdirSync(ROOT)
      .filter((file) => file.endsWith('.js'))
      .filter((file) => {
        const map = JSON.parse(readFileSync(join(ROOT, `${file}.map`), 'utf8')) as {
          sources: string[]
        }
        return map.sources.some((source) => source.includes('/markdown-it/'))
      })
  /** The scripts the page has requested so far, by file name. */
  const scripts = () =>
    page.evaluate<string[]>(
      "performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname.split('/').pop()).filter((name) => name.endsWith('.js'))",
    )
  /**
   * Arms a probe on the Markdown panel (what the live region says, and each state of the panel),
   * then clicks its summary as a person does.
   */
  async function openMarkdown(): Promise<void> {
    await page.evaluate(`(() => {
      const details = document.querySelectorAll('.outputs details')[${PANELS.Markdown}]
      details.scrollIntoView({ block: 'center' })
      const pre = details.querySelector('pre')
      const region = document.querySelector('.belisama-live')
      const probe = { said: [], states: [], clicked: undefined, shown: undefined }
      window.__markdown = probe
      details.addEventListener('click', (event) => { probe.clicked = event.timeStamp }, { capture: true, once: true })
      new MutationObserver(() => probe.said.push(region.textContent))
        .observe(region, { childList: true, characterData: true, subtree: true })
      new MutationObserver(() => {
        const busy = pre.getAttribute('aria-busy') === 'true'
        probe.states.push({ busy, text: pre.textContent.slice(0, 80) })
        if (!busy && pre.textContent !== '' && probe.shown === undefined) probe.shown = performance.now()
      }).observe(pre, { attributes: true, childList: true, characterData: true, subtree: true })
    })()`)
    await page.click(await page.centre('.outputs details:nth-of-type(2) summary'))
  }
  type Probe = {
    said: string[]
    states: { busy: boolean; text: string }[]
    clicked: number
    shown: number | undefined
  }
  const probe = () => page.evaluate<Probe>('window.__markdown')
  const shownText = () =>
    until(
      'the Markdown panel to show its content',
      () =>
        page.evaluate<string | null>(`(() => {
          const pre = document.querySelectorAll('.outputs pre')[${PANELS.Markdown}]
          return window.__markdown.shown === undefined ? null : pre.textContent
        })()`),
      (value) => value !== null,
    )

  it('demo-lazy-md-5: the Markdown code is a chunk of its own, requested neither at start-up nor by the JSON and HTML panels', async () => {
    const chunks = markdownChunks()
    expect(chunks).toHaveLength(1)
    expect(chunks).not.toContain('demo.js')
    await open()
    const atStart = await scripts()
    expect(atStart).toContain('demo.js')
    expect(atStart).not.toContain(chunks[0])
    await panel('JSON')
    await panel('HTML')
    expect(await scripts()).not.toContain(chunks[0])
    expect(page.errors).toEqual([])
  })

  it('demo-lazy-md-6: opening the Markdown panel requests the chunk, says politely that it loads, keeps the focus, then shows the Markdown of before', async () => {
    const [chunk] = markdownChunks()
    await open()
    await openMarkdown()
    const markdown = await shownText()
    expect(await scripts()).toContain(chunk)
    const { said, states, clicked, shown } = await probe()
    console.info(
      `demo-lazy-md: Markdown panel, click to content: ${((shown ?? clicked) - clicked).toFixed(1)} ms`,
    )
    expect(said).toContain('Loading the Markdown output…')
    expect(
      await page.evaluate<string>(
        "document.querySelector('.belisama-live').getAttribute('aria-live')",
      ),
    ).toBe('polite')
    expect(states[0]).toEqual({ busy: true, text: 'Loading the Markdown output…' })
    expect(await focused()).toBe('Markdown')
    // Byte for byte the output of before (recorded from main at 21273fc), each sample picture's
    // data: URL being the one of the document (its JPEG bytes depend on the browser's encoder).
    const sources = (JSON.parse(await panel('JSON')) as Json).content
      ?.flatMap((node) => (node.type === 'gallery' ? (node.content ?? []) : [node]))
      .filter((node) => node.type === 'figure')
      .map((node) => String(node.attrs?.src))
    expect(sources).toHaveLength(3)
    const expected = MARKDOWN_BEFORE.split('{{picture}}')
      .map((part, index) => part + (sources?.[index] ?? ''))
      .join('')
    expect(markdown).toBe(expected)
    expect(page.errors).toEqual([])
  })

  it('demo-lazy-md-7: if the chunk cannot load, the panel says so instead of throwing, and the focus stays on its summary', async () => {
    const [chunk] = markdownChunks()
    await open()
    await page.send('Network.enable')
    await page.send('Network.setBlockedURLs', { urls: [`*/${chunk}`] })
    try {
      await openMarkdown()
      expect(await shownText()).toBe('The Markdown output could not be loaded.')
    } finally {
      await page.send('Network.setBlockedURLs', { urls: [] })
      await page.send('Network.disable')
    }
    const { said } = await probe()
    expect(said.at(-1)).toContain('The Markdown output could not be loaded.')
    expect(await focused()).toBe('Markdown')
    expect(page.errors).toEqual([])
  })
})

/** The Markdown panel of the sample document on main at 21273fc, a picture's URL as `{{picture}}`. */
const MARKDOWN_BEFORE = [
  '# belisama demo',
  '',
  'Type `/` at the start of a line or after a space to open the insert menu. **Bold**, *emphasis* and `inline code` have their usual shortcuts.',
  '',
  'A long address: <https://example.org/a/very/long/address/that/must/wrap/on/a/narrow/screen/without/scrolling/sideways?with=a&long=query&string=included>',
  '',
  '* A list item',
  '* Tab nests, Shift-Tab lifts',
  '',
  '> A quote.',
  '',
  'Suggestions: the fake model utilises plain rules in order to find a number of wordy phrases and a repeated repeated word. Ask it from the Suggestions panel.',
  '',
  '```belisama:test_block',
  '{"attrs":{"title":"The test block","tone":"plain"}}',
  '```',
  '',
  'The blocks: type `/image`, `/gallery`, `/quote` or `/embed`. Tab from a caption reaches its fields; Escape comes back.',
  '',
  '![A calm blue sea under a pale sky]({{picture}} "Sea")',
  '',
  '```belisama:gallery',
  '{"content":[{"type":"figure","attrs":{"src":"{{picture}}","alt":"A green forest in morning light","credit":"Demo picture","width":480,"height":300},"content":[{"type":"text","text":"Forest"}]},{"type":"figure","attrs":{"src":"{{picture}}","alt":"Orange sand dunes at sunset","credit":"Demo picture","width":480,"height":300},"content":[{"type":"text","text":"Dunes"}]}]}',
  '```',
  '',
  '```belisama:quote',
  '{"content":[{"type":"quote_body","attrs":{"cite":"https://example.org/speech"},"content":[{"type":"paragraph","content":[{"type":"text","text":"Free software is a matter of liberty, not price."}]}]},{"type":"quote_attribution","content":[{"type":"text","text":"— A familiar saying"}]}]}',
  '```',
  '',
  '```belisama:embed',
  '{"attrs":{"url":"https://example.org/videos/1","title":"A talk (a link)"}}',
  '```',
  '',
  'Code, tasks and tables: type ```` ```ts ```` and a space, `[ ]` and a space, or `/table`. Ctrl+Enter leaves a code block or a table; in a table, Tab and Shift-Tab move between cells and the arrows leave it at its edges; Escape then Tab leaves the editor.',
  '',
  '```ts',
  '// Greets someone',
  "const greet = (name: string) => 'Hello, ' + name",
  'export default greet',
  '```',
  '',
  '* Plain items and tasks mix in one list',
  '* [x] Write the demo',
  '* [ ] Check it by keyboard',
  '',
  '| Block | Entry | In this page |',
  '| :-- | :-: | --: |',
  '| Code block | `@belisama/blocks` | 1 |',
  '| Task | `@belisama/core/tasks` | 2 |',
  '| Table | `@belisama/core/tables` | 1 |',
].join('\n')
