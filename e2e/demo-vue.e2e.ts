// SPDX-License-Identifier: CECILL-C
// The Vue demo page (dist/demo/vue/, scripts/build-demo.ts; M3-T7, FR-VU9), in headless Chromium
// through the repository's CDP driver (ADR 0007): the editor mounted through @belisama/vue, its
// v-model, toolbar, slash menu and a host block shown by a Vue node view, used as a person does.
// The automated part of MC-6 (docs/context/plan.md); M3-T9 extends it.
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'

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
async function caretAtEnd(): Promise<void> {
  await page.evaluate(
    "document.querySelector('.belisama-editor > p:last-child').scrollIntoView({ block: 'center' })",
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
      below: boolean
    }>(`(() => {
      const area = document.querySelector('.belisama-editor')
      const listbox = document.querySelector('[role=listbox]')
      const active = document.getElementById(area.getAttribute('aria-activedescendant'))
      const caret = window.getSelection().getRangeAt(0).getBoundingClientRect()
      return {
        controls: document.getElementById(area.getAttribute('aria-controls')) === listbox,
        active: active?.getAttribute('aria-selected') === 'true' && listbox.contains(active),
        below: listbox.getBoundingClientRect().top >= caret.bottom,
      }
    })()`)
    expect(mapping).toEqual({ controls: true, active: true, below: true })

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
})
