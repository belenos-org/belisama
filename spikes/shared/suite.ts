// SPDX-License-Identifier: CECILL-C
// One behavioural suite for both spike variants (plan, "M0 — spike"): the same feature set, the
// same fixtures and the same assertions. Assertions read the rendered DOM, the canonical JSON and
// the Markdown, never the internals of a variant.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CommandName, CreateEditor, SpikeEditor, ViewLike } from './contract.ts'
import { testWindow } from './dom.ts'
import { HOSTILE_PASTE, MARKDOWN_SAMPLE, UNSAFE_URLS } from './fixtures.ts'

/** Position of the first occurrence of `text` in the document. */
export function find(view: ViewLike, text: string): number {
  let found = -1
  view.state.doc.descendants((node, pos) => {
    if (found >= 0) return false
    const index = node.isText ? (node.text ?? '').indexOf(text) : -1
    if (index >= 0) found = pos + index
  })
  if (found < 0) throw new Error(`text not found: ${text}`)
  return found
}

/** Types `text` as the browser's input handling would: input rules first, then plain insertion. */
function type(editor: SpikeEditor, text: string): void {
  const view = editor.view as ViewLike & {
    state: { tr: { insertText(text: string, from: number, to: number): never } }
  }
  for (const char of text) {
    const { from, to } = view.state.selection
    const deflt = () => view.state.tr.insertText(char, from, to)
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, char, deflt))
    if (!handled) view.dispatch(deflt())
  }
}

type Keys = { key: string; mod?: boolean; shift?: boolean; alt?: boolean; isComposing?: boolean }

function press(editor: SpikeEditor, { key, mod, shift, alt, isComposing }: Keys): void {
  const event = new testWindow.KeyboardEvent('keydown', {
    key,
    ctrlKey: mod ?? false,
    shiftKey: shift ?? false,
    altKey: alt ?? false,
    isComposing: isComposing ?? false,
    bubbles: true,
    cancelable: true,
  })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

function compose(editor: SpikeEditor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

/** Lets the microtasks queued by the editor and by ProseMirror run. */
const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

const FORBIDDEN_TAGS = /^(script|style|iframe|object|embed|svg|math|form|link|meta|base)$/i
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href'])

/** True for a URL that runs code or loads a document: what no output may contain. */
export const isUnsafeUrl = (url: string): boolean =>
  /^(?:javascript|vbscript|file):|^data:(?!image\/(?:png|gif|jpeg|webp)[;,])/i.test(
    url.replace(/[\p{Cc} ]/gu, ''),
  )

/** Unsafe elements, event-handler attributes and URLs in the editor's DOM. */
function unsafeMarkup(root: Element): string[] {
  const found: string[] = []
  for (const element of root.querySelectorAll('*')) {
    const tag = element.tagName.toLowerCase()
    if (FORBIDDEN_TAGS.test(tag)) found.push(tag)
    if (tag === 'input' && !element.closest('figure')) found.push('input outside a figure')
    for (const { name, value } of element.attributes) {
      if (/^on/i.test(name)) found.push(`${tag}[${name}]`)
      if (URL_ATTRIBUTES.has(name) && isUnsafeUrl(value)) found.push(`${tag}[${name}=${value}]`)
    }
  }
  return found
}

/** Unsafe `href` or `src` values anywhere in a JSON document. */
function unsafeJSON(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return URL_ATTRIBUTES.has(key) && isUnsafeUrl(value) ? [value] : []
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => unsafeJSON(v, Array.isArray(value) ? key : k))
}

const json = (editor: SpikeEditor) => JSON.stringify(editor.getJSON())
const html = (editor: SpikeEditor) => editor.view.dom.innerHTML
const IMAGE = 'https://example.org/image.png'

export function describeEditorSpike(variant: string, createEditor: CreateEditor): void {
  describe(`${variant}: the non-AI rich-text editor`, () => {
    let parent: HTMLElement
    let editor: SpikeEditor
    const open = (markdown?: string) => {
      editor = createEditor({ parent, label: 'Article body', ...(markdown ? { markdown } : {}) })
      return editor
    }

    beforeEach(() => {
      parent = document.createElement('div')
      document.body.append(parent)
    })
    afterEach(() => {
      editor?.destroy()
      parent.remove()
    })

    describe('accessibility', () => {
      it('exposes a named, multi-line textbox', () => {
        const { dom } = open('Hello').view
        expect(dom.getAttribute('role')).toBe('textbox')
        expect(dom.getAttribute('aria-multiline')).toBe('true')
        expect(dom.getAttribute('aria-label')).toBe('Article body')
        expect(dom.getAttribute('contenteditable')).toBe('true')
      })

      it('renders a figure with its alternative text, a labelled alt field and a caption', () => {
        open(`![A red door](${IMAGE} "The door")`)
        const figure = editor.view.dom.querySelector('figure')
        expect(figure?.querySelector('img')?.getAttribute('alt')).toBe('A red door')
        const field = figure?.querySelector('input')
        expect(field?.getAttribute('aria-label')).toBe('Alternative text (required)')
        expect(field?.getAttribute('aria-required')).toBe('true')
        expect(field?.value).toBe('A red door')
        expect(figure?.querySelector('figcaption')?.textContent).toBe('The door')
      })
    })

    describe('text structure and inline formatting', () => {
      const cases: Array<[CommandName, string]> = [
        ['heading1', 'h1'],
        ['heading2', 'h2'],
        ['heading3', 'h3'],
        ['bulletList', 'ul > li'],
        ['orderedList', 'ol > li'],
        ['blockquote', 'blockquote > p'],
      ]
      for (const [command, selector] of cases) {
        it(`${command} toggles on and off`, () => {
          open('Hello world')
          expect(editor.run(command)).toBe('done')
          expect(editor.view.dom.querySelector(selector)?.textContent).toBe('Hello world')
          expect(editor.run(command)).toBe('done')
          expect(editor.view.dom.querySelector(selector)).toBeNull()
          expect(editor.view.dom.querySelector('p')?.textContent).toBe('Hello world')
        })
      }

      it('paragraph turns a heading back into a paragraph', () => {
        open('# Title')
        expect(editor.run('paragraph')).toBe('done')
        expect(html(editor)).toBe('<p>Title</p>')
      })

      it('switches a list between bullet and ordered', () => {
        open('- one\n- two')
        expect(editor.run('orderedList')).toBe('done')
        expect(editor.view.dom.querySelectorAll('ol > li')).toHaveLength(2)
        expect(editor.view.dom.querySelector('ul')).toBeNull()
      })

      for (const [command, tag] of [
        ['bold', 'strong'],
        ['italic', 'em'],
      ] as const) {
        it(`${command} marks the selection`, () => {
          open('Hello world')
          const from = find(editor.view, 'world')
          editor.select(from, from + 5)
          expect(editor.run(command)).toBe('done')
          expect(editor.view.dom.querySelector(tag)?.textContent).toBe('world')
        })
      }
    })

    describe('links', () => {
      const linkWorld = (href: string) => {
        open('Hello world')
        const from = find(editor.view, 'world')
        editor.select(from, from + 5)
        return editor.setLink(href)
      }

      for (const href of ['https://example.org/a?b=c#d', 'http://example.org', 'mailto:a@b.c']) {
        it(`accepts ${href}`, () => {
          expect(linkWorld(href)).toBe('done')
          expect(editor.view.dom.querySelector('a')?.getAttribute('href')).toBe(href)
        })
      }

      for (const href of ['/relative/path', '#anchor']) {
        it(`accepts the relative URL ${href}`, () => {
          expect(linkWorld(href)).toBe('done')
        })
      }

      for (const href of UNSAFE_URLS) {
        it(`refuses ${JSON.stringify(href)}`, () => {
          open('Hello world')
          const before = json(editor)
          const from = find(editor.view, 'world')
          editor.select(from, from + 5)
          expect(editor.setLink(href)).toBe('refused')
          expect(json(editor)).toBe(before)
        })
      }
    })

    describe('figure', () => {
      it('inserts a figure with a caption', () => {
        open('Hello')
        expect(editor.insertFigure({ src: IMAGE, alt: 'A door', caption: 'Caption' })).toBe('done')
        const figure = editor.view.dom.querySelector('figure')
        expect(figure?.querySelector('img')?.getAttribute('src')).toBe(IMAGE)
        expect(figure?.querySelector('figcaption')?.textContent).toBe('Caption')
      })

      it('refuses a figure without alternative text', () => {
        open('Hello')
        expect(editor.insertFigure({ src: IMAGE, alt: '' })).toBe('refused')
        expect(editor.insertFigure({ src: IMAGE, alt: '   ' })).toBe('refused')
        expect(editor.view.dom.querySelector('figure')).toBeNull()
      })

      for (const src of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>']) {
        it(`refuses the image source ${src}`, () => {
          open('Hello')
          expect(editor.insertFigure({ src, alt: 'x' })).toBe('refused')
        })
      }

      it('accepts a data URL of a raster image', () => {
        open('Hello')
        expect(editor.insertFigure({ src: 'data:image/png;base64,iVBORw0KGgo=', alt: 'x' })).toBe(
          'done',
        )
      })

      it('edits the alternative text through its field and refuses an empty one', () => {
        open(`![Old](${IMAGE})`)
        const field = editor.view.dom.querySelector('figure input') as HTMLInputElement
        field.value = 'New alternative'
        field.dispatchEvent(new testWindow.Event('change', { bubbles: true }) as unknown as Event)
        expect(json(editor)).toContain('"alt":"New alternative"')
        expect(editor.view.dom.querySelector('figure img')?.getAttribute('alt')).toBe(
          'New alternative',
        )
        field.value = ' '
        field.dispatchEvent(new testWindow.Event('change', { bubbles: true }) as unknown as Event)
        expect(json(editor)).toContain('"alt":"New alternative"')
        expect(field.getAttribute('aria-invalid')).toBe('true')
      })

      it('leaves the caption with Enter, into a new paragraph after the figure', () => {
        open(`![Alt](${IMAGE} "Caption")`)
        const at = find(editor.view, 'Caption')
        editor.select(at + 'Caption'.length)
        press(editor, { key: 'Enter' })
        type(editor, 'After')
        expect(html(editor)).toMatch(/<\/figure><p>After<\/p>$/)
        expect(editor.view.dom.querySelector('figcaption')?.textContent).toBe('Caption')
      })
    })

    describe('undo and redo', () => {
      const changes: Array<[string, (e: SpikeEditor) => unknown]> = [
        ...(
          [
            'bold',
            'italic',
            'paragraph',
            'heading1',
            'heading2',
            'heading3',
            'bulletList',
            'orderedList',
            'blockquote',
          ] as const
        ).map((c): [string, (e: SpikeEditor) => unknown] => [c, (e) => e.run(c)]),
        ['setLink', (e) => e.setLink('https://example.org')],
        ['insertFigure', (e) => e.insertFigure({ src: IMAGE, alt: 'A', caption: 'C' })],
      ]
      for (const [name, change] of changes) {
        it(`one undo step reverses ${name}, and redo restores it`, () => {
          open(name === 'paragraph' ? '## Hello world' : 'Hello world')
          const from = find(editor.view, 'world')
          editor.select(from, from + 5)
          const before = json(editor)
          expect(change(editor)).toBe('done')
          const after = json(editor)
          expect(after).not.toBe(before)
          expect(editor.run('undo')).toBe('done')
          expect(json(editor)).toBe(before)
          expect(editor.run('redo')).toBe('done')
          expect(json(editor)).toBe(after)
        })
      }
    })

    describe('keyboard', () => {
      const shortcuts: Array<[string, Keys, string]> = [
        ['Mod-b', { key: 'b', mod: true }, 'strong'],
        ['Mod-i', { key: 'i', mod: true }, 'em'],
        ['Mod-Alt-1', { key: '1', mod: true, alt: true }, 'h1'],
        ['Mod-Alt-2', { key: '2', mod: true, alt: true }, 'h2'],
        ['Mod-Alt-3', { key: '3', mod: true, alt: true }, 'h3'],
        ['Mod-Shift-8', { key: '8', mod: true, shift: true }, 'ul'],
        ['Mod-Shift-7', { key: '7', mod: true, shift: true }, 'ol'],
        ['Mod-Shift-b', { key: 'b', mod: true, shift: true }, 'blockquote'],
      ]
      for (const [name, keys, selector] of shortcuts) {
        it(`${name} applies ${selector}`, () => {
          open('Hello world')
          editor.select(1, 6)
          press(editor, keys)
          expect(editor.view.dom.querySelector(selector)).not.toBeNull()
        })
      }

      it('Mod-Alt-0 sets a paragraph, Mod-z undoes and Mod-Shift-z and Mod-y redo', () => {
        open('# Hello')
        const heading = json(editor)
        press(editor, { key: '0', mod: true, alt: true })
        const paragraph = json(editor)
        expect(html(editor)).toBe('<p>Hello</p>')
        press(editor, { key: 'z', mod: true })
        expect(json(editor)).toBe(heading)
        press(editor, { key: 'z', mod: true, shift: true })
        expect(json(editor)).toBe(paragraph)
        press(editor, { key: 'z', mod: true })
        press(editor, { key: 'y', mod: true })
        expect(json(editor)).toBe(paragraph)
      })

      it('Enter splits a list item, Tab nests it and Shift-Tab lifts it back', () => {
        open('- one')
        editor.select(find(editor.view, 'one') + 3)
        press(editor, { key: 'Enter' })
        type(editor, 'two')
        expect(editor.view.dom.querySelectorAll('ul > li')).toHaveLength(2)
        press(editor, { key: 'Tab' })
        expect(editor.view.dom.querySelector('li ul > li')?.textContent).toBe('two')
        press(editor, { key: 'Tab', shift: true })
        expect(editor.view.dom.querySelector('li ul')).toBeNull()
      })

      const rules: Array<[string, string, string]> = [
        ['# ', 'h1', 'Title'],
        ['## ', 'h2', 'Title'],
        ['### ', 'h3', 'Title'],
        ['- ', 'ul > li', 'Title'],
        ['* ', 'ul > li', 'Title'],
        ['1. ', 'ol > li', 'Title'],
        ['> ', 'blockquote', 'Title'],
        ['**Title**', 'strong', 'Title'],
        ['__Title__', 'strong', 'Title'],
        ['*Title*', 'em', 'Title'],
        ['_Title_', 'em', 'Title'],
      ]
      for (const [input, selector, text] of rules) {
        it(`the input rule ${JSON.stringify(input)} makes ${selector}`, () => {
          open()
          type(editor, /[*_]$/.test(input) ? input : `${input}${text}`)
          expect(editor.view.dom.querySelector(selector)?.textContent).toBe(text)
        })
      }

      it('Backspace right after an input rule undoes the rule', () => {
        open()
        type(editor, '# ')
        expect(editor.view.dom.querySelector('h1')).not.toBeNull()
        press(editor, { key: 'Backspace' })
        expect(editor.view.dom.querySelector('h1')).toBeNull()
        expect(html(editor)).toBe('<p># </p>')
      })
    })

    describe('IME composition', () => {
      it('dispatches nothing and queues every programmatic change during a composition', async () => {
        open('Hello world')
        const view = editor.view as ViewLike & { dispatch(tr: never): void }
        const dispatch = view.dispatch.bind(view)
        let dispatched = 0
        view.dispatch = (tr: never) => {
          dispatched++
          dispatch(tr)
        }
        const from = find(view, 'world')
        editor.select(from, from + 5)
        const before = json(editor)
        dispatched = 0

        compose(editor, 'compositionstart')
        expect(view.composing).toBe(true)
        expect(editor.run('bold')).toBe('queued')
        expect(editor.setLink('https://example.org')).toBe('queued')
        press(editor, { key: 'i', mod: true, isComposing: true })
        press(editor, { key: 'Enter', isComposing: true })
        const handled = view.someProp('handleTextInput', (f) =>
          f(view, 1, 1, ' ', () => {
            throw new Error('no default insertion here')
          }),
        )
        expect(handled).toBeFalsy()
        expect(dispatched).toBe(0)
        expect(json(editor)).toBe(before)

        compose(editor, 'compositionend')
        expect(view.composing).toBe(false)
        await settle()
        expect(editor.view.dom.querySelector('strong')?.textContent).toBe('world')
        expect(editor.view.dom.querySelector('a')?.textContent).toBe('world')
        expect(editor.view.dom.querySelector('em')).toBeNull()
      })

      it('queues insertions and document replacements, then runs them in order', async () => {
        open('Hello')
        const original = editor.getJSON()
        compose(editor, 'compositionstart')
        expect(editor.insertFigure({ src: IMAGE, alt: 'A' })).toBe('queued')
        expect(editor.setJSON(original)).toBe('queued')
        expect(editor.setMarkdown('# Replaced')).toBe('queued')
        expect(html(editor)).toBe('<p>Hello</p>')
        compose(editor, 'compositionend')
        await settle()
        expect(html(editor)).toBe('<h1>Replaced</h1>')
      })

      it('still refuses an invalid document during a composition', () => {
        open('Hello')
        compose(editor, 'compositionstart')
        expect(() => editor.setJSON({ type: 'nope' })).toThrow(
          expect.objectContaining({ name: 'InvalidDocumentError' }),
        )
      })
    })

    describe('paste', () => {
      for (const [name, fixture] of Object.entries(HOSTILE_PASTE)) {
        it(`reduces hostile HTML to the schema: ${name}`, () => {
          open('Start')
          editor.select(find(editor.view, 'Start') + 5)
          editor.view.pasteHTML(fixture)
          expect(unsafeMarkup(editor.view.dom)).toEqual([])
          expect(unsafeJSON(editor.getJSON())).toEqual([])
          expect(editor.view.dom.textContent).toContain('Start')
        })
      }

      it('keeps the structure of a word-processor document', () => {
        open()
        editor.view.pasteHTML(HOSTILE_PASTE['word processor'] ?? '')
        expect(editor.view.dom.querySelector('h1')?.textContent).toBe('Report')
        expect(editor.view.dom.querySelector('strong')?.textContent).toBe('Bold')
        expect(editor.view.dom.querySelector('em')?.textContent).toBe('italic')
      })

      it('keeps the bold of a Google Docs fragment without making everything bold', () => {
        open('Start')
        editor.view.pasteHTML(HOSTILE_PASTE['google docs'] ?? '')
        expect([...editor.view.dom.querySelectorAll('strong')].map((s) => s.textContent)).toEqual([
          'bold',
        ])
      })

      it('keeps safe links and figures with alternative text, drops the others', () => {
        open('Start')
        editor.view.pasteHTML(HOSTILE_PASTE['web page'] ?? '')
        expect(
          [...editor.view.dom.querySelectorAll('a')].map((a) => a.getAttribute('href')),
        ).toEqual(['https://example.org/safe'])
        expect(
          [...editor.view.dom.querySelectorAll('figure img')].map((i) => i.getAttribute('alt')),
        ).toEqual(['A safe image'])
      })
    })

    describe('canonical JSON', () => {
      it('gives back identical JSON after loading it', () => {
        open(MARKDOWN_SAMPLE)
        const saved = json(editor)
        expect(editor.setJSON(JSON.parse(saved))).toBe('done')
        expect(json(editor)).toBe(saved)
      })

      const mutate = (edit: (node: Record<string, unknown>) => boolean) => {
        const doc = editor.getJSON() as Record<string, unknown>
        const visit = (node: Record<string, unknown>): boolean =>
          edit(node) ||
          ((node.content as Record<string, unknown>[] | undefined) ?? []).some(visit) ||
          ((node.marks as Record<string, unknown>[] | undefined) ?? []).some(visit)
        expect(visit(doc)).toBe(true)
        return doc
      }
      const attrs = (node: Record<string, unknown>) => (node.attrs ?? {}) as Record<string, unknown>

      /** Each edit returns true once it has changed the node it looks for. */
      const set = (node: Record<string, unknown>, key: string, value: unknown) => {
        node[key] = value
        return true
      }
      const invalid: Array<[string, (node: Record<string, unknown>) => boolean]> = [
        ['an unknown node type', (n) => n.type === 'paragraph' && set(n, 'type', 'script')],
        [
          'a figure with empty alternative text',
          (n) => 'alt' in attrs(n) && set(attrs(n), 'alt', ''),
        ],
        [
          'a figure with an unsafe source',
          (n) => 'alt' in attrs(n) && set(attrs(n), 'src', 'javascript:alert(1)'),
        ],
        [
          'a link with an unsafe protocol',
          (n) => 'href' in attrs(n) && set(attrs(n), 'href', 'javascript:alert(1)'),
        ],
        [
          'a heading level outside 1 to 3',
          (n) => n.type === 'heading' && set(attrs(n), 'level', 7),
        ],
        [
          'text directly in the document',
          (n) => n.type === 'doc' && set(n, 'content', [{ type: 'text', text: 'x' }]),
        ],
      ]
      for (const [name, edit] of invalid) {
        it(`refuses ${name} with a typed error`, () => {
          open(MARKDOWN_SAMPLE)
          const before = json(editor)
          expect(() => editor.setJSON(mutate(edit))).toThrow(
            expect.objectContaining({ name: 'InvalidDocumentError' }),
          )
          expect(json(editor)).toBe(before)
        })
      }

      for (const value of [null, 'doc', 42, [], { content: [] }]) {
        it(`refuses ${JSON.stringify(value)}`, () => {
          open('Hello')
          expect(() => editor.setJSON(value)).toThrow(
            expect.objectContaining({ name: 'InvalidDocumentError' }),
          )
        })
      }
    })

    describe('Markdown', () => {
      it('gives back the same document after export then import', () => {
        open(MARKDOWN_SAMPLE)
        const first = json(editor)
        const markdown = editor.getMarkdown()
        expect(editor.setMarkdown(markdown)).toBe('done')
        expect(json(editor)).toBe(first)
        expect(editor.getMarkdown()).toBe(markdown)
      })

      it('round-trips escaped characters, link titles and figure captions with quotes', () => {
        open(
          [
            'Stars \\*not emphasis\\* and \\_under\\_ and \\[brackets\\] and `code`.',
            '',
            '[titled](https://example.org/t "A title")',
            '',
            '![Alt \\[1\\]](https://example.org/a%20b.png "Say \\"hi\\" \\\\ back")',
          ].join('\n'),
        )
        const first = json(editor)
        expect(editor.setMarkdown(editor.getMarkdown())).toBe('done')
        expect(json(editor)).toBe(first)
        expect(editor.view.dom.querySelector('figcaption')?.textContent).toBe('Say "hi" \\ back')
        expect(editor.view.dom.textContent).toContain('and code.')
        expect(editor.view.dom.querySelector('figure img')?.getAttribute('alt')).toBe('Alt [1]')
      })

      it('imports headings of level 4 to 6 as level 3 (documented loss)', () => {
        open('#### Deep\n\n###### Deeper')
        expect(html(editor)).toBe('<h3>Deep</h3><h3>Deeper</h3>')
      })

      it('imports every node and mark of the set', () => {
        open(MARKDOWN_SAMPLE)
        for (const selector of [
          'h1',
          'h2',
          'h3',
          'strong',
          'em',
          'a[href="https://example.org/"]',
          'ul > li',
          'ol > li',
          'blockquote > p',
          'figure img[alt="A red door"]',
          'figcaption',
        ]) {
          expect(editor.view.dom.querySelector(selector), selector).not.toBeNull()
        }
      })

      it('never turns imported Markdown into raw HTML or unsafe links', () => {
        open(
          [
            '<script>alert(1)</script>',
            '',
            '<img src=x onerror=alert(1)>',
            '',
            '[a](javascript:alert(1)) [b](JAVASCRIPT:alert(1)) [c](data:text/html,x)',
            '',
            '![x](javascript:alert(1))',
          ].join('\n'),
        )
        expect(unsafeMarkup(editor.view.dom)).toEqual([])
        expect(unsafeJSON(editor.getJSON())).toEqual([])
        expect(editor.view.dom.querySelector('a')).toBeNull()
        expect(editor.view.dom.querySelector('img')).toBeNull()
      })
    })
  })
}
