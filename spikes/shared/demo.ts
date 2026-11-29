// SPDX-License-Identifier: CECILL-C
// The manual-check page shared by both spike demos: a toolbar, the editor, a polite status region,
// and the JSON and Markdown outputs. It loads nothing remote: the figure image is a local data URL.
import type { CommandName, CreateEditor, Outcome } from './contract.ts'

const SAMPLE = [
  '# Spike demo',
  '',
  'Type here. Try **bold**, *italic*, a [link](https://example.org/) and the shortcuts below.',
  '',
  '- a bullet',
  '- another',
  '',
  '> A quotation.',
  '',
  '![A small square](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg== "Caption of the figure")',
  '',
  'Last paragraph.',
].join('\n')

const IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const COMMANDS: Array<[CommandName, string, string]> = [
  ['bold', 'Bold', 'Ctrl+B'],
  ['italic', 'Italic', 'Ctrl+I'],
  ['paragraph', 'Paragraph', 'Ctrl+Alt+0'],
  ['heading1', 'Heading 1', 'Ctrl+Alt+1'],
  ['heading2', 'Heading 2', 'Ctrl+Alt+2'],
  ['heading3', 'Heading 3', 'Ctrl+Alt+3'],
  ['bulletList', 'Bullet list', 'Ctrl+Shift+8'],
  ['orderedList', 'Ordered list', 'Ctrl+Shift+7'],
  ['blockquote', 'Quote', 'Ctrl+Shift+B'],
  ['undo', 'Undo', 'Ctrl+Z'],
  ['redo', 'Redo', 'Ctrl+Shift+Z'],
]

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

export function mountDemo(createEditor: CreateEditor, variant: string): void {
  const root = document.querySelector('#app') ?? document.body
  const toolbar = element('div')
  toolbar.setAttribute('role', 'toolbar')
  toolbar.setAttribute('aria-label', 'Formatting')
  const host = element('div')
  const status = element('p')
  status.setAttribute('role', 'status')
  const output = element('pre')
  root.append(element('h1', `belisama M0 spike: ${variant}`), toolbar, host, status, output)

  const editor = createEditor({ parent: host, label: 'Article body', markdown: SAMPLE })
  const announce = (what: string, outcome: Outcome | 'started' | 'ended') => {
    status.textContent = `${what}: ${outcome}`
  }
  const button = (label: string, title: string, action: () => void) => {
    const b = element('button', label)
    b.type = 'button'
    b.title = title
    b.addEventListener('click', action)
    toolbar.append(b)
  }

  for (const [name, label, keys] of COMMANDS) {
    button(label, keys, () => announce(label, editor.run(name)))
  }
  button('Link…', 'Set a link on the selection', () => {
    const href = window.prompt('Link URL (http, https, mailto or relative)')
    if (href !== null) announce('Link', editor.setLink(href))
  })
  button('Figure…', 'Insert a figure (alternative text required)', () => {
    const alt = window.prompt('Alternative text (required)') ?? ''
    announce('Figure', editor.insertFigure({ src: IMAGE, alt, caption: 'New caption' }))
  })
  button('Bold in 3 s', 'For IME checks: start a composition before it fires', () => {
    setTimeout(() => announce('Delayed bold', editor.run('bold')), 3000)
  })
  button('Show JSON', 'Canonical JSON of the document', () => {
    output.textContent = JSON.stringify(editor.getJSON(), null, 2)
  })
  button('Show Markdown', 'Markdown export', () => {
    output.textContent = editor.getMarkdown()
  })
  button('Markdown round trip', 'Export then import the Markdown', () => {
    announce('Markdown round trip', editor.setMarkdown(editor.getMarkdown()))
  })

  const dom = editor.view.dom
  dom.addEventListener('compositionstart', () => announce('Composition', 'started'))
  dom.addEventListener('compositionend', () => announce('Composition', 'ended'))
}
