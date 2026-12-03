// SPDX-License-Identifier: CECILL-C
// HTML import (M6-T6): `parseHTML(editor, html)` gives canonical JSON through the schema and the
// paste cleaning, from an inert document: nothing runs or loads, and the editor is not changed.
// The hostile fixtures are the paste's (FR-P1), plus the obfuscations of the OWASP XSS filter
// evasion cheat sheet that reach a schema: encoded schemes, case, white space, nested contexts.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { DocumentError, defineNode, type NodeJSON, parseHTML } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import {
  br,
  closeAll,
  countDispatches,
  doc,
  em,
  h,
  hr,
  li,
  link,
  open,
  p,
  quote,
  strong,
  text,
  ul,
} from './support/editing.ts'
import { HOSTILE_PASTE } from './support/fixtures.ts'

afterEach(closeAll)

const FORBIDDEN_TYPES = /^(script|style|iframe|object|embed|svg|math|form|input|img|image)$/i
const isUnsafeUrl = (url: string) =>
  /^(?:javascript|vbscript|file|data):/i.test(url.replace(/[\p{Cc} ]/gu, ''))
/** Unsafe addresses, forbidden node types and event-handler attributes anywhere in a document. */
function unsafe(value: unknown, key = ''): string[] {
  if (typeof value === 'string') {
    if ((key === 'href' || key === 'src') && isUnsafeUrl(value)) return [value]
    return key === 'type' && FORBIDDEN_TYPES.test(value) ? [value] : []
  }
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) =>
    /^on/i.test(k) ? [k] : unsafe(v, Array.isArray(value) ? key : k),
  )
}

describe('parseHTML', () => {
  it('reads headings, paragraphs, marks, links, lists, quotes, rules and line breaks', () => {
    const editor = open()
    const html = [
      '<h1>Title</h1><p>Some <strong>bold</strong> and <em>soft</em> text,',
      ' <a href="https://example.org/a">a link</a>.</p>',
      '<ul><li>one</li><li>two</li></ul><blockquote><p>quoted<br>line</p></blockquote><hr>',
    ].join('')
    expect(parseHTML(editor, html)).toEqual(
      doc(
        h(1, 'Title'),
        p(
          'Some ',
          text('bold', strong),
          ' and ',
          text('soft', em),
          ' text, ',
          text('a link', link('https://example.org/a')),
          '.',
        ),
        ul(li(p('one')), li(p('two'))),
        quote(p('quoted', br, 'line')),
        hr,
      ),
    )
  })

  it('gives JSON that setJSON loads, and leaves the editor unchanged meanwhile', () => {
    const editor = open(doc(p('Before')))
    const dispatched = countDispatches(editor)
    const json = parseHTML(editor, '<p>After</p>')
    expect(editor.getJSON()).toEqual(doc(p('Before')))
    expect(dispatched.count).toBe(0)
    expect(editor.setJSON(json)).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('After')))
  })

  it('gives one empty paragraph for empty markup, and a paragraph for bare text', () => {
    const editor = open()
    expect(parseHTML(editor, '')).toEqual(doc(p()))
    expect(parseHTML(editor, '<div></div>')).toEqual(doc(p()))
    expect(parseHTML(editor, 'bare text')).toEqual(doc(p('bare text')))
  })

  it('maps a heading level the editor does not allow, as paste does', () => {
    const editor = open(undefined, { headingLevels: [1, 2] })
    expect(parseHTML(editor, '<h4>Deep</h4>')).toEqual(doc(h(2, 'Deep')))
  })

  for (const [name, html] of Object.entries(HOSTILE_PASTE)) {
    it(`neutralises hostile markup: ${name}`, () => {
      const json = parseHTML(open(), html)
      expect(unsafe(json)).toEqual([])
      expect(json.type).toBe('doc')
    })
  }

  it('keeps the text of unsafe links without the link, whatever their disguise', () => {
    const html = [
      '<p><a href="javascript:alert(1)">one</a> <a href=" &#106;avascript:alert(1)">two</a>',
      ' <a href="JAVA&#x0A;SCRIPT:alert(1)">three</a> <a href="&#x6A;&#x61;vascript:x">four</a>',
      ' <a href="data:text/html;base64,PHNjcmlwdD4=">five</a> <a href="vbscript:x">six</a></p>',
    ].join('')
    expect(parseHTML(open(), html)).toEqual(doc(p('one two three four five six')))
  })

  it('drops script, style, frame, object and noscript content, keeping visible text only', () => {
    // happy-dom parses a template's content as children, which browsers do not: the end-to-end
    // journey J8 checks a template in Chromium.
    const html = [
      '<p>Kept<script>window.pwn = 1</script><style>p { color: red }</style></p>',
      '<iframe srcdoc="<p>frame</p>"></iframe><object><p>fallback</p></object>',
      '<noscript><p>noscript</p></noscript>',
    ].join('')
    expect(parseHTML(open(), html)).toEqual(doc(p('Kept')))
  })

  it('drops what fails a validator, keeping its text, as the paste cleaning does', () => {
    const note = defineNode({
      name: 'note',
      spec: {
        group: 'block',
        content: 'text*',
        attrs: { tone: { default: 'info' } },
        parseDOM: [{ tag: 'aside', getAttrs: (dom) => ({ tone: dom.getAttribute('data-tone') }) }],
        toDOM: (node) => ['aside', { 'data-tone': String(node.attrs.tone) }, 0],
      },
      markdown: 'fenced',
      validate: ({ tone }) => (tone === 'info' || tone === 'warning' ? null : 'unknown tone'),
    })
    const editor = open(undefined, { extensions: [note] })
    const json = parseHTML(
      editor,
      '<aside data-tone="warning">Careful</aside><aside data-tone="evil">Text</aside>',
    )
    const expected: NodeJSON = doc(
      { type: 'note', attrs: { tone: 'warning' }, content: [{ type: 'text', text: 'Careful' }] },
      p('Text'),
    )
    expect(json).toEqual(expected)
    // Nothing left once the refused block, which has no text, is dropped: one empty paragraph.
    expect(parseHTML(editor, '<aside data-tone="evil"></aside>')).toEqual(doc(p()))
  })

  it('never inserts the markup into the page, and runs nothing', () => {
    const editor = open()
    const before = document.body.innerHTML
    const window = testWindow as unknown as { pwn?: unknown }
    parseHTML(editor, '<img src="x" onerror="window.pwn = 1"><script>window.pwn = 2</script>')
    expect(document.body.innerHTML).toBe(before)
    expect(window.pwn).toBe(undefined)
  })

  it('refuses a value that is not a string with a DocumentError', () => {
    expect(() => parseHTML(open(), 1 as unknown as string)).toThrow(DocumentError)
  })
})
