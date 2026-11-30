// SPDX-License-Identifier: CECILL-C
// The quote with attribution (M2-T7; ADR 0004, section 8): a body of paragraphs with an optional
// source address, and an attribution; the WHATWG figure pattern, keys, Markdown, paste and strings.

import { DocumentError, type Editor, type NodeJSON } from '@belisama/core'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultBlockStrings, embed, figure, gallery, quote } from '../src/index.ts'
import './support/dom.ts' // first: the DOM globals exist before ProseMirror
import {
  caretIn,
  closeAll,
  compose,
  doc,
  open,
  p,
  positionOf,
  press,
  settle,
  text,
  type,
} from './support/editing.ts'

afterEach(closeAll)

const em = { type: 'em' }
const body = (cite: string | null, ...paragraphs: NodeJSON[]): NodeJSON => ({
  type: 'quote_body',
  attrs: { cite },
  content: paragraphs,
})
const attribution = (...content: Array<NodeJSON | string>): NodeJSON => ({
  type: 'quote_attribution',
  ...(content.length > 0 && {
    content: content.map((child) => (typeof child === 'string' ? text(child) : child)),
  }),
})
const q = (quoteBody: NodeJSON, quoteAttribution: NodeJSON): NodeJSON => ({
  type: 'quote',
  content: [quoteBody, quoteAttribution],
})
const SOURCE = 'https://example.org/speech'
const FULL = q(body(SOURCE, p('One'), p('Two')), attribution('— ', text('Ana', em)))
const FULL_HTML =
  '<figure class="belisama-quote"><blockquote class="belisama-quote-body" cite="https://example.org/speech"><p>One</p><p>Two</p></blockquote><figcaption class="belisama-quote-attribution">— <em>Ana</em></figcaption></figure>'
const withQuote = (options: Parameters<typeof quote>[0] = {}) => ({ extensions: quote(options) })
const parentName = (editor: Editor) => editor.view.state.selection.$from.parent.type.name

describe('FR-Q1: round trips', () => {
  it('FR-Q1: JSON, Markdown and pasted HTML come back exactly; the HTML is figure > blockquote[cite] + figcaption', () => {
    const content = doc(p('before'), FULL, p('after'))
    const editor = open(content, withQuote())
    expect(editor.getJSON()).toEqual(content)
    setMarkdown(editor, getMarkdown(editor))
    expect(editor.getJSON()).toEqual(content)
    expect(renderHTML(doc(FULL), withQuote())).toBe(FULL_HTML)
    const pasted = open(doc(p('')), withQuote())
    pasted.view.pasteHTML(FULL_HTML)
    expect(pasted.getJSON().content?.find((child) => child.type === 'quote')).toEqual(FULL)
    const plain = q(body(null, p('Hi')), attribution())
    expect(renderHTML(doc(plain), withQuote())).toBe(
      '<figure class="belisama-quote"><blockquote class="belisama-quote-body"><p>Hi</p></blockquote><figcaption class="belisama-quote-attribution"></figcaption></figure>',
    )
  })

  it('FR-Q1: a hostile source is refused like a link; another scheme follows linkProtocols', () => {
    for (const cite of [
      'javascript:alert(1)',
      'data:text/html,x',
      ' https://example.org',
      'tel:1',
    ]) {
      const editor = open(doc(p('x')), withQuote())
      expect(() => editor.setJSON(doc(q(body(cite, p('A')), attribution()))), cite).toThrow(
        DocumentError,
      )
      expect(() => renderHTML(doc(q(body(cite, p('A')), attribution())), withQuote())).toThrow(
        DocumentError,
      )
      editor.setJSON(doc(q(body(null, p('A')), attribution())))
      caretIn(editor, 'paragraph', 0)
      expect(editor.run('setQuoteSource', cite), cite).toBe('refused')
      closeAll()
    }
    const tel = open(doc(q(body('tel:1', p('A')), attribution())), {
      ...withQuote(),
      linkProtocols: ['tel'],
    })
    expect(JSON.stringify(tel.getJSON())).toContain('tel:1')
  })

  it('FR-Q1: setQuoteSource sets and removes the source from anywhere in the quote', () => {
    const editor = open(doc(q(body(null, p('A')), attribution('Ana'))), withQuote())
    caretIn(editor, 'quote_attribution', 1)
    expect(editor.run('setQuoteSource', SOURCE)).toBe('done')
    expect(editor.getJSON()).toEqual(doc(q(body(SOURCE, p('A')), attribution('Ana'))))
    caretIn(editor, 'paragraph', 0)
    expect(editor.run('setQuoteSource', null)).toBe('done')
    expect(editor.getJSON()).toEqual(doc(q(body(null, p('A')), attribution('Ana'))))
    const outside = open(doc(p('x')), withQuote())
    expect(outside.run('setQuoteSource', SOURCE)).toBe('refused')
  })

  it('FR-Q1: a foreign figure with a caption, a hostile source and a plain blockquote are not read as quotes', () => {
    const editor = open(doc(p('')), withQuote())
    editor.view.pasteHTML(
      '<figure><table><tr><td>Cell</td></tr></table><figcaption>Table caption</figcaption></figure><blockquote><p>Plain</p></blockquote>',
    )
    const json = JSON.stringify(editor.getJSON())
    expect(json).not.toContain('"quote')
    expect(json).toContain('Table caption')
    expect(json).toContain('"blockquote"')
    const stray = open(doc(p('')), withQuote())
    stray.view.pasteHTML(
      '<blockquote class="belisama-quote-body" cite="https://example.org/"><p>Stray</p></blockquote><figcaption class="belisama-quote-attribution">Loose</figcaption>',
    )
    const strayJSON = JSON.stringify(stray.getJSON())
    expect(strayJSON).not.toContain('"quote')
    expect(strayJSON).toContain('"blockquote"')
    expect(strayJSON).toContain('Loose')
    const hostile = open(doc(p('')), withQuote())
    hostile.view.pasteHTML(FULL_HTML.replace(SOURCE, 'javascript:alert(1)'))
    const kept = JSON.stringify(hostile.getJSON())
    expect(kept).not.toContain('javascript')
    expect(kept).toContain('Two')
  })
})

describe('FR-Q2: inserting and leaving a quote', () => {
  it('FR-Q2: "Quote with attribution" inserts an empty quote with the caret in its body', () => {
    const editor = open(doc(p('')), withQuote())
    type(editor, '/attribution')
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(q(body(null, p()), attribution())))
    expect(parentName(editor)).toBe('paragraph')
    expect(editor.view.state.selection.$from.node(-1).type.name).toBe('quote_body')
  })

  it('FR-Q2: Enter in the empty last paragraph of the body moves to the attribution, then Enter leaves the quote', () => {
    const editor = open(doc(q(body(null, p('One')), attribution()), p('after')), withQuote())
    caretIn(editor, 'paragraph', 'end')
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(q(body(null, p('One'), p()), attribution()), p('after')))
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(q(body(null, p('One')), attribution()), p('after')))
    expect(parentName(editor)).toBe('quote_attribution')
    type(editor, 'Ana')
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(
      doc(q(body(null, p('One')), attribution('Ana')), p(), p('after')),
    )
    expect(parentName(editor)).toBe('paragraph')
    expect(editor.view.state.selection.$from.depth).toBe(1)
  })

  it('FR-Q2: Enter in the only, empty paragraph moves to the attribution and keeps the paragraph', () => {
    const editor = open(doc(q(body(null, p()), attribution('Ana'))), withQuote())
    caretIn(editor, 'paragraph', 0)
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(q(body(null, p()), attribution('Ana'))))
    expect(parentName(editor)).toBe('quote_attribution')
    expect(editor.view.state.selection.$from.parentOffset).toBe(3)
  })

  it('FR-Q2: Backspace and Delete never merge the attribution; headings, lists and quotes stay out of the body', () => {
    const start = doc(q(body(null, p('One')), attribution('Ana')))
    const editor = open(start, withQuote())
    caretIn(editor, 'quote_attribution', 0)
    press(editor, { key: 'Backspace' })
    caretIn(editor, 'paragraph', 'end')
    press(editor, { key: 'Delete' })
    expect(editor.getJSON()).toEqual(start)
    const around = doc(p('before'), q(body(null, p('One')), attribution('Ana')), p('after'))
    const neighbours = open(around, withQuote())
    caretIn(neighbours, 'paragraph', 0, 2)
    press(neighbours, { key: 'Backspace' })
    caretIn(neighbours, 'paragraph', 'end', 0)
    press(neighbours, { key: 'Delete' })
    expect(neighbours.getJSON()).toEqual(around)
    caretIn(editor, 'paragraph', 1)
    for (const command of ['toggleBlockquote', 'toggleBulletList', 'toggleOrderedList']) {
      expect(editor.run(command), command).toBe('refused')
    }
    expect(editor.run('setHeading', 2)).toBe('refused')
    caretIn(editor, 'quote_attribution', 1)
    expect(editor.run('setParagraph')).toBe('refused')
    expect(editor.getJSON()).toEqual(start)
  })

  it('FR-Q2: Backspace at the start of an empty quote removes it', () => {
    const editor = open(doc(p('before'), q(body(null, p()), attribution())), withQuote())
    caretIn(editor, 'paragraph', 0, 1)
    expect(press(editor, { key: 'Backspace' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('before'), p()))
    const kept = open(doc(q(body(null, p()), attribution('Ana'))), withQuote())
    caretIn(kept, 'paragraph', 0)
    press(kept, { key: 'Backspace' })
    expect(JSON.stringify(kept.getJSON())).toContain('Ana')
  })

  it('FR-Q2: blocks inserted or pasted from the body go after the quote, which stays whole', async () => {
    const whole = q(body(SOURCE, p('To be or not')), attribution('Hamlet'))
    const images = async () => [{ src: '/a.png', alt: 'A' }]
    const extensions = [...quote(), figure({ pickImages: images }), gallery(), embed()]
    const at = (editor: Editor) => {
      const { view } = editor
      const pos = positionOf(editor, 'paragraph') + 1 + 'To be'.length
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)))
    }
    const quotes = (editor: Editor) =>
      (editor.getJSON().content ?? []).filter((child) => child.type === 'quote')
    for (const [name, args] of [
      ['insertQuote', []],
      ['insertFigure', [{ src: '/a.png', alt: 'A' }]],
      ['insertGallery', [[{ src: '/a.png', alt: 'A' }]]],
      ['insertEmbed', [{ url: 'https://example.org/v' }]],
    ] as const) {
      const editor = open(doc(whole, p('after')), { extensions })
      at(editor)
      expect(editor.run(name, ...args), name).toBe('done')
      expect(quotes(editor)[0], name).toEqual(whole)
      expect(editor.getJSON().content?.[0], name).toEqual(whole)
      closeAll()
    }
    const twice = q(body(SOURCE, p('To be or not'), p()), attribution('Hamlet'))
    const picked = open(doc(twice, p('after')), { extensions })
    caretIn(picked, 'paragraph', 0, 1)
    type(picked, '/image')
    press(picked, { key: 'Enter' })
    await settle()
    expect(picked.getJSON().content?.[0]).toEqual(twice)
    expect(picked.getJSON().content?.[1]?.type).toBe('figure')
    const pasted = open(doc(whole, p('after')), { extensions })
    at(pasted)
    pasted.view.pasteHTML(
      '<figure class="belisama-figure"><img src="/b.png" alt="B"><figcaption>Cap</figcaption></figure>',
    )
    expect(quotes(pasted)).toHaveLength(1)
    expect(quotes(pasted)[0]?.content?.[1]).toEqual(attribution('Hamlet'))
    expect(JSON.stringify(pasted.getJSON())).not.toContain('"figure"')
  })

  it('FR-Q2: blocks pasted into the attribution become its text, the quote whole', () => {
    const editor = open(doc(q(body(null, p('A')), attribution('Hamlet')), p('after')), withQuote())
    caretIn(editor, 'quote_attribution', 3)
    editor.view.pasteHTML('<p>one</p><p>two</p>')
    expect(editor.getJSON()).toEqual(
      doc(q(body(null, p('A')), attribution('Hamone twolet')), p('after')),
    )
  })

  it('FR-Q2: ">" in Markdown stays a blockquote', () => {
    const editor = open(doc(p('x')), withQuote())
    setMarkdown(editor, '> Plain')
    expect(editor.getJSON()).toEqual(doc({ type: 'blockquote', content: [p('Plain')] }))
  })
})

describe('FR-B2, FR-B3, FR-B5', () => {
  it('FR-B2: insertQuote and setQuoteSource during a composition wait for its end', async () => {
    const editor = open(doc(p('')), withQuote())
    compose(editor, 'compositionstart')
    expect(editor.run('insertQuote')).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p()))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(q(body(null, p()), attribution())))
    compose(editor, 'compositionstart')
    expect(editor.run('setQuoteSource', SOURCE)).toBe('queued')
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(q(body(SOURCE, p()), attribution())))
  })

  it('FR-B3: the slash label comes from the strings', () => {
    const editor = open(doc(p('')), withQuote({ strings: { slashQuote: '[s1]' } }))
    type(editor, '/')
    const labels = editor.menu.state().items.map((item) => item.label)
    expect(labels).toContain('[s1]')
    expect(labels).not.toContain(defaultBlockStrings.slashQuote)
  })

  it('FR-B5: the host validator receives the source, after the link check, on every path', () => {
    const seen: unknown[] = []
    const validate = (attrs: Readonly<Record<string, unknown>>) => {
      seen.push(attrs.cite)
      return attrs.cite === null || String(attrs.cite).startsWith('https://example.org/')
        ? null
        : 'quote: sources from example.org only'
    }
    const editor = open(doc(p('x')), withQuote({ validate }))
    expect(seen).not.toContain('javascript:alert(1)')
    const other = q(body('https://other.example/', p('A')), attribution())
    expect(() => editor.setJSON(doc(other))).toThrow(/example.org only/)
    expect(editor.run('insertQuote')).toBe('done')
    expect(editor.run('setQuoteSource', 'https://other.example/')).toBe('refused')
    expect(editor.run('setQuoteSource', SOURCE)).toBe('done')
    editor.view.pasteHTML(FULL_HTML.replace(SOURCE, 'https://other.example/'))
    expect(JSON.stringify(editor.getJSON())).not.toContain('other.example')
    setMarkdown(editor, getMarkdown(open(doc(other), withQuote())))
    expect(JSON.stringify(editor.getJSON())).not.toContain('"quote"')
  })
})
