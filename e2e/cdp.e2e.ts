// SPDX-License-Identifier: CECILL-C
// The smoke file (ADR 0007, section 3): one check per experimental CDP method the end-to-end tests
// use, and of the Fetch interception, on a bare page without belisama, so that a Chromium update
// that breaks one fails here first, with its name.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page } from '../scripts/lib/page.ts'
import { PIXEL } from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
})

afterAll(async () => {
  await page?.close()
})

const log = () => page.evaluate<string[]>('e2e.log.splice(0)')
const text = () => page.evaluate<string>('e2e.field.textContent')

describe('CDP smoke checks', () => {
  it('the setup that fails a test on its page problems is wired (vitest.e2e.config.ts)', () => {
    expect((globalThis as { belisamaE2eSetup?: boolean }).belisamaE2eSetup).toBe(true)
  })

  it('Fetch interception serves the pages under https://belisama.test, a secure context', async () => {
    await page.open('bare.html')
    expect(await page.evaluate('[location.origin, isSecureContext]')).toEqual([
      'https://belisama.test',
      true,
    ])
    expect(await text()).toBe('ab')
  })

  it('Fetch interception refuses and records another origin, for the page and its workers', async () => {
    const navigation = await page.send('Page.navigate', { url: 'https://example.org/x.png' })
    expect(navigation.errorText).toBe('net::ERR_BLOCKED_BY_CLIENT')
    await page.open('bare.html')
    for (const kind of ['dedicated', 'shared']) {
      const url = `https://example.org/from-${kind}-worker`
      const request = page.browser.waitForEvent('Fetch.requestPaused', {
        predicate: (params) => (params.request as { url?: string }).url === url,
      })
      await page.evaluate(`e2e.startWorker('${kind}')`)
      await request
    }
    // Taken from the list, so that the setup does not fail this test for them.
    expect(page.foreign.splice(0)).toEqual([
      'https://example.org/x.png',
      'https://example.org/from-dedicated-worker',
      'https://example.org/from-shared-worker',
    ])
  })

  it('Emulation.setFocusEmulationEnabled keeps the page focused', async () => {
    expect(await page.evaluate('document.hasFocus()')).toBe(true)
  })

  it('Input.imeSetComposition starts and updates a composition through Blink', async () => {
    await page.evaluate('e2e.caretAtEnd()')
    await log()
    await page.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
    await page.send('Input.imeSetComposition', { text: 'é', selectionStart: 1, selectionEnd: 1 })
    expect(await log()).toEqual([
      'compositionstart:',
      'compositionupdate:´',
      'beforeinput:´*',
      'input:´*',
      'compositionupdate:é',
      'beforeinput:é*',
      'input:é*',
    ])
  })

  it('Input.insertText commits the composition', async () => {
    await page.send('Input.insertText', { text: 'é' })
    expect(await log()).toEqual([
      'compositionupdate:é',
      'beforeinput:é*',
      'input:é*',
      'compositionend:é',
    ])
    expect(await text()).toBe('abé')
  })

  it('compose() sends the 229 "Process" key down an input method sends', async () => {
    await page.compose(['^', 'ê'], 'ê')
    const events = await log()
    expect(events.filter((event) => event.startsWith('keydown'))).toEqual([
      'keydown:Process/229',
      'keydown:Process/229',
      'keydown:Process/229',
    ])
    expect(events.at(-1)).toBe('compositionend:ê')
    expect(await text()).toBe('abéê')
  })

  it('Input.dispatchKeyEvent with commands runs the native paste, whose event carries the markup', async () => {
    await page.paste({ html: '<b>X</b><script>bad()</script>', text: 'X' })
    const [pasted] = await page.pasted()
    expect(pasted?.types).toEqual(['text/plain', 'text/html'])
    expect(pasted?.html).toContain('<b>X</b><script>bad()</script>')
    expect(pasted?.text).toBe('X')
    expect(await log()).toContain('paste:')
  })

  it('Input.dispatchKeyEvent with commands pastes an image written on the clipboard as a file', async () => {
    await page.paste({ png: PIXEL.slice(PIXEL.indexOf(',') + 1) })
    const pasted = (await page.pasted()).at(-1)
    expect(pasted?.types).toContain('Files')
    expect(pasted?.files).toEqual([
      { name: 'image.png', type: 'image/png', size: expect.any(Number) },
    ])
  })

  it('Input.setInterceptDrags and Input.dispatchDragEvent drag from a source to a drop zone', async () => {
    await log()
    const data = await page.startDrag(await page.centre('#handle'))
    expect(data.items).toContainEqual(
      expect.objectContaining({ mimeType: 'text/plain', data: 'dragged' }),
    )
    const zone = await page.centre('#zone')
    await page.dragOver(zone, data)
    await page.drop(zone, data)
    const events = await log()
    // Measured on 2026-12-03: the source's dragend follows the drop, as in a real drag.
    expect(events[0]).toBe('dragstart:handle')
    expect(events).toContain('dragenter:zone')
    expect(events.slice(-2)).toEqual(['drop:dragged|', 'dragend:handle'])
  })

  it('Input.dispatchDragEvent drops a file from the disk, which the drop event carries', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'belisama-drop-'))
    try {
      const file = join(folder, 'photo.png')
      writeFileSync(file, Buffer.from(PIXEL.slice(PIXEL.indexOf(',') + 1), 'base64'))
      const data = { items: [], files: [file], dragOperationsMask: 1 }
      const zone = await page.centre('#zone')
      await page.dragOver(zone, data)
      await page.drop(zone, data)
      expect((await log()).at(-1)).toMatch(/^drop:\|photo\.png:image\/png:\d+$/)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('Accessibility.getFullAXTree gives roles and names', async () => {
    const nodes = await page.axTree()
    const heading = nodes.find(({ name }) => name?.value === 'Bare page')
    expect(heading?.role?.value).toBe('heading')
    const editable = nodes.filter(({ properties }) =>
      properties?.some(({ name, value }) => name === 'editable' && value.value === 'richtext'),
    )
    expect(editable.length).toBeGreaterThan(0)
  })
})
