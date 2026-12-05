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
  // ProseMirror puts its own selection back 20 ms after the editor gains the focus: wait it out.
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
    // ProseMirror reads a selection made by keys on `selectionchange`, which comes after the key.
    await page.evaluate('new Promise((done) => setTimeout(done, 50))')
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
    await page.evaluate('new Promise((done) => setTimeout(done, 50))') // ProseMirror's own selection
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
