// SPDX-License-Identifier: CECILL-C
// Compositions through Chromium's input-method path (ADR 0007, section 5; the M4 criteria E2E-C*).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
})

afterAll(async () => {
  await page?.close()
})

const paragraph = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

describe('compositions', () => {
  it('E2E-C1: a dead-key composition gives one é, and one undo step removes it', async () => {
    await page.open('editor.html')
    expect(await page.evaluate("e2e.editor.can('undo')")).toBe(false)
    await page.evaluate('e2e.editor.view.focus()')
    await page.press('End')
    await page.compose(['´', 'é'], 'é')
    await page.waitFor('!e2e.editor.view.composing')
    expect(await page.evaluate('e2e.editor.getJSON()')).toEqual(paragraph('Café'))
    expect(await page.evaluate('e2e.editor.view.dom.textContent')).toBe('Café')
    await page.press('z', ['Control'])
    await page.waitFor("e2e.editor.view.dom.textContent === 'Caf'")
    expect(await page.evaluate('e2e.editor.getJSON()')).toEqual(paragraph('Caf'))
    expect(await page.evaluate("e2e.editor.can('undo')")).toBe(false)
  })
})
