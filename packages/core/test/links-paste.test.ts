// SPDX-License-Identifier: CECILL-C
// Links and cleaned paste (M1-T7; ADR 0003, sections 2 and 3): one allow-list for every path that
// accepts a link, and pasted HTML reduced to the schema and its validators.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { DOMParser as ProseMirrorDOMParser } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import { renderHTML } from '../src/html.ts'
import {
  ConfigurationError,
  DocumentError,
  defineMark,
  defineNode,
  type Editor,
} from '../src/index.ts'
import { closeAll, doc, link, open, p, select, text } from './support/editing.ts'
import { ALLOWED_URLS, BUILT_IN_PASTE, HOSTILE_PASTE, UNSAFE_URLS } from './support/fixtures.ts'
import { testBlock, testMark } from './support/test-block.ts'

afterEach(closeAll)

const FORBIDDEN_TAGS =
  /^(script|style|iframe|object|embed|svg|math|form|input|link|meta|base|img)$/i
/** Node types that would carry such elements; `link` is a mark here, not the HTML element. */
const FORBIDDEN_TYPES = /^(script|style|iframe|object|embed|svg|math|form|input|img|image)$/i
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'data'])

/** True for a URL that runs code or loads a document. */
const isUnsafeUrl = (url: string) =>
  /^(?:javascript|vbscript|file|data):/i.test(url.replace(/[\p{Cc} ]/gu, ''))

/** Unsafe elements, event-handler attributes and URLs in the editor's DOM. */
function unsafeMarkup(root: Element): string[] {
  const found: string[] = []
  for (const element of root.querySelectorAll('*')) {
    const tag = element.tagName.toLowerCase()
    if (FORBIDDEN_TAGS.test(tag)) found.push(tag)
    for (const { name, value } of element.attributes) {
      if (/^on/i.test(name)) found.push(`${tag}[${name}]`)
      if (URL_ATTRIBUTES.has(name) && isUnsafeUrl(value)) found.push(`${tag}[${name}=${value}]`)
    }
  }
  return found
}

/** Unsafe `href` values, and forbidden node types, anywhere in a JSON document. */
function unsafeJSON(value: unknown, key = ''): string[] {
  if (typeof value === 'string') {
    if (URL_ATTRIBUTES.has(key) && isUnsafeUrl(value)) return [value]
    return key === 'type' && FORBIDDEN_TYPES.test(value) ? [value] : []
  }
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => unsafeJSON(v, Array.isArray(value) ? key : k))
}

/** Pastes `html` after the word `Start`. */
function pasteAfterStart(html: string, editor = open(doc(p('Start')))): Editor {
  select(editor, 'Start', 5)
  editor.view.pasteHTML(html)
  return editor
}

const hrefs = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('a')].map((a) => a.getAttribute('href'))

describe('paste', () => {
  it('FR-P1: reduces each hostile fixture to the schema, keeping the text around', () => {
    for (const [name, html] of Object.entries({ ...HOSTILE_PASTE, ...BUILT_IN_PASTE })) {
      const editor = pasteAfterStart(html)
      expect(unsafeMarkup(editor.view.dom), name).toEqual([])
      expect(unsafeJSON(editor.getJSON()), name).toEqual([])
      expect(editor.view.dom.textContent, name).toContain('Start')
    }
  })

  it('FR-P1: keeps inline code, hard breaks and horizontal rules', () => {
    const types = (html: string) => JSON.stringify(pasteAfterStart(html).getJSON())
    expect(types(BUILT_IN_PASTE['inline code'] ?? '')).toContain('{"type":"code"}')
    expect(types(BUILT_IN_PASTE['hard break'] ?? '')).toContain('"hard_break"')
    expect(types(BUILT_IN_PASTE['horizontal rule'] ?? '')).toContain('"horizontal_rule"')
  })

  it('FR-P1: keeps the headings, strong and emphasis of a word-processor document', () => {
    const editor = open()
    editor.view.pasteHTML(HOSTILE_PASTE['word processor'] ?? '')
    expect(editor.view.dom.querySelector('h1')?.textContent).toBe('Report')
    expect(editor.view.dom.querySelector('strong')?.textContent).toBe('Bold')
    expect(editor.view.dom.querySelector('em')?.textContent).toBe('italic')
  })

  it('FR-P1: keeps the bold of a Google Docs fragment without making everything bold', () => {
    const editor = pasteAfterStart(HOSTILE_PASTE['google docs'] ?? '')
    expect([...editor.view.dom.querySelectorAll('strong')].map((s) => s.textContent)).toEqual([
      'bold',
    ])
  })

  it("FR-P1: reads the Google Docs wrapper's weight from its style attribute, which a Content-Security-Policy keeps out of the CSSOM", () => {
    // Under a policy without 'unsafe-inline' for styles, Chromium parses the pasted style
    // attribute but leaves `element.style` empty (found by E2E-P2, 2026-12-02).
    const rule = open().view.state.schema.marks.strong?.spec.parseDOM?.find(
      (candidate) => candidate.tag === 'b',
    ) as { getAttrs?: (dom: HTMLElement) => unknown } | undefined
    const b = (style: string) => {
      const element = document.createElement('b')
      element.setAttribute('style', style)
      Object.defineProperty(element, 'style', { value: { fontWeight: '' } })
      return element
    }
    expect(rule?.getAttrs?.(b('font-weight:normal;'))).toBe(false)
    expect(rule?.getAttrs?.(b('color: red; FONT-WEIGHT : Normal'))).toBe(false)
    // Any weight that is not bold, as the `font-weight` style rule reads them (below 500).
    for (const style of [
      'font-weight: normal !important',
      'font-weight:400',
      'font-weight: lighter',
      'font-weight: 300 ! IMPORTANT',
    ]) {
      expect(rule?.getAttrs?.(b(style)), style).toBe(false)
    }
    expect(rule?.getAttrs?.(b('font-weight: 700 !important'))).toBeNull()
    expect(rule?.getAttrs?.(b('font-weight: bolder'))).toBeNull()
    expect(rule?.getAttrs?.(b('mso-bidi-font-weight:normal'))).toBeNull()
    expect(rule?.getAttrs?.(b('font-weight: bold'))).toBeNull()
    expect(rule?.getAttrs?.(document.createElement('b'))).toBeNull()
  })

  it('FR-P1: reads bold and italic span styles from the style attribute, which a Content-Security-Policy keeps out of the CSSOM', () => {
    // Google Docs marks bold and italic words with <span style="font-weight:700"> and
    // <span style="font-style:italic">; under a policy without 'unsafe-inline' for styles,
    // Chromium leaves `element.style` empty (found by the demo's pre-check, 2026-12-02).
    const { schema } = open().view.state
    const container = document.createElement('div')
    container.innerHTML =
      '<p><b style="font-weight:normal"><span style="font-weight:700">heavy</span> ' +
      '<span style="font-style:italic">slanted</span> ' +
      '<span style="font-weight: 400; font-style: normal">plain</span> ' +
      '<span style="font-weight: bold !important; font-style: italic">both</span></b></p>'
    for (const element of container.querySelectorAll('[style]')) {
      Object.defineProperty(element, 'style', { value: { length: 0, item: () => '' } })
    }
    const parsed = ProseMirrorDOMParser.fromSchema(schema).parse(container)
    const marksOf = (word: string) => {
      let names: string[] | undefined
      parsed.descendants((node) => {
        if (node.isText && node.text?.split(' ').includes(word)) {
          names = node.marks.map((mark) => mark.type.name)
        }
      })
      return names
    }
    expect({
      heavy: marksOf('heavy'),
      slanted: marksOf('slanted'),
      plain: marksOf('plain'),
      both: marksOf('both'),
    }).toEqual({ heavy: ['strong'], slanted: ['em'], plain: [], both: ['em', 'strong'] })
  })

  it('FR-P1: drops images and keeps the text around them', () => {
    const editor = pasteAfterStart(
      '<p>before <img src="https://example.org/a.png" alt="A"> after</p>',
    )
    expect(editor.view.dom.querySelector('img')).toBeNull()
    expect(editor.view.dom.textContent).toContain('before')
    expect(editor.view.dom.textContent).toContain('after')
  })

  it('FR-X1: the test block is pasted as HTML with its attributes, and copied back the same', () => {
    const editor = open(doc(p('Start')), { extensions: [testBlock, testMark] })
    pasteAfterStart(
      '<div class="test-block" data-title="Pasted &amp; kept" data-tone="loud"></div>',
      editor,
    )
    const block = { type: 'test_block', attrs: { title: 'Pasted & kept', tone: 'loud' } }
    expect(editor.getJSON().content).toContainEqual(block)
    // What the editor copies is what it pastes: its own HTML of the block comes back unchanged.
    const other = open(doc(p('Start')), { extensions: [testBlock, testMark] })
    pasteAfterStart(renderHTML(doc(block), { extensions: [testBlock, testMark] }), other)
    expect(other.getJSON().content).toContainEqual(block)
  })

  it('FR-P1: drops a node or mark that fails its validator and keeps its text', () => {
    const editor = open(doc(p('Start')), { extensions: [testBlock, testMark] })
    pasteAfterStart(
      '<div class="test-block" data-title="" data-tone="plain">Untitled</div>' +
        '<p><mark data-colour="red">red</mark> and <mark data-colour="green">green</mark></p>',
      editor,
    )
    const saved = JSON.stringify(editor.getJSON())
    expect(saved).not.toContain('test_block')
    expect(saved).toContain('"colour":"green"')
    expect(saved).not.toContain('"colour":"red"')
    expect(editor.view.dom.textContent).toContain('red and green')
  })

  it('FR-P1: keeps the text of an invalid text block, inline node or container', () => {
    const refused = () => 'refused in this test'
    const line = defineNode({
      name: 'note_line',
      spec: {
        group: 'block',
        content: 'inline*',
        parseDOM: [{ tag: 'h6' }],
        toDOM: () => ['h6', 0],
      },
      markdown: 'fenced',
      validate: refused,
    })
    const span = defineNode({
      name: 'tagged',
      spec: {
        group: 'inline',
        inline: true,
        content: 'text*',
        parseDOM: [{ tag: 'kbd' }],
        toDOM: () => ['kbd', 0],
      },
      markdown: { loss: 'text' },
      validate: refused,
    })
    const box = defineNode({
      name: 'box',
      spec: {
        group: 'block',
        content: 'paragraph+',
        parseDOM: [{ tag: 'section' }],
        toDOM: () => ['section', 0],
      },
      markdown: 'fenced',
      validate: refused,
    })
    const editor = open(doc(p('Start')), { extensions: [line, span, box] })
    pasteAfterStart(
      '<dt>line text</dt><p>a <kbd>key</kbd> b</p><section><p>boxed</p></section>',
      editor,
    )
    const saved = JSON.stringify(editor.getJSON())
    for (const name of ['note_line', 'tagged', 'box'])
      expect(saved).not.toContain(`"type":"${name}"`)
    for (const kept of ['line text', 'key', 'boxed'])
      expect(editor.view.dom.textContent).toContain(kept)
  })

  it('FR-P1: falls back to text when cleaning leaves a container with content it refuses', () => {
    const caption = defineNode({
      name: 'caption',
      spec: {
        content: 'text*',
        attrs: { lang: { default: 'en' } },
        parseDOM: [
          { tag: 'figcaption', getAttrs: (dom) => ({ lang: dom.getAttribute('lang') ?? 'en' }) },
        ],
        toDOM: () => ['figcaption', 0],
      },
      markdown: 'fenced',
      validate: ({ lang }) => (lang === 'xx' ? 'unknown language' : null),
    })
    const figure = defineNode({
      name: 'figure_box',
      spec: {
        group: 'block',
        content: 'caption',
        parseDOM: [{ tag: 'figure' }],
        toDOM: () => ['figure', 0],
      },
      markdown: 'fenced',
    })
    const editor = open(doc(p('Start')), { extensions: [caption, figure] })
    pasteAfterStart('<p>a</p><figure><figcaption lang="xx">c</figcaption></figure><p>b</p>', editor)
    expect(() => editor.view.state.doc.check()).not.toThrow()
    expect(editor.setJSON(editor.getJSON())).toBe('done')
    expect(editor.view.dom.textContent).toContain('c')
    expect(JSON.stringify(editor.getJSON())).not.toContain('"lang":"xx"')
  })

  it('FR-P1: drops a mark whose render the registry refuses, instead of failing', () => {
    const switching = defineMark({
      name: 'switching',
      spec: {
        attrs: { unsafe: { default: false } },
        parseDOM: [{ tag: 'u', getAttrs: (dom) => ({ unsafe: dom.hasAttribute('data-unsafe') }) }],
        toDOM: (mark) => (mark.attrs.unsafe ? ['u', { onclick: 'x()' }, 0] : ['u', 0]),
      },
      markdown: { loss: 'text' },
    })
    const editor = pasteAfterStart(
      '<p><u data-unsafe>kept text</u></p>',
      open(doc(p('Start')), { extensions: [switching] }),
    )
    expect(editor.view.dom.textContent).toContain('kept text')
    expect(JSON.stringify(editor.getJSON())).not.toContain('switching')
  })
})

describe('links', () => {
  it('FR-P2: setLink accepts the allowed forms and refuses the hostile ones', () => {
    for (const href of ALLOWED_URLS) {
      const editor = open(doc(p('a link')))
      select(editor, 'link')
      expect(editor.run('setLink', href), href).toBe('done')
      expect(editor.getJSON(), href).toEqual(doc(p('a ', text('link', link(href)))))
    }
    for (const href of UNSAFE_URLS) {
      const editor = open(doc(p('a link')))
      select(editor, 'link')
      expect(editor.run('setLink', href), JSON.stringify(href)).toBe('refused')
    }
  })

  it('FR-P2: paste keeps the text of a hostile link without the link', () => {
    for (const href of UNSAFE_URLS) {
      const anchor = document.createElement('a')
      anchor.setAttribute('href', href)
      anchor.textContent = 'label'
      const editor = pasteAfterStart(`<p>${anchor.outerHTML}</p>`)
      expect(hrefs(editor), JSON.stringify(href)).toEqual([])
      expect(editor.view.dom.textContent, JSON.stringify(href)).toContain('label')
    }
    for (const href of ALLOWED_URLS) {
      expect(hrefs(pasteAfterStart(`<p><a href="${href}">label</a></p>`)), href).toEqual([href])
    }
  })

  it('FR-P2: JSON load refuses a hostile link with the typed error', () => {
    const editor = open()
    for (const href of UNSAFE_URLS) {
      expect(() => editor.setJSON(doc(p(text('x', link(href))))), JSON.stringify(href)).toThrow(
        DocumentError,
      )
    }
    for (const href of ALLOWED_URLS)
      expect(editor.setJSON(doc(p(text('x', link(href))))), href).toBe('done')
  })

  it('FR-P2: refuses an address whose percent-decoded form is hostile', () => {
    const editor = open(doc(p('a link')))
    select(editor, 'link')
    for (const href of [
      'java%09script:alert(1)',
      '%6Aavascript:alert(1)',
      '%20javascript:x',
      '%EF%BF%BDjavascript:x',
      '\uFFFDjavascript:x',
      '%6Aavascript:alert(1)%',
      '%6Aavascript:alert(1)%E0',
      'java%09script:x%',
    ]) {
      expect(editor.run('setLink', href), href).toBe('refused')
      expect(() => editor.setJSON(doc(p(text('x', link(href))))), href).toThrow(DocumentError)
    }
    for (const href of [
      '/my%20file?q=a%26b',
      'mailto:a@example.org?body=one%0Atwo',
      'https://example.org/a%20',
      '/path%0A',
    ]) {
      expect(editor.run('setLink', href), href).toBe('done')
    }
  })

  it('FR-C1: setLink sets a title, replaces an earlier link and needs a selection', () => {
    const editor = open(doc(p('a link')))
    select(editor, 'link')
    expect(editor.run('setLink', 'https://example.org/', 'Example')).toBe('done')
    expect(editor.run('setLink', '/other')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('a ', text('link', link('/other')))))
    expect(editor.run('setLink', '/x', 42)).toBe('refused')
    select(editor, 'link', 1)
    expect(editor.run('setLink', '/x')).toBe('refused')
  })
})

describe('linkProtocols (ADR 0003, section 2)', () => {
  it('adds schemes to every path that accepts a link', () => {
    const editor = open(doc(p('call')), { linkProtocols: ['tel', 'XMPP'] })
    select(editor, 'call')
    expect(editor.run('setLink', 'tel:+33100000000')).toBe('done')
    expect(editor.setJSON(doc(p(text('chat', link('xmpp:someone@example.org')))))).toBe('done')
    const pasted = open(doc(p('Start')), { linkProtocols: ['tel'] })
    expect(hrefs(pasteAfterStart('<p><a href="tel:+33100000000">call</a></p>', pasted))).toEqual([
      'tel:+33100000000',
    ])
    expect(() => editor.setJSON(doc(p(text('x', link('ftp://example.org')))))).toThrow(
      DocumentError,
    )
  })

  it('refuses a list that is not an array', () => {
    expect(() => open(undefined, { linkProtocols: 'tel' as unknown as string[] })).toThrow(
      /linkProtocols/,
    )
    expect(() => open(undefined, { headingLevels: '123' as unknown as number[] })).toThrow(
      /headingLevels/,
    )
  })

  it('refuses a scheme that runs code or reads files, and a malformed scheme', () => {
    for (const scheme of [
      'javascript',
      'JavaScript',
      'vbscript',
      'data',
      'file',
      'not a scheme',
      'tel:',
      '',
    ]) {
      expect(() => open(undefined, { linkProtocols: [scheme] }), scheme).toThrow(ConfigurationError)
      expect(() => open(undefined, { linkProtocols: [scheme] }), scheme).toThrow(/linkProtocols/)
    }
  })
})
