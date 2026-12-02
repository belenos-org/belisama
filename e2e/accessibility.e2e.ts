// SPDX-License-Identifier: CECILL-C
// Roles, names and states in Chromium's accessibility tree, and the announcements (ADR 0007,
// section 5; the M4 criteria E2E-A1 and E2E-A2).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AXNode, newPage, type Page } from '../scripts/lib/page.ts'
import { doc, figure, json, load, p, posAfter } from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('editor.html')
})

afterAll(async () => {
  await page?.close()
})

const role = (node: AXNode) => String(node.role?.value ?? '')
const name = (node: AXNode) => String(node.name?.value ?? '')
const property = (node: AXNode, key: string) =>
  node.properties?.find((candidate) => candidate.name === key)?.value
const related = (node: AXNode, key: string) =>
  (property(node, key) as { relatedNodes?: { backendDOMNodeId?: number }[] } | undefined)
    ?.relatedNodes ?? []
const live = (nodes: readonly AXNode[]) => nodes.filter((node) => !node.ignored)
/** The tree's node of this role and name, by its DOM node (relations point to DOM nodes). */
const domOf = (nodes: readonly AXNode[], wanted: string, label: string) => {
  const found = live(nodes).filter((node) => role(node) === wanted && name(node) === label)
  expect(found).toHaveLength(1)
  return { backendDOMNodeId: (found[0] as AXNode).backendDOMNodeId }
}
const editorNode = (nodes: readonly AXNode[]) => {
  const found = live(nodes).filter((node) => role(node) === 'textbox' && name(node) === 'Article')
  expect(found).toHaveLength(1)
  return found[0] as AXNode
}

describe('E2E-A1: the accessibility tree', () => {
  it('E2E-A1: the editable area is a multi-line textbox named by the host', async () => {
    await load(page, doc(p('Hello')))
    const editor = editorNode(await page.axTree())
    expect(property(editor, 'multiline')?.value).toBe(true)
    expect(property(editor, 'editable')?.value).toBe('richtext')
    expect(property(editor, 'focused')?.value).toBe(true)
  })

  it('E2E-A1: the slash menu is a listbox of options whose active one is the active descendant', async () => {
    await load(page, doc(p()))
    await page.type('/')
    await page.waitFor("document.querySelector('[role=listbox]') !== null")
    let nodes = await page.axTree()
    const listbox = live(nodes).filter((node) => role(node) === 'listbox')
    expect(listbox.map(name)).toEqual(['Blocs'])
    const options = live(nodes).filter((node) => role(node) === 'option')
    const labels = await page.evaluate<string[]>(
      'e2e.editor.menu.state().items.map((item) => item.label)',
    )
    expect(options.map(name)).toEqual(labels)
    expect(options.map((option) => property(option, 'selected')?.value)).toEqual(
      labels.map((_, index) => index === 0),
    )
    expect(related(editorNode(nodes), 'activedescendant')).toEqual([
      expect.objectContaining(domOf(nodes, 'option', labels[0] as string)),
    ])
    expect(related(editorNode(nodes), 'controls')).toEqual([
      expect.objectContaining(domOf(nodes, 'listbox', 'Blocs')),
    ])
    expect(property(editorNode(nodes), 'autocomplete')?.value).toBe('list')

    await page.press('ArrowDown')
    const second = await page.evaluate<string>('e2e.editor.menu.state().items[1].attributes.id')
    await page.waitFor(
      `e2e.view.dom.getAttribute('aria-activedescendant') === ${JSON.stringify(second)}`,
    )
    nodes = await page.axTree()
    expect(related(editorNode(nodes), 'activedescendant')).toEqual([
      expect.objectContaining(domOf(nodes, 'option', labels[1] as string)),
    ])
    const selected = live(nodes).filter(
      (node) => role(node) === 'option' && property(node, 'selected')?.value === true,
    )
    expect(selected.map(name)).toEqual([labels[1]])

    await page.press('Escape')
    nodes = await page.axTree()
    expect(live(nodes).filter((node) => ['listbox', 'option'].includes(role(node)))).toEqual([])
    expect(related(editorNode(nodes), 'activedescendant')).toEqual([])
  })

  it("E2E-A1: a selected figure's fields have names, and the alternative text is required", async () => {
    await load(page, doc(p('Before'), figure('A cat', ['Tom'])))
    await page.evaluate('e2e.selectNode(8)')
    expect(await page.evaluate('e2e.view.state.selection.node?.type.name')).toBe('figure')
    const fields = live(await page.axTree()).filter(
      (node) => role(node) === 'textbox' && name(node) !== 'Article',
    )
    expect(fields.map(name)).toEqual(['Alternative text', 'Credit'])
    expect(fields.map((field) => property(field, 'required')?.value)).toEqual([true, false])
    expect(fields.map((field) => property(field, 'invalid')?.value)).toEqual(['false', 'false'])
  })
})

describe('E2E-A2: announcements', () => {
  it("E2E-A2: the menu's opening, its empty result and its closing are announced once each, in the host's strings", async () => {
    await load(page, doc(p()))
    const from = await page.evaluate<number>('e2e.announced.length')
    await page.type('/')
    await page.waitFor('e2e.editor.menu.state().open')
    const count = await page.evaluate<number>('e2e.editor.menu.state().items.length')
    expect(count).toBeGreaterThan(0)
    await page.type('§')
    await page.waitFor('e2e.editor.menu.state().items.length === 0')
    await page.press('Escape')
    await page.waitFor('!e2e.editor.menu.state().open')
    await page.waitFor(`e2e.announced.length >= ${from + 3}`)
    expect(await page.evaluate(`e2e.announced.slice(${from})`)).toEqual([
      `Blocs ouverts : ${count} choix`,
      '0 choix',
      'Blocs fermés',
    ])
    expect(
      await page.evaluate("document.querySelector('.belisama-live').getAttribute('aria-live')"),
    ).toBe('polite')
    expect(await json(page)).toEqual(doc(p('/§'))) // closing never removes text
  })

  it("E2E-A2: a blank alternative text is announced in the figure's status region and never committed", async () => {
    await load(page, doc(figure('A cat', ['Tom'])))
    await page.evaluate(`e2e.select(${await posAfter(page, 'Tom')})`)
    await page.press('Tab')
    await page.waitFor("document.activeElement.matches('.belisama-figure-alt-field')")
    await page.press('End')
    for (const _ of 'A cat') await page.press('Backspace')
    const status = '.belisama-figure-error[role=status]'
    const message = 'Texte alternatif requis.' // the host's string
    await page.waitFor(`document.querySelector('${status}').textContent !== ''`)
    expect(await page.evaluate(`document.querySelector('${status}').textContent`)).toBe(message)
    let field = live(await page.axTree()).find(
      (node) => role(node) === 'textbox' && name(node) === 'Alternative text',
    )
    expect(property(field as AXNode, 'invalid')?.value).toBe('true')
    expect(property(field as AXNode, 'describedby')).toBeDefined()
    await page.press('Enter') // commits: the blank value is refused, the last valid text returns
    await page.waitFor("document.activeElement.value === 'A cat'")
    expect(await page.evaluate(`document.querySelector('${status}').textContent`)).toBe(message)
    // A status takes no name from its content: its text is a child of the status node.
    const tree = await page.axTree()
    const byId = new Map(tree.map((node) => [node.nodeId, node]))
    const statuses = live(tree).filter((node) => role(node) === 'status')
    const texts = statuses.map((node) =>
      (node.childIds ?? []).map((id) => name(byId.get(id) as AXNode)).join(''),
    )
    expect(texts).toEqual([message])
    expect(await json(page)).toEqual(doc(figure('A cat', ['Tom'])))
    field = live(await page.axTree()).find(
      (node) => role(node) === 'textbox' && name(node) === 'Alternative text',
    )
    expect(property(field as AXNode, 'invalid')?.value).toBe('false')
  })
})
