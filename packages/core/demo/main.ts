// SPDX-License-Identifier: CECILL-C
// The demo page of core, for the manual criteria MC-1 and MC-2 (M1 specification): the editor
// with the test block, a toolbar, a plain-DOM slash-menu renderer (D-6: it stays in the demo) and
// the document as JSON, Markdown and server HTML. Offline: no request leaves the page.

import { renderHTML } from '../src/html.ts'
import { createEditor, type Editor, type MenuState, type NodeJSON } from '../src/index.ts'
import { getMarkdown } from '../src/markdown.ts'
import { testBlock } from '../test/support/test-block.ts'

const LONG_URL =
  'https://example.org/a/very/long/address/that/must/wrap/on/a/narrow/screen/without/scrolling/sideways?with=a&long=query&string=included'

const text = (value: string, marks?: NodeJSON['marks']): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
})
const paragraph = (...content: NodeJSON[]): NodeJSON => ({ type: 'paragraph', content })

const CONTENT: NodeJSON = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [text('belisama demo')] },
    paragraph(
      text('Type '),
      text('/', [{ type: 'code' }]),
      text(' at the start of a line or after a space to open the insert menu. '),
      text('Bold', [{ type: 'strong' }]),
      text(', '),
      text('emphasis', [{ type: 'em' }]),
      text(' and '),
      text('inline code', [{ type: 'code' }]),
      text(' have their usual shortcuts.'),
    ),
    paragraph(
      text('A long address: '),
      text(LONG_URL, [{ type: 'link', attrs: { href: LONG_URL, title: null } }]),
    ),
    {
      type: 'bullet_list',
      content: [
        { type: 'list_item', content: [paragraph(text('A list item'))] },
        { type: 'list_item', content: [paragraph(text('Tab nests, Shift-Tab lifts'))] },
      ],
    },
    { type: 'blockquote', content: [paragraph(text('A quote.'))] },
    { type: 'test_block', attrs: { title: 'The test block', tone: 'plain' } },
    paragraph(),
  ].map((node) => (node.content?.length === 0 ? { type: node.type } : node)),
}

const app = document.getElementById('app') as HTMLElement
const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  content = '',
): HTMLElementTagNameMap[K] => {
  const created = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) created.setAttribute(name, value)
  created.textContent = content
  return created
}

const toolbar = element('div', { class: 'demo-toolbar', role: 'group', 'aria-label': 'Formatting' })
const mount = element('div', { id: 'article', class: 'demo-editor' })
const layer = element('div', { class: 'demo-menu-layer' })
const outputs = element('div', { class: 'demo-outputs' })
app.append(toolbar, mount, layer, outputs)

let editor: Editor | undefined

/** The slash-menu renderer: the listbox under the `/`, or above it, inside the viewport. */
function renderMenu(state: MenuState): void {
  layer.replaceChildren()
  if (!state.open || !editor || state.from === null) return
  if (state.items.length === 0) {
    // Not an option: the listbox holds options only. The live region announces it too.
    layer.append(element('p', { class: 'demo-empty' }, 'No result'))
  } else {
    const listbox = element('ul', state.attributes)
    for (const item of state.items) {
      const option = element('li', item.attributes, item.label)
      option.addEventListener('mousedown', (event) => event.preventDefault()) // focus stays
      option.addEventListener('click', () => editor?.menu.select(item.id))
      listbox.append(option)
    }
    layer.append(listbox)
  }
  const caret = editor.view.coordsAtPos(state.from)
  const { offsetWidth: width, offsetHeight: height } = layer
  const below = caret.bottom + 4 + height <= window.innerHeight || caret.top - 4 - height < 0
  const top = below ? caret.bottom + 4 : caret.top - 4 - height
  layer.style.top = `${top + window.scrollY}px`
  layer.style.left = `${Math.max(8, Math.min(caret.left, window.innerWidth - width - 8)) + window.scrollX}px`
  layer.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}

const panels = (['JSON', 'Markdown', 'HTML'] as const).map((name) => {
  const details = element('details')
  details.append(element('summary', {}, name))
  const pre = element('pre')
  details.append(pre)
  outputs.append(details)
  return { name, pre }
})

function showOutputs(current: Editor): void {
  const json = current.getJSON()
  for (const { name, pre } of panels) {
    pre.textContent =
      name === 'JSON'
        ? JSON.stringify(json, null, 2)
        : name === 'Markdown'
          ? getMarkdown(current)
          : renderHTML(json, { extensions: [testBlock] })
  }
}

editor = createEditor({
  mount,
  content: CONTENT,
  extensions: [testBlock],
  strings: { editorLabel: 'Article body' },
  onMenu: renderMenu,
  onChange: showOutputs,
})
showOutputs(editor)

const BUTTONS: Array<[label: string, name: string, command: string, args?: unknown[]]> = [
  ['B', 'Bold', 'toggleStrong'],
  ['I', 'Emphasis', 'toggleEm'],
  ['</>', 'Inline code', 'toggleCode'],
  ['Link', 'Link', 'setLink'],
  ['Unlink', 'Remove link', 'unsetLink'],
  ['¶', 'Paragraph', 'setParagraph'],
  ['H1', 'Heading 1', 'setHeading', [1]],
  ['H2', 'Heading 2', 'setHeading', [2]],
  ['H3', 'Heading 3', 'setHeading', [3]],
  ['❝', 'Quote', 'toggleBlockquote'],
  ['•', 'Bulleted list', 'toggleBulletList'],
  ['1.', 'Numbered list', 'toggleOrderedList'],
  ['—', 'Divider', 'insertHorizontalRule'],
  ['↶', 'Undo', 'undo'],
  ['↷', 'Redo', 'redo'],
]
for (const [label, name, command, args = []] of BUTTONS) {
  const button = element('button', { type: 'button', 'aria-label': name, title: name }, label)
  button.addEventListener('mousedown', (event) => event.preventDefault()) // keeps the selection
  button.addEventListener('click', () => {
    if (!editor) return
    const extra = command === 'setLink' ? [window.prompt('Address', 'https://')] : args
    if (command === 'setLink' && !extra[0]) return
    editor.run(command, ...extra)
    editor.view.focus()
  })
  toolbar.append(button)
}
