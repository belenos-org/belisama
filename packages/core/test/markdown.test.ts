// SPDX-License-Identifier: CECILL-C
// The Markdown entry (M1-T8; ADR 0003, section 4): CommonMark through prosemirror-markdown, raw
// HTML off, the built-in mappings, fenced blocks and documented losses.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { defineNode, type NodeJSON } from '../src/index.ts'
import { getMarkdown, markdownCodec, setMarkdown } from '../src/markdown.ts'
import { testWindow } from './support/dom.ts'
import {
  br,
  closeAll,
  code,
  doc,
  em,
  h,
  hr,
  li,
  link,
  ol,
  open,
  p,
  quote,
  select,
  strong,
  text,
  ul,
} from './support/editing.ts'
import { UNSAFE_URLS } from './support/fixtures.ts'
import { testBlock, testMark } from './support/test-block.ts'

afterEach(closeAll)

const block = (title: string, tone = 'plain'): NodeJSON => ({
  type: 'test_block',
  attrs: { title, tone },
})

/** Every built-in node and mark, and the test block. */
const EVERYTHING = doc(
  h(1, 'Title'),
  h(2, 'Section'),
  h(3, 'Part'),
  p(
    'Plain ',
    text('strong', strong),
    ' ',
    text('em', em),
    ' ',
    text('f()', code),
    ' and ',
    text('a link', link('https://example.org/', 'Example')),
  ),
  p('Line', br, 'Next line'),
  quote(p('Quoted'), p('Twice')),
  ul(li(p('First')), li(p('Second'), ul(li(p('Nested'))))),
  { ...ol(li(p('Five')), li(p('Six'))), attrs: { order: 5 } },
  hr,
  block('Fenced "quotes" and ```backticks```', 'loud'),
  p('After'),
)

describe('Markdown', () => {
  it('FR-M1: exports then imports every built-in node and mark, and the test block, unchanged', () => {
    const editor = open(EVERYTHING, { extensions: [testBlock, testMark] })
    const markdown = getMarkdown(editor)
    expect(markdown).toContain('```belisama:test_block')
    const other = open(undefined, { extensions: [testBlock, testMark] })
    expect(setMarkdown(other, markdown)).toBe('done')
    expect(other.getJSON()).toEqual(EVERYTHING)
  })

  it('FR-M1: a `!` before a link, across blocks, breaks, code and marks, never makes an image (belisama-d2c)', () => {
    const to = link('https://e.example')
    const BANGS = doc(
      p('Ends with a bang!'),
      p(text('l', to), ' starts with a link'),
      p('line!', br, text('m', to)),
      p(text('code!', code), text('n', to)),
      p(text('strong!', strong), text('o', to)),
      p('glued!', text('q', to)),
      quote(p('quoted!')),
      ul(li(p('item!')), li(p(text('r', to)))),
      h(2, 'Heading!'),
      p(text('s', to)),
    )
    const editor = open(BANGS)
    const markdown = getMarkdown(editor)
    expect(markdown).not.toMatch(/(^|[^\\])!\[/)
    expect(markdown).toContain('glued\\![q](https://e.example)')
    const other = open()
    expect(setMarkdown(other, markdown)).toBe('done')
    expect(other.getJSON()).toEqual(BANGS)
  })

  it('FR-M1: maps heading levels above the configured maximum to the deepest allowed level', () => {
    const editor = open(undefined, { headingLevels: [1, 3] })
    setMarkdown(editor, '# One\n\n## Two\n\n#### Four\n')
    expect(editor.getJSON()).toEqual(doc(h(1, 'One'), h(3, 'Two'), h(3, 'Four')))
  })

  it('FR-M1: writes a declared loss as plain text', () => {
    const editor = open(
      doc(p(text('lit', { type: 'test_highlight', attrs: { colour: 'green' } }))),
      {
        extensions: [testMark],
      },
    )
    expect(getMarkdown(editor)).toBe('lit')
  })

  it('FR-M2: keeps the text of what the schema lacks, and lets no raw HTML in', () => {
    const editor = open()
    const markdown = [
      '```js',
      'const x = 1',
      '```',
      '',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '<script>alert(1)</script>',
      '',
      'Some ~~struck~~ text with <b onclick="x()">raw</b> HTML and ![an image](https://example.org/a.png) inside.',
    ].join('\n')
    expect(setMarkdown(editor, markdown)).toBe('done')
    const content = editor.view.dom.textContent ?? ''
    for (const kept of [
      'const x = 1',
      '| a | b |',
      '~~struck~~',
      'an image',
      'inside.',
      'alert(1)',
    ]) {
      expect(content).toContain(kept)
    }
    for (const tag of ['script', 'b', 'img', 'table', 'pre', 's', 'del']) {
      expect(editor.view.dom.querySelector(tag), tag).toBeNull()
    }
    expect(JSON.stringify(editor.getJSON())).not.toMatch(/"type":"(?!doc|paragraph|text)\w+"/)
  })

  it('FR-M2: keeps an invalid or unknown fenced block as a paragraph of its text', () => {
    const editor = open(undefined, { extensions: [testBlock] })
    const fence = (info: string, body: string) => `\`\`\`${info}\n${body}\n\`\`\`\n`
    for (const markdown of [
      fence('belisama:test_block', '{"attrs":{"title":"","tone":"plain"}}'),
      fence('belisama:test_block', 'not JSON'),
      fence('belisama:no_such_block', '{"attrs":{}}'),
      fence('belisama:paragraph', '{"content":[{"type":"text","text":"x"}]}'),
    ]) {
      expect(setMarkdown(editor, markdown), markdown).toBe('done')
      expect(JSON.stringify(editor.getJSON()), markdown).not.toContain('test_block"')
      expect(editor.getJSON().content?.[0]?.type, markdown).toBe('paragraph')
    }
  })

  it('FR-P2: Markdown import keeps the text of a hostile link without the link', () => {
    const editor = open()
    for (const href of [...UNSAFE_URLS, 'ftp://example.org/']) {
      setMarkdown(editor, `[label](<${href}>) and [two](${href})`)
      expect(editor.view.dom.querySelector('a'), JSON.stringify(href)).toBeNull()
      expect(editor.view.dom.textContent, JSON.stringify(href)).toContain('label')
    }
    setMarkdown(editor, '[label](https://example.org/)')
    expect(editor.view.dom.querySelector('a')?.getAttribute('href')).toBe('https://example.org/')
  })

  it('FR-C4: loading Markdown is not undoable', () => {
    const editor = open(doc(p('Draft')))
    select(editor, 'Draft')
    editor.run('toggleStrong')
    expect(setMarkdown(editor, 'Loaded')).toBe('done')
    expect(editor.run('undo')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('Loaded')))
  })

  it('FR-I1: loading Markdown during a composition is queued', async () => {
    const editor = open(doc(p('Draft')))
    editor.view.dom.dispatchEvent(
      new testWindow.CompositionEvent('compositionstart', { bubbles: true }) as unknown as Event,
    )
    expect(setMarkdown(editor, 'Loaded')).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p('Draft')))
    editor.view.dom.dispatchEvent(
      new testWindow.CompositionEvent('compositionend', { bubbles: true }) as unknown as Event,
    )
    for (let i = 0; i < 3; i++) await Promise.resolve()
    expect(editor.getJSON()).toEqual(doc(p('Loaded')))
  })

  it('FR-M1: uses a custom mapping, which may take the tokens of code blocks', () => {
    const codeText = defineNode({
      name: 'code_text',
      spec: {
        group: 'block',
        content: 'text*',
        marks: '',
        code: true,
        toDOM: () => ['pre', ['code', 0]],
      },
      markdown: {
        parse: {
          code_block: { block: 'code_text', noCloseToken: true },
          fence: { block: 'code_text', noCloseToken: true },
        },
        serialize: (
          state: {
            write(text: string): void
            text(text: string, escaped: boolean): void
            closeBlock(node: unknown): void
          },
          node: { textContent: string },
        ) => {
          state.write('```\n')
          state.text(node.textContent, false)
          state.write('\n```')
          state.closeBlock(node)
        },
      },
    })
    const editor = open(undefined, { extensions: [codeText] })
    setMarkdown(editor, '```\nlet x = 1\n```\n\n    indented()\n')
    expect(editor.getJSON()).toEqual(
      doc(
        { type: 'code_text', content: [text('let x = 1')] },
        { type: 'code_text', content: [text('indented()')] },
      ),
    )
    expect(getMarkdown(editor)).toBe('```\nlet x = 1\n```\n\n```\nindented()\n```')
  })

  it('FR-M2: never throws nor loses text for a fenced block placed where its node may not go', () => {
    const other = defineNode({
      name: 'other',
      spec: { group: 'other', atom: true, toDOM: () => ['div'] },
      markdown: 'fenced',
    })
    const holder = defineNode({
      name: 'holder',
      spec: { group: 'block', content: 'other', toDOM: () => ['div', 0] },
      markdown: 'fenced',
    })
    const editor = open(undefined, { extensions: [testBlock, other, holder] })
    const fence = (name: string, body: string) => `\`\`\`belisama:${name}\n${body}\n\`\`\`\n`
    const valid = fence('test_block', '{"attrs":{"title":"Kept","tone":"plain"}}')
    const nested = fence('other', '{}').replace(/\n(?=.)/g, '\n  ')
    for (const markdown of [
      `Before\n\n${fence('other', '{}')}\n${valid}\nAfter`,
      `- item\n\n  ${nested}\n${valid}`,
    ]) {
      expect(setMarkdown(editor, markdown), markdown).toBe('done')
      const content = editor.view.dom.textContent ?? ''
      for (const kept of markdown.startsWith('Before') ? ['Before', 'After'] : ['item'])
        expect(content, markdown).toContain(kept)
    }
  })

  it('FR-M1: escapes text that Markdown would read as HTML or an entity, and keeps links with spaces', () => {
    const tricky = doc(
      p('<img src=x onerror=alert(1)> &amp; a < b'),
      p(text('spaced', link('/a b'))),
    )
    const markdown = getMarkdown(open(tricky))
    const [prose, linked] = markdown.split('\n\n')
    expect(prose).not.toMatch(/(^|[^\\])[<&]/)
    expect(linked).toBe('[spaced](</a b>)')
    const other = open()
    setMarkdown(other, markdown)
    expect(other.getJSON().content?.[0]).toEqual(p('<img src=x onerror=alert(1)> &amp; a < b'))
    expect(other.view.dom.querySelector('a')?.textContent).toBe('spaced')
    // Documented loss: markdown-it percent-encodes what it normalises in an address.
    expect(other.getJSON().content?.[1]).toEqual(p(text('spaced', link('/a%20b'))))
  })

  it('FR-M1: text after a hard break never reads as a block marker', () => {
    for (const marker of [
      '- x',
      '+ x',
      '* x',
      '1. x',
      '2) x',
      '# x',
      '> x',
      '---',
      '===',
      '   - x',
    ]) {
      const tricky = doc(p(text('a'), br, text(marker)))
      const other = open()
      setMarkdown(other, getMarkdown(open(tricky)))
      const back =
        marker.trimStart() === marker ? tricky : doc(p(text('a'), br, text(marker.trim())))
      expect(other.getJSON(), marker).toEqual(back)
    }
  })

  it('FR-M1: keeps link titles with quotes and backslashes, and addresses with backslashes', () => {
    for (const title of ['end\\', 'say "hi" (it\'s)', '\\"']) {
      const tricky = doc(p(text('x', link('https://example.org/', title))))
      const other = open()
      setMarkdown(other, getMarkdown(open(tricky)))
      expect(other.getJSON(), title).toEqual(tricky)
    }
    const other = open()
    setMarkdown(other, getMarkdown(open(doc(p(text('x', link('/a)b'))), p('y')))))
    expect(other.view.dom.querySelector('a')?.getAttribute('href')).toBe('/a)b')
  })

  it('FR-M1: keeps an ordered list that starts at 0 and text that looks like a list marker', () => {
    const tricky = doc(
      { type: 'ordered_list', attrs: { order: 0 }, content: [li(p('Zero'))] },
      p('1) not a list'),
      p('2. not a list either'),
    )
    const other = open()
    setMarkdown(other, getMarkdown(open(tricky)))
    expect(other.getJSON()).toEqual(tricky)
  })

  it('FR-M1: documented loss: drops the spaces that start or end a text block', () => {
    const other = open()
    setMarkdown(other, getMarkdown(open(doc(p('  both ends  ')))))
    expect(other.getJSON()).toEqual(doc(p('both ends')))
  })

  it('gives a codec for a schema, usable without an editor', () => {
    const { schema } = open(undefined, { extensions: [testBlock] }).view.state
    const codec = markdownCodec(schema)
    const parsed = codec.parse(
      '# Hi\n\n```belisama:test_block\n{"attrs":{"title":"T","tone":"loud"}}\n```',
    )
    expect(parsed.toJSON()).toEqual(doc(h(1, 'Hi'), block('T', 'loud')))
    expect(codec.serialize(parsed)).toBe(
      '# Hi\n\n```belisama:test_block\n{"attrs":{"title":"T","tone":"loud"}}\n```',
    )
  })
})
