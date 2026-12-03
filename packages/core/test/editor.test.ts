// SPDX-License-Identifier: CECILL-C
// The tracer bullet of M1 (M1-T3): an editor on a DOM element, canonical JSON in and out, a
// change listener, the strings port, the editable area's accessibility and destruction.
import './support/dom.ts'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  createEditor,
  DocumentError,
  defaultStrings,
  type Editor,
  type EditorOptions,
  type Strings,
} from '../src/index.ts'

const paragraphs = (...texts: string[]) => ({
  type: 'doc',
  content: texts.map((text) =>
    text === '' ? { type: 'paragraph' } : { type: 'paragraph', content: [{ type: 'text', text }] },
  ),
})

const withText = (text: object) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [text] }],
})

let mount: HTMLElement
let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
  mount?.remove()
})

function open(options: Partial<EditorOptions> = {}): Editor {
  mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  editor = createEditor({ mount, ...options })
  return editor
}

describe('createEditor', () => {
  it('FR-G3: gives the editable area the textbox role, multi-line, named by the host', () => {
    const { view } = open({ strings: { editorLabel: "Corps de l'article" } })
    expect(view.dom.parentElement).toBe(mount)
    expect(view.dom.getAttribute('role')).toBe('textbox')
    expect(view.dom.getAttribute('aria-multiline')).toBe('true')
    expect(view.dom.getAttribute('aria-label')).toBe("Corps de l'article")
    expect(view.dom.getAttribute('contenteditable')).toBe('true')
  })

  it('FR-G2: shows no default string when the host supplies every string', () => {
    const strings = Object.fromEntries(
      Object.entries(defaultStrings).map(([key, value]) => [
        key,
        typeof value === 'string' ? `[${key.toLowerCase()}]` : () => `[${key.toLowerCase()}]`,
      ]),
    ) as unknown as Strings
    const { view } = open({ strings })
    expect(view.dom.getAttribute('aria-label')).toBe('[editorlabel]')
    for (const value of Object.values(defaultStrings)) {
      // The empty default placeholder shows nothing, and any text contains the empty string.
      if (typeof value === 'string' && value !== '') expect(mount.outerHTML).not.toContain(value)
    }
  })

  it('uses English default strings when the host supplies none', () => {
    expect(open().view.dom.getAttribute('aria-label')).toBe('Rich-text editor')
  })

  it('starts from the canonical JSON the host supplies, or from one empty paragraph', () => {
    expect(open({ content: paragraphs('Hello', 'World') }).getJSON()).toEqual(
      paragraphs('Hello', 'World'),
    )
    editor?.destroy()
    expect(open().getJSON()).toEqual(paragraphs(''))
  })

  it('FR-J3: refuses invalid initial content with the typed error, before touching the DOM', () => {
    const host = document.createElement('div')
    host.id = 'article'
    expect(() => createEditor({ mount: host, content: { type: 'doc', content: [] } })).toThrow(
      DocumentError,
    )
    expect(host.childNodes.length).toBe(0)
  })

  it('ADR 0003 §6: takes its id prefix from the host or from the mount element, else refuses', () => {
    expect(open({ idPrefix: 'body' }).idPrefix).toBe('body')
    editor?.destroy()
    expect(open().idPrefix).toBe('article')
    const anonymous = document.createElement('div')
    expect(() => createEditor({ mount: anonymous })).toThrow(ConfigurationError)
    expect(anonymous.childNodes.length).toBe(0)
  })

  it('removes everything it added to the mount element when destroyed', () => {
    open().destroy()
    editor = undefined
    expect(mount.childNodes.length).toBe(0)
  })
})

describe('canonical JSON', () => {
  it('FR-J2: returns a copy that the host may mutate without touching the editor', () => {
    const editor = open({ content: paragraphs('Hello') })
    const copy = editor.getJSON() as { content: Array<{ content: Array<{ text: string }> }> }
    const text = copy.content[0]?.content[0]
    if (text) text.text = 'Mutated'
    copy.content.push({ content: [] })
    expect(editor.getJSON()).toEqual(paragraphs('Hello'))
    expect(editor.view.state.doc.textContent).toBe('Hello')
  })

  it('loads a valid document with setJSON', () => {
    const editor = open({ content: paragraphs('Before') })
    expect(editor.setJSON(paragraphs('After', 'Second'))).toBe('done')
    expect(editor.getJSON()).toEqual(paragraphs('After', 'Second'))
  })

  const invalid: Array<[string, unknown]> = [
    ['an unknown node type', { type: 'doc', content: [{ type: 'script', content: [] }] }],
    ['text directly in the document', { type: 'doc', content: [{ type: 'text', text: 'x' }] }],
    ['an empty document', { type: 'doc', content: [] }],
    ['a paragraph as the top node', { type: 'paragraph' }],
    ['an unknown mark', withText({ type: 'text', text: 'x', marks: [{ type: 'blink' }] })],
    ['an empty text node', withText({ type: 'text', text: '' })],
  ]
  for (const [name, json] of invalid) {
    it(`FR-J3: refuses ${name} with the typed error, leaving the editor unchanged`, () => {
      const changes: number[] = []
      const editor = open({ content: paragraphs('Kept'), onChange: () => changes.push(1) })
      const state = editor.view.state
      expect(() => editor.setJSON(json)).toThrow(DocumentError)
      expect(editor.view.state).toBe(state)
      expect(changes).toEqual([])
    })
  }

  for (const value of [null, 'doc', 42, [], { content: [] }, undefined]) {
    it(`FR-J3: refuses the non-document ${JSON.stringify(value)}`, () => {
      const editor = open({ content: paragraphs('Kept') })
      expect(() => editor.setJSON(value)).toThrow(
        expect.objectContaining({ name: 'DocumentError' }),
      )
      expect(editor.getJSON()).toEqual(paragraphs('Kept'))
    })
  }
})

describe('change listener', () => {
  it('FR-J4: is called once for a transaction that changes the document, not for a selection', () => {
    const calls: Editor[] = []
    const editor = open({ content: paragraphs('Hello'), onChange: (e) => calls.push(e) })
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
    expect(calls).toEqual([])
    view.dispatch(view.state.tr.insertText('!', 6))
    expect(calls).toEqual([editor])
    expect(editor.getJSON()).toEqual(paragraphs('Hello!'))
  })

  it('is not called when the host itself loads a document with setJSON', () => {
    const calls: number[] = []
    const editor = open({ onChange: () => calls.push(1) })
    editor.setJSON(paragraphs('Loaded'))
    expect(calls).toEqual([])
  })
})
