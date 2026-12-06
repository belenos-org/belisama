// SPDX-License-Identifier: CECILL-C
// The Vue demo page (dist/demo/vue/, scripts/build-demo.ts; M3-T7, FR-VU9), in headless Chromium
// through the repository's CDP driver (ADR 0007): the editor mounted through @belisama/vue, its
// v-model, toolbar, slash menu and a host block shown by a Vue node view, used as a person does.
// The automated part of MC-6 (docs/context/plan.md); M3-T9 extends it.
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type AXNode, newPage, type Page } from '../scripts/lib/page.ts'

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
  if (page) await page.close()
})

beforeEach(async () => {
  await page.viewport(1280, 800)
  await page.open('vue/index.html')
  await page.waitFor("document.querySelector('.belisama-editor .vue-test-block input') !== null")
})

/** The document as the page's v-model holds it (its JSON output). */
const model = async (): Promise<Json> =>
  JSON.parse(
    await page.evaluate<string>("document.querySelector('[data-output=json]').textContent"),
  )

/** Waits until the v-model holds a document that `accept` takes. */
async function modelWhere(accept: (doc: Json) => boolean): Promise<Json> {
  await page.waitFor(
    `(() => { try { return (${accept.toString()})(JSON.parse(document.querySelector('[data-output=json]').textContent)) } catch { return false } })()`,
  )
  return model()
}

/** Puts the caret at the end of the document's last paragraph, with a click. */
async function caretAtEnd(where: 'center' | 'end' = 'center'): Promise<void> {
  await page.evaluate(
    `document.querySelector('.belisama-editor > p:last-child').scrollIntoView({ block: '${where}' })`,
  )
  await page.click(await page.centre('.belisama-editor > p:last-child'))
  await page.waitFor("document.activeElement?.classList.contains('belisama-editor')")
  // ProseMirror puts its own selection back 20 ms after the editor gains the focus: a timer set
  // after that one for longer runs after it (an order between timers, not a guess at a duration).
  await page.evaluate('new Promise((done) => setTimeout(done, 50))')
}

const textOf = (node: Json): string => node.text ?? (node.content ?? []).map(textOf).join('')

describe('The Vue demo (FR-VU9)', () => {
  it("mounts the editor through the adapter, with the host's block shown by Vue", async () => {
    const doc = await model()
    expect(doc.content?.map((node) => node.type)).toContain('test_block')
    expect(doc.content?.map((node) => node.type)).toContain('figure')
    expect(await page.evaluate("document.querySelector('.vue-test-block input').value")).toBe(
      'A block of the host, shown by Vue',
    )
  })

  it('emits each change made in the editor to its v-model', async () => {
    await caretAtEnd()
    await page.type('Typed in Vue')

    const doc = await modelWhere((d) => JSON.stringify(d).includes('Typed in Vue'))
    expect(textOf(doc.content?.at(-1) as Json)).toBe('Typed in Vue')
  })

  it('composes text through the input-method path without losing it', async () => {
    await caretAtEnd()
    await page.compose(['´', 'é'])
    await page.compose([], 'é')

    const doc = await modelWhere((d) => JSON.stringify(d).includes('é'))
    expect(textOf(doc.content?.at(-1) as Json)).toBe('é')
  })

  it('opens the slash menu under the slash, with the ARIA mapping, and inserts by keyboard', async () => {
    await caretAtEnd()
    await page.type('/')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")

    const mapping = await page.evaluate<{
      controls: boolean
      active: boolean
      beside: boolean
    }>(`(() => {
      const area = document.querySelector('.belisama-editor')
      const listbox = document.querySelector('[role=listbox]')
      const active = document.getElementById(area.getAttribute('aria-activedescendant'))
      const caret = window.getSelection().getRangeAt(0).getBoundingClientRect()
      return {
        controls: document.getElementById(area.getAttribute('aria-controls')) === listbox,
        active: active?.getAttribute('aria-selected') === 'true' && listbox.contains(active),
        // under the slash, or above it when there is no room below
        beside:
          listbox.getBoundingClientRect().top >= caret.bottom ||
          listbox.closest('.menu-layer').getBoundingClientRect().bottom <= caret.top,
      }
    })()`)
    expect(mapping).toEqual({ controls: true, active: true, beside: true })

    await page.type('quote')
    await page.press('Enter')
    const doc = await modelWhere((d) => d.content?.at(-1)?.type === 'blockquote')
    expect(doc.content?.at(-1)?.type).toBe('blockquote')
    expect(await page.evaluate("document.querySelector('[role=listbox]')")).toBeNull()
  })

  it('applies a toolbar command and shows it as pressed', async () => {
    await caretAtEnd()
    await page.type('loud')
    await modelWhere((d) => JSON.stringify(d.content?.at(-1)).includes('loud'))
    await page.press('Home', ['Shift'])
    await page.waitFor("window.getSelection().toString() === 'loud'")
    // ProseMirror reads a selection made by keys on `selectionchange`, a task the key queued:
    // a frame, then a task, run after it.
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))')
    await page.click(await page.centre('[role=toolbar] button:nth-child(3)')) // Bold

    const doc = await modelWhere((d) => JSON.stringify(d.content?.at(-1)).includes('strong'))
    expect(doc.content?.at(-1)?.content?.at(-1)).toEqual({
      type: 'text',
      text: 'loud',
      marks: [{ type: 'strong' }],
    })
    await page.waitFor(
      "document.querySelector('[role=toolbar] button:nth-child(3)').getAttribute('aria-pressed') === 'true'",
    )
  })

  it("saves the Vue node view's field, and keeps the editor's keys out of it", async () => {
    const blocks = (await model()).content?.length
    await page.click(await page.centre('.vue-test-block input'))
    await page.waitFor("document.activeElement === document.querySelector('.vue-test-block input')")
    await page.press('End')
    await page.type(' again')
    await page.press('Enter') // a field's Enter: no new block, and no change event by itself
    await page.press('Tab') // leaving the field commits its value

    const doc = await modelWhere((d) => JSON.stringify(d).includes('shown by Vue again'))
    const block = doc.content?.find((node) => node.type === 'test_block')
    expect(block?.attrs).toEqual({
      title: 'A block of the host, shown by Vue again',
      tone: 'plain',
    })
    expect(doc.content?.length).toBe(blocks) // Enter in the field split nothing
  })

  it("comes back to the editor with Escape from the node view's field, saving it trimmed", async () => {
    await page.click(await page.centre('.vue-test-block input'))
    await page.waitFor("document.activeElement === document.querySelector('.vue-test-block input')")
    await page.press('a', ['Control'])
    await page.type('  Spaced title')
    await page.press('Escape')

    await page.waitFor("document.activeElement?.classList.contains('belisama-editor')")
    const doc = await modelWhere((d) => JSON.stringify(d).includes('Spaced title'))
    const block = doc.content?.find((node) => node.type === 'test_block')
    expect(block?.attrs?.title).toBe('Spaced title') // the leading spaces are not saved

    await page.press('z', ['Control']) // one undo: the field was saved once, not again on blur
    await modelWhere((d) => JSON.stringify(d).includes('A block of the host, shown by Vue'))
  })

  it("shows the node's title again when an undo changes it, dropping a refused draft", async () => {
    const field = '.vue-test-block input'
    await page.click(await page.centre(field))
    await page.waitFor(`document.activeElement === document.querySelector('${field}')`)
    await page.press('End')
    await page.type(' saved')
    await page.press('Tab') // saved: one change of the document
    await modelWhere((d) => JSON.stringify(d).includes('shown by Vue saved'))
    await page.click(await page.centre(field))
    await page.press('a', ['Control'])
    await page.press('Backspace')
    await page.press('Tab') // refused: the field keeps the empty draft and says why

    await page.waitFor(`document.querySelector('${field}').getAttribute('aria-invalid') === 'true'`)
    await caretAtEnd()
    await page.press('z', ['Control']) // undoes the saved title

    await modelWhere((d) => !JSON.stringify(d).includes('shown by Vue saved'))
    await page.waitFor(
      `document.querySelector('${field}').value === 'A block of the host, shown by Vue'`,
    )
    const invalid = `document.querySelector('${field}').hasAttribute('aria-invalid')`
    expect(await page.evaluate(invalid)).toBe(false)

    await page.click(await page.centre(field))
    await page.press('End')
    await page.type('!') // a new, valid draft: the old refusal does not come back
    await page.waitFor(`document.querySelector('${field}').value.endsWith('!')`)
    expect(await page.evaluate(invalid)).toBe(false)
  })

  it('keeps the toolbar one Tab stop away, and the focus on a button that becomes unavailable', async () => {
    await caretAtEnd()
    await page.press('Tab', ['Shift']) // from the editor back to the toolbar, at load
    await page.waitFor("document.activeElement?.closest('[role=toolbar]') !== null")

    await page.press('Home')
    for (let i = 0; i < 5; i++) await page.press('ArrowRight')
    await page.waitFor("document.activeElement?.textContent === 'Heading 2'")
    await page.press('Enter') // the last paragraph becomes a heading 2, which it cannot become again
    await modelWhere((d) => d.content?.at(-1)?.type === 'heading')

    await page.waitFor("document.activeElement?.getAttribute('aria-disabled') === 'true'")
    expect(await page.evaluate('document.activeElement.textContent')).toBe('Heading 2')
    await page.press('Enter') // does nothing, and the focus stays
    expect(await page.evaluate('document.activeElement.textContent')).toBe('Heading 2')
  })

  it("refuses an empty title in the node view's field, says why, and keeps the saved one", async () => {
    await page.click(await page.centre('.vue-test-block input'))
    await page.waitFor("document.activeElement === document.querySelector('.vue-test-block input')")
    await page.press('a', ['Control'])
    await page.press('Backspace')
    await page.press('Tab')

    const error = await page.waitFor<{ text: string; invalid: string }>(`(() => {
      const input = document.querySelector('.vue-test-block input')
      const error = document.getElementById(input.getAttribute('aria-describedby') ?? '')
      return error && { text: error.textContent, invalid: input.getAttribute('aria-invalid') }
    })()`)
    expect(error).toEqual({ text: 'A title is required.', invalid: 'true' })
    const block = (await model()).content?.find((node) => node.type === 'test_block')
    expect(block?.attrs?.title).toBe('A block of the host, shown by Vue')
  })

  it('keeps the slash menu inside a narrow screen, above the caret when there is no room below', async () => {
    await page.viewport(360, 800, { mobile: true, touch: true })
    await page.open('vue/index.html')
    await page.waitFor("document.querySelector('.belisama-editor .vue-test-block input') !== null")
    await caretAtEnd('end')
    await page.type('Words that push the slash to the right /')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")
    await page.evaluate(
      'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))',
    )

    const placed = await page.evaluate<Record<string, boolean>>(`(() => {
      const panel = document.querySelector('.menu-layer').getBoundingClientRect()
      return {
        inBody: document.querySelector('.menu-layer').parentElement === document.body,
        inside: panel.left >= 0 && panel.right <= window.innerWidth,
        noSideways: document.documentElement.scrollWidth <= window.innerWidth,
        visible: panel.top >= 0 && panel.bottom <= window.innerHeight,
      }
    })()`)
    expect(placed).toEqual({ inBody: true, inside: true, noSideways: true, visible: true })
    const at = await menuAgainstSlash()
    expect(at.above).toBeLessThan(2) // above the slash's line, not merely on screen
    expect(at.left).toBeLessThan(2)
  })
})

/**
 * Where the open menu is, against where the `/` that opened it is on screen: the layer must sit
 * 4 px under the slash's line, or 4 px above it, and start at its left edge (kept 8 px inside).
 */
const menuAgainstSlash = () =>
  page.evaluate<{ scrolled: boolean; below: number; above: number; left: number }>(`(() => {
    const walker = document.createTreeWalker(document.querySelector('.belisama-editor'), NodeFilter.SHOW_TEXT)
    let slash
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.lastIndexOf('/')
      if (at >= 0) slash = { node, at }
    }
    const range = document.createRange()
    range.setStart(slash.node, slash.at)
    range.setEnd(slash.node, slash.at + 1)
    const glyph = range.getBoundingClientRect()
    const layer = document.querySelector('.menu-layer').getBoundingClientRect()
    const left = Math.max(8, Math.min(glyph.left, window.innerWidth - layer.width - 8))
    return {
      scrolled: window.scrollY > 0,
      below: Math.abs(layer.top - (glyph.bottom + 4)),
      above: Math.abs(layer.bottom - (glyph.top - 4)),
      left: Math.abs(layer.left - left),
    }
  })()`)

/** Waits for two frames: Vue has rendered the menu and the layer has been placed. */
const twoFrames = () =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')

describe('Placing the slash menu at the slash (M3 follow-ups)', () => {
  it('places the menu at the slash once the page has scrolled to the caret', async () => {
    await page.viewport(1280, 400)
    await page.open('vue/index.html')
    await page.waitFor("document.querySelector('.belisama-editor .vue-test-block input') !== null")
    await caretAtEnd('end')
    await page.type(' and then /')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")
    await twoFrames()

    const placed = await menuAgainstSlash()
    expect(placed.scrolled).toBe(true)
    expect(Math.min(placed.below, placed.above)).toBeLessThan(2)
    expect(placed.left).toBeLessThan(2)
  })

  it('places the menu again at the slash when the window is resized while it is open', async () => {
    await caretAtEnd()
    await page.type('A sentence long enough to wrap once the window narrows, then /')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")
    await twoFrames()

    await page.viewport(420, 800)
    await twoFrames()

    const placed = await menuAgainstSlash()
    expect(Math.min(placed.below, placed.above)).toBeLessThan(2)
    expect(placed.left).toBeLessThan(2)
  })
})

describe('The adapter in a real browser (M4-T7, Vue part)', () => {
  const role = (node: AXNode) => String(node.role?.value ?? '')
  const name = (node: AXNode) => String(node.name?.value ?? '')

  it('E2E FR-VU6, FR-VU7: names its toolbar, editor, menu and node views for assistive technology', async () => {
    await caretAtEnd()
    await page.type('/')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")

    const named = (await page.axTree())
      .filter((node) => !node.ignored)
      .map((node) => `${role(node)}: ${name(node)}`)
    expect(named).toEqual(
      expect.arrayContaining([
        'toolbar: Formatting',
        'textbox: Article body',
        'listbox: Insert menu',
        'group: Test block (Vue)',
        'group: Callout (Vue)',
      ]),
    )
  })

  it('E2E FR-VU7: composes inside the text of a Vue node view, which stays the same element', async () => {
    const before = await page.evaluate<string>(`(() => {
      const text = document.querySelector('.vue-callout .callout-text')
      text.dataset.mark = 'kept'
      const range = document.createRange()
      range.selectNodeContents(text)
      range.collapse(false)
      text.closest('.belisama-editor').focus()
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      return text.textContent
    })()`)
    await page.evaluate('new Promise((done) => setTimeout(done, 50))') // after ProseMirror's 20 ms timer
    await page.type(' f')
    await page.compose(['^', 'ê'])
    await page.compose([], 'ê')
    await page.type('te')

    const doc = await modelWhere((d) => JSON.stringify(d).includes('fête'))
    const callout = doc.content?.find((node) => node.type === 'callout')
    expect(textOf(callout as Json)).toBe(`${before} fête`)
    expect(
      await page.evaluate("document.querySelector('.vue-callout .callout-text').dataset.mark"),
    ).toBe('kept')
  })

  it('E2E FR-VU7: keeps the caret in a Vue node view made under it, so typing goes into its text', async () => {
    await caretAtEnd()
    await page.type('/callout')
    await page.press('Enter')
    await page.waitFor("document.querySelectorAll('.vue-callout').length === 2")
    await page.type('Inside')

    const doc = await modelWhere((d) => JSON.stringify(d).includes('Inside'))
    const callouts = doc.content?.filter((node) => node.type === 'callout') ?? []
    expect(callouts.map(textOf)).toContain('Inside')
  })
})

describe('Suggestion and dictation controls on the Vue demo (M5-T7)', () => {
  const role = (node: AXNode) => String(node.role?.value ?? '')
  const name = (node: AXNode) => String(node.name?.value ?? '')
  const property = (node: AXNode, key: string) =>
    node.properties?.find((candidate) => candidate.name === key)?.value.value

  /** Puts the focus on a button of the review panel, then presses `key` on it, as a keyboard does. */
  async function pressButton(label: string, key: 'Enter' | ' ' = 'Enter'): Promise<void> {
    await page.evaluate(`(() => {
      const button = [...document.querySelectorAll('.review-panel button')]
        .find((one) => one.textContent === ${JSON.stringify(label)})
      button.scrollIntoView({ block: 'center' })
      button.focus()
    })()`)
    await page.waitFor(`document.activeElement?.textContent === ${JSON.stringify(label)}`)
    await page.press(key)
  }
  const rows = () => page.evaluate<number>("document.querySelectorAll('.suggestion-item').length")

  it('E2E FR-VS3, FR-VS4: reaches a suggestion, applies it as one undo step and ignores another, by keyboard', async () => {
    await pressButton('Add hand-written suggestions')
    await page.waitFor("document.querySelectorAll('.suggestion-item').length === 2")
    expect(textOf((await model()) as Json)).toContain('A list item') // nothing applied yet

    await pressButton('Next')
    await page.waitFor("document.activeElement?.classList.contains('belisama-editor')")
    await page.waitFor("document.querySelector('.suggestion-item[aria-current=true]') !== null")

    await pressButton('Apply current')
    const applied = await modelWhere((d) => JSON.stringify(d).includes('An item of the list'))
    expect(JSON.stringify(applied)).not.toContain('A list item')
    await page.waitFor("document.activeElement?.classList.contains('belisama-editor')")
    await page.press('z', ['Control']) // one undo step brings the text back
    await modelWhere((d) => JSON.stringify(d).includes('A list item'))

    await pressButton('Ignore: Clearer', ' ')
    await page.waitFor("!document.body.textContent.includes('Ignore: Clearer')")
    expect(textOf((await model()) as Json)).toContain('A quote.')
    expect(await rows()).toBe(0)
  })

  it('E2E FR-VD1: shows the interim words, then inserts the dictated phrase at the caret', async () => {
    await caretAtEnd()
    const blocks = (await model()).content?.length

    await pressButton('Start dictation')
    await page.waitFor(
      "document.querySelector('.belisama-dictation-interim')?.textContent === ' The exhibition'",
    )
    expect((await model()).content?.length).toBe(blocks) // interim words change nothing

    await pressButton('Commit the phrase')
    const doc = await modelWhere((d) =>
      JSON.stringify(d).includes('The exhibition opens on Friday.'),
    )
    expect(textOf(doc.content?.at(-1) as Json)).toBe(' The exhibition opens on Friday.')
    expect(await page.evaluate("document.querySelector('.belisama-dictation-interim')")).toBeNull()
  })

  it('E2E FR-VS4: names the review controls, and says which are unavailable', async () => {
    const nodes = (await page.axTree()).filter((node) => !node.ignored)
    const named = nodes.map((node) => `${role(node)}: ${name(node)}`)
    expect(named).toEqual(
      expect.arrayContaining([
        'toolbar: Review',
        'toolbar: Dictation',
        'button: Next',
        'button: Apply all',
        'button: Start dictation',
      ]),
    )
    const next = nodes.find((node) => role(node) === 'button' && name(node) === 'Next')
    expect(next && property(next, 'disabled')).toBe(true) // the page was just loaded: none held
  })
})

describe('Block handle, actions menu and selection toolbar on the Vue demo (M6-T18)', () => {
  const tops = (doc: Json) => (doc.content ?? []).map((node) => node.type)
  const attribute = (selector: string, name: string) =>
    page.evaluate<string | null>(
      `document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(name)}) ?? null`,
    )
  /** The focused element: `editor`, or its role and text. */
  const focused = () =>
    page.evaluate<string>(`(() => {
      const element = document.activeElement
      if (element?.classList.contains('belisama-editor')) return 'editor'
      return (element?.getAttribute('role') ?? element?.tagName) + ': ' + element?.textContent
    })()`)
  /** The centre of the top-level block at `index`, scrolled into view. */
  const blockCentre = (index: number) =>
    page.evaluate<{ x: number; y: number }>(`(() => {
      const block = document.querySelector('.belisama-editor').children[${index}]
      block.scrollIntoView({ block: 'center' })
      const box = block.getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    })()`)
  /** Hovers the first block and waits for the handle to stand for it. */
  async function handleOnFirst(): Promise<void> {
    await page.hover(await blockCentre(0))
    await page.waitFor(
      "/^Block 1 of \\d+: actions$/.test(document.querySelector('.block-handle')?.getAttribute('aria-label') ?? '')",
    )
  }

  it('E2E FR-VB2 to FR-VB4: Shift+F10 opens the menu named by the handle, its item focused; Enter on Move up moves the block, the focus back in the editor', async () => {
    await caretAtEnd()
    const before = tops(await model())
    await page.press('F10', ['Shift'])
    await page.waitFor("document.activeElement?.getAttribute('role') === 'menuitem'")
    expect(await focused()).toBe('menuitem: Move up')
    expect(await attribute('.block-menu', 'aria-labelledby')).toBe(
      await attribute('.block-handle', 'id'),
    )
    // the handle state follows at the next frame (core's scheduler)
    await page.waitFor(
      "document.querySelector('.block-handle')?.getAttribute('aria-expanded') === 'true'",
    )
    await page.press('Enter')
    const moved = await modelWhere(
      (doc) => doc.content?.[doc.content.length - 2]?.type === 'paragraph',
    )
    expect(tops(moved)).toEqual([...before.slice(0, -2), 'paragraph', before.at(-2)])
    expect(await focused()).toBe('editor')
    expect(await page.evaluate("document.querySelector('.block-menu') === null")).toBe(true)
    await page.press('z', ['Control'])
    expect(tops(await modelWhere((doc) => doc.content?.at(-1)?.type === 'paragraph'))).toEqual(
      before,
    )
  })

  it('E2E FR-VB2, FR-VB4: a click on the handle beside a block opens its menu; a click on Duplicate copies the block; Escape closes the menu', async () => {
    await handleOnFirst()
    const box = await page.evaluate<{ width: number; height: number }>(
      "(({ width, height }) => ({ width, height }))(document.querySelector('.block-handle').getBoundingClientRect())",
    )
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await page.click(await page.centre('.block-handle'))
    await page.waitFor("document.activeElement?.getAttribute('role') === 'menuitem'")
    expect(await focused()).toBe('menuitem: Move up')
    await page.click(await page.centre('.block-menu [id$="-duplicate"]'))
    const doubled = await modelWhere((doc) => doc.content?.[1]?.type === 'heading')
    expect(tops(doubled).slice(0, 2)).toEqual(['heading', 'heading'])
    expect(await focused()).toBe('editor')
    await handleOnFirst()
    await page.click(await page.centre('.block-handle'))
    await page.waitFor("document.activeElement?.getAttribute('role') === 'menuitem'")
    await page.press('Escape')
    await page.waitFor("document.querySelector('.block-menu') === null")
    expect(await focused()).toBe('editor')
  })

  it('E2E FR-VB2: a drag from the handle moves the block where it is dropped, as one undo step', async () => {
    await handleOnFirst()
    const data = await page.startDrag(await page.centre('.block-handle'))
    const below = await page.evaluate<{ x: number; y: number }>(`(() => {
      const box = document.querySelector('.belisama-editor').children[2].getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.bottom - 2 }
    })()`)
    await page.dragOver(below, data)
    await page.drop(below, data)
    const moved = await modelWhere((doc) => doc.content?.[0]?.type !== 'heading')
    expect(tops(moved).slice(0, 3)).toEqual(['paragraph', 'bullet_list', 'heading'])
    await page.waitFor("document.activeElement?.classList.contains('belisama-editor')")
    await page.press('z', ['Control'])
    await modelWhere((doc) => doc.content?.[0]?.type === 'heading')
  })

  it('E2E FR-VB5: the selection toolbar shows over a selection with its marks pressed, applies a mark keeping the focus, and hides when the focus leaves', async () => {
    await caretAtEnd()
    // Select the bold word of the first paragraph, as a writer's drag would.
    await page.evaluate(`(() => {
      const strong = document.querySelector('.belisama-editor p strong')
      strong.scrollIntoView({ block: 'center' })
      const range = document.createRange()
      range.selectNodeContents(strong)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    })()`)
    await page.waitFor("document.querySelector('.selection-toolbar') !== null")
    const pressed = (label: string) =>
      page.evaluate<string | null>(
        `[...document.querySelectorAll('.selection-toolbar button')].find((one) => one.textContent === ${JSON.stringify(label)})?.getAttribute('aria-pressed') ?? null`,
      )
    expect(await attribute('.selection-toolbar', 'role')).toBe('toolbar')
    expect(await attribute('.selection-toolbar', 'aria-label')).toBe('Selection')
    expect(await pressed('Bold')).toBe('true')
    expect(await pressed('Italic')).toBe('false')
    const italic = await page.evaluate<{ x: number; y: number }>(`(() => {
      const box = [...document.querySelectorAll('.selection-toolbar button')].find((one) => one.textContent === 'Italic').getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    })()`)
    await page.click(italic)
    await modelWhere(
      (doc) =>
        doc.content?.[1]?.content
          ?.find((node) => node.text === 'Bold')
          ?.marks?.map((mark) => mark.type)
          .join() === 'em,strong',
    )
    expect(await focused()).toBe('editor')
    await page.waitFor(
      "[...document.querySelectorAll('.selection-toolbar button')].find((one) => one.textContent === 'Italic')?.getAttribute('aria-pressed') === 'true'",
    )
    await page.press('Tab')
    await page.waitFor("document.querySelector('.selection-toolbar') === null")
  })
})
