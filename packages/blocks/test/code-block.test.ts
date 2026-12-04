// SPDX-License-Identifier: CECILL-C
// The code block (M6-T23; ADR 0010, section 3): its node and language check, Markdown, paste,
// the ways to make one, its keys, its node view, and every document-changing path during a
// composition.

import { DocumentError, type Editor, type NodeJSON } from '@belisama/core'
import { blockActionsFeature } from '@belisama/core/block-actions'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { type SuggestionEvent, suggestions } from '@belisama/core/suggestions'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  blocks,
  type CodeBlockOptions,
  codeBlock,
  defaultBlockStrings,
  figure,
  quote,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts' // first: the DOM globals exist before ProseMirror
import {
  br,
  caretIn,
  closeAll,
  compose,
  doc,
  li,
  open,
  p,
  positionOf,
  press,
  settle,
  strong,
  text,
  type,
  ul,
} from './support/editing.ts'

afterEach(closeAll)

const cb = (language: string, value = ''): NodeJSON => ({
  type: 'code_block',
  attrs: { language },
  ...(value !== '' && { content: [text(value)] }),
})
const hr: NodeJSON = { type: 'horizontal_rule' }
const withCode = (options: CodeBlockOptions = {}) => ({ extensions: [codeBlock(options)] })
const ENTER = { key: 'Enter' }
const task = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const selectionAt = (editor: Editor) => editor.view.state.selection.from
const parentName = (editor: Editor) => editor.view.state.selection.$from.parent.type.name
const select = (editor: Editor, from: number, to = from) => {
  const { view } = editor
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
}
/**
 * Asks the editor's key handlers about a key while `view.composing`, as for a key the browser does
 * not flag: a dispatched keydown would end prosemirror-view's composition first (core's
 * feature-keys test does the same).
 */
const askKeys = (editor: Editor, keys: { key: string; mod?: boolean; shift?: boolean }) => {
  const { view } = editor
  const event = new testWindow.KeyboardEvent('keydown', {
    key: keys.key,
    ctrlKey: keys.mod ?? false,
    shiftKey: keys.shift ?? false,
  })
  return view.someProp('handleKeyDown', (f) => f(view, event as unknown as KeyboardEvent))
}
const undo = (editor: Editor) => press(editor, { key: 'z', mod: true })

describe('FR-CB1: the node, its HTML and the language check', () => {
  it('saves back exactly; renders pre[data-language] > code.language-x, empty attributes omitted', () => {
    const content = doc(p('a'), cb('ts', 'let a = 1\n\n  b()\n'), cb(''))
    const editor = open(content, withCode())
    expect(editor.getJSON()).toEqual(content)
    expect(renderHTML(doc(cb('ts', 'a < b\nc')), withCode())).toBe(
      '<pre class="belisama-code" data-language="ts" spellcheck="false" translate="no"><code class="language-ts">a &lt; b\nc</code></pre>',
    )
    expect(renderHTML(doc(cb('', 'x')), withCode())).toBe(
      '<pre class="belisama-code" spellcheck="false" translate="no"><code>x</code></pre>',
    )
  })

  it('accepts the languages of the pattern, up to 32 characters', () => {
    for (const language of [
      'js',
      'c++',
      'c#',
      'objective-c',
      'f#',
      '1c',
      'x.y_z',
      'a'.repeat(32),
    ]) {
      const editor = open(doc(cb(language, 'x')), withCode())
      expect(editor.getJSON(), language).toEqual(doc(cb(language, 'x')))
    }
  })

  it('refuses an invalid language in JSON and in the HTML renderer with the typed error', () => {
    const hostile: unknown[] = [
      'js\n```belisama:figure',
      'a b',
      'js`',
      'belisama:figure',
      '-x',
      '.x',
      'a'.repeat(33),
      'x" onclick="y',
      42,
      null,
    ]
    for (const language of hostile) {
      const editor = open(doc(p('x')), withCode())
      const json = doc({ type: 'code_block', attrs: { language }, content: [text('x')] })
      expect(() => editor.setJSON(json), String(language)).toThrow(DocumentError)
      expect(editor.getJSON()).toEqual(doc(p('x')))
      expect(() => renderHTML(json, withCode())).toThrow(DocumentError)
    }
  })

  it('refuses marks and hard breaks inside code', () => {
    const editor = open(doc(p('x')), withCode())
    const marked = { type: 'code_block', attrs: { language: '' }, content: [text('a', strong)] }
    expect(() => editor.setJSON(doc(marked))).toThrow(DocumentError)
    const broken = { type: 'code_block', attrs: { language: '' }, content: [text('a'), br] }
    expect(() => editor.setJSON(doc(broken))).toThrow(DocumentError)
  })

  it("the host's validate refuses in JSON and normalises on the foreign paths", () => {
    const only = codeBlock({ validate: ({ language }) => (language === 'js' ? 'no js' : null) })
    const editor = open(doc(p('x')), { extensions: [only] })
    expect(() => editor.setJSON(doc(cb('js', 'a')))).toThrow(DocumentError)
    setMarkdown(editor, '```js\na\n```')
    expect(editor.getJSON()).toEqual(doc(cb('', 'a')))
    expect(editor.run('setCodeLanguage', 'js')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(cb('', 'a')))
    expect(editor.run('setCodeLanguage', 'ts')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(cb('ts', 'a')))
  })

  it('FR-SU6: a suggestion payload with an invalid language is refused with "schema"', () => {
    const events: SuggestionEvent[] = []
    const editor = open(doc(p('One')), {
      ...withCode(),
      features: [suggestions({ onEvent: (event) => events.push(event) })],
    })
    const payload = (id: string, language: string) => ({
      id,
      range: { from: 0, to: 5 },
      expected: 'One',
      replacement: { blocks: [cb(language, 'x')] },
    })
    editor.run('addSuggestions', [payload('bad', 'js\n```belisama:figure')])
    expect(events).toEqual([{ id: 'bad', state: 'refused', reason: 'schema' }])
    editor.run('addSuggestions', [payload('good', 'js')])
    expect(events[1]).toEqual({ id: 'good', state: 'pending' })
  })
})

describe('FR-CB2: Markdown', () => {
  const markdownOf = (content: NodeJSON, extensions = [codeBlock()]) =>
    getMarkdown(open(content, { extensions }))
  const parsed = (markdown: string, extensions = [codeBlock()]) => {
    const editor = open(doc(p('')), { extensions })
    expect(setMarkdown(editor, markdown)).toBe('done')
    return editor.getJSON()
  }
  const roundTrip = (content: NodeJSON) => {
    const editor = open(content, withCode())
    const written = getMarkdown(editor)
    expect(setMarkdown(editor, written)).toBe('done')
    expect(editor.getJSON()).toEqual(content)
    expect(getMarkdown(editor)).toBe(written)
    return written
  }

  it('writes a backtick fence with the language and reads it back exactly', () => {
    expect(roundTrip(doc(cb('ts', 'let a = 1\n\nb()')))).toBe('```ts\nlet a = 1\n\nb()\n```')
    roundTrip(doc(p('before'), cb('', ''), p('after')))
    roundTrip(doc(cb('py', '\n\nleading and trailing\n\n')))
    roundTrip(doc(cb('', '  indented\n\tand tabbed  ')))
    roundTrip(doc(ul(li(p('Item'), cb('sh', 'ls\n  -la')))))
    roundTrip(doc(cb('md', '# not a heading\n* not a list\n<b>&amp;</b> [x](y) \\*')))
  })

  it('makes the fence one longer than the longest run of three or more backticks inside', () => {
    expect(markdownOf(doc(cb('', 'a `` b')))).toBe('```\na `` b\n```')
    expect(markdownOf(doc(cb('md', '```js\nx\n```')))).toBe('````md\n```js\nx\n```\n````')
    expect(markdownOf(doc(cb('', 'x ``````')))).toBe('```````\nx ``````\n```````')
    roundTrip(doc(cb('md', '````\n```\n`')))
  })

  it('reads tilde fences, indented code and the first word of the info string', () => {
    expect(parsed('~~~py\nx = 1\n~~~')).toEqual(doc(cb('py', 'x = 1')))
    expect(parsed('Text\n\n    indented\n      more')).toEqual(
      doc(p('Text'), cb('', 'indented\n  more')),
    )
    expect(parsed('```js title="x" {1,3}\na\n```')).toEqual(doc(cb('js', 'a')))
    expect(parsed('```\n```')).toEqual(doc(cb('')))
  })

  it('normalises an invalid language to "" and never injects through the info string', () => {
    expect(parsed('~~~a`b\ny\n~~~')).toEqual(doc(cb('', 'y')))
    expect(parsed('```a:b\ny\n```')).toEqual(doc(cb('', 'y')))
    expect(parsed('```-x\ny\n```')).toEqual(doc(cb('', 'y')))
    expect(parsed(`\`\`\`${'a'.repeat(33)}\ny\n\`\`\``)).toEqual(doc(cb('', 'y')))
    expect(parsed('```belisama:figure\n{"attrs":{"src":"x"}}\n```')).toEqual(
      doc(cb('', '{"attrs":{"src":"x"}}')),
    )
    // A valid fenced block of a registered block is still that block.
    const quoted = parsed(
      '```belisama:quote\n{"content":[{"type":"quote_body","attrs":{"cite":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"Hi"}]}]},{"type":"quote_attribution"}]}\n```',
      [codeBlock(), ...quote()],
    )
    expect(quoted.content?.[0]?.type).toBe('quote')
    // A language that the commands normalised can never break the fence.
    const editor = open(doc(cb('', 'x')), withCode())
    caretIn(editor, 'code_block')
    expect(editor.run('setCodeLanguage', 'js\n```belisama:figure')).toBe('done')
    expect(editor.run('setCodeLanguage', 'belisama:figure')).toBe('done')
    expect(getMarkdown(editor)).toBe('```\nx\n```')
  })

  it('without codeBlock, a fence stays a paragraph of its text', () => {
    expect(parsed('```js\na\n```', [figure()])).toEqual(doc(p('a')))
  })
})

describe('FR-CB3: paste and HTML', () => {
  const pasted = (html: string) => {
    const editor = open(doc(p('')), withCode())
    editor.view.pasteHTML(html)
    return editor.getJSON()
  }

  it('a pasted pre becomes a code block with its newlines and spaces', () => {
    expect(pasted('<pre>a\n  b\n\n</pre>')).toEqual(doc(cb('', 'a\n  b\n\n')))
    expect(pasted('<pre>a<br>b</pre>')).toEqual(doc(cb('', 'a\nb')))
    expect(pasted('<pre data-language="py"><code>x</code></pre>')).toEqual(doc(cb('py', 'x')))
    expect(pasted('<pre><code class="hljs language-rust">fn</code></pre>')).toEqual(
      doc(cb('rust', 'fn')),
    )
    expect(pasted('<pre class="language-go">go</pre>')).toEqual(doc(cb('go', 'go')))
  })

  it('a highlighted pre (spans, as editors and highlighters copy it) keeps its text, no marks', () => {
    expect(
      pasted(
        '<pre><code class="language-js"><span class="hljs-keyword">const</span> a = <strong>1</strong>;\n<span style="color:red">b</span>()</code></pre>',
      ),
    ).toEqual(doc(cb('js', 'const a = 1;\nb()')))
    expect(pasted('<pre><div><span>one</span></div><div><span>two</span></div></pre>')).toEqual(
      doc(cb('', 'one\ntwo')),
    )
  })

  it('hostile attributes never enter: handlers, class injection, a language with spaces', () => {
    const json = pasted(
      '<pre onclick="alert(1)" data-language="js onclick=x"><code class=\'language-x" onclick=\' onmouseover="y">z</code></pre>' +
        '<pre class="language-a&quot;b">w</pre>',
    )
    expect(json).toEqual(doc(cb('', 'z'), cb('', 'w')))
    const html = renderHTML(json, withCode())
    expect(html).not.toMatch(/on(click|mouseover)/)
  })

  it('plain text pasted inside code stays literal, CRLF as LF', () => {
    const editor = open(doc(cb('md', 'ab')), withCode())
    caretIn(editor, 'code_block', 1)
    editor.view.pasteText('x\r\n*y* <b>')
    expect(editor.getJSON()).toEqual(doc(cb('md', 'ax\n*y* <b>b')))
  })
})

describe('FR-CB4: making a code block', () => {
  it('"```lang " at the start of a paragraph makes one; the language is checked', () => {
    for (const [typed, language] of [
      ['```js ', 'js'],
      ['``` ', ''],
      ['```c++ ', 'c++'],
      ['```-x ', ''],
      [`\`\`\`${'a'.repeat(33)} `, ''],
    ] as const) {
      const editor = open(doc(p('')), withCode())
      type(editor, typed)
      expect(editor.getJSON(), typed).toEqual(doc(cb(language)))
      expect(parentName(editor)).toBe('code_block')
    }
  })

  it('the rule does not fire mid-paragraph; Backspace right after it undoes it', () => {
    const editor = open(doc(p('')), withCode())
    type(editor, 'a```js ')
    expect(editor.getJSON()).toEqual(doc(p('a```js ')))
    const undone = open(doc(p('')), withCode())
    type(undone, '```js ')
    press(undone, { key: 'Backspace' })
    expect(undone.getJSON()).toEqual(doc(p('```js ')))
  })

  it("in a list item's first paragraph, the rule puts the code block after it, in the item", () => {
    const editor = open(doc(ul(li(p('')))), withCode())
    type(editor, '```js ')
    expect(editor.getJSON()).toEqual(doc(ul(li(p(''), cb('js')))))
    expect(parentName(editor)).toBe('code_block')
  })

  it('Enter after "```lang" in a plain paragraph makes one; not mid-text, nor in a list item', () => {
    const editor = open(doc(p('```py')), withCode())
    caretIn(editor, 'paragraph', 'end')
    expect(press(editor, ENTER)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(cb('py')))
    expect(parentName(editor)).toBe('code_block')
    const middle = open(doc(p('```py')), withCode())
    caretIn(middle, 'paragraph', 3)
    press(middle, ENTER)
    expect(middle.getJSON()).toEqual(doc(p('```'), p('py')))
    const spaced = open(doc(p('```a b')), withCode())
    caretIn(spaced, 'paragraph', 'end')
    press(spaced, ENTER)
    expect(spaced.getJSON()).toEqual(doc(p('```a b'), p('')))
    // Recorded limit: core's list split runs first in a list item.
    const listed = open(doc(ul(li(p('```py')))), withCode())
    caretIn(listed, 'paragraph', 'end')
    press(listed, ENTER)
    expect(listed.getJSON()).toEqual(doc(ul(li(p('```py')), li(p('')))))
  })

  it('the slash entry "Code block" turns the paragraph into a code block', () => {
    const editor = open(doc(p('')), withCode())
    type(editor, '/code')
    const entry = editor.menu.state().items.find((item) => item.id === 'code-block')
    expect(entry?.label).toBe('Code block')
    expect(editor.menu.select('code-block')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(cb('')))
    const french = open(doc(p('')), withCode({ strings: { slashCodeBlock: 'Bloc de code' } }))
    type(french, '/')
    expect(french.menu.state().items.map((item) => item.label)).toContain('Bloc de code')
  })

  it('setCodeBlock(language?) joins the selected textblocks, hard breaks as newlines; one undo step', () => {
    const editor = open(doc(p('a', br, 'b'), p('c'), p('d')), withCode())
    select(editor, 2, 7)
    expect(editor.run('setCodeBlock', 'js')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(cb('js', 'a\nb\nc'), p('d')))
    expect(editor.view.state.selection.from).toBe(2)
    expect(editor.view.state.selection.to).toBe(6)
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('a', br, 'b'), p('c'), p('d')))
    const other = open(doc(p('x')), withCode())
    expect(other.run('setCodeBlock', 'not valid')).toBe('done')
    expect(other.getJSON()).toEqual(doc(cb('', 'x')))
    expect(other.run('setCodeBlock')).toBe('done') // already code: unchanged, still applies
  })

  it('setCodeBlock is refused where a code block cannot go, and its entry is not listed there', () => {
    const images = figure({ pickImages: async () => [] })
    const editor = open(
      doc({
        type: 'figure',
        attrs: { src: 'https://e.org/a.png', alt: 'A' },
        content: [text('cap')],
      }),
      { extensions: [images, codeBlock()] },
    )
    caretIn(editor, 'figure', 'end')
    expect(editor.can('setCodeBlock')).toBe(false)
    const quoted = open(
      doc({
        type: 'quote',
        content: [
          { type: 'quote_body', attrs: { cite: null }, content: [p('')] },
          { type: 'quote_attribution' },
        ],
      }),
      { extensions: [codeBlock(), ...quote()] },
    )
    caretIn(quoted, 'paragraph')
    type(quoted, '/')
    expect(quoted.menu.state().items.map((item) => item.id)).not.toContain('code-block')
  })

  it('setCodeLanguage normalises; codeToParagraphs makes one paragraph per line; both refused outside code', () => {
    const editor = open(doc(p('x'), cb('js', 'a\n\nb')), withCode())
    caretIn(editor, 'paragraph')
    expect(editor.can('setCodeLanguage', 'ts')).toBe(false)
    expect(editor.can('codeToParagraphs')).toBe(false)
    caretIn(editor, 'code_block', 3)
    expect(editor.run('setCodeLanguage', 'ts')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('x'), cb('ts', 'a\n\nb')))
    expect(editor.run('setCodeLanguage', 'bad lang')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('x'), cb('', 'a\n\nb')))
    expect(editor.run('codeToParagraphs')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('x'), p('a'), p(''), p('b')))
    expect(parentName(editor)).toBe('paragraph')
    expect(selectionAt(editor)).toBe(positionOf(editor, 'paragraph', 3) + 1)
  })
})

describe('FR-CB5: keys inside a code block', () => {
  const at = (content: NodeJSON, offset: number | 'end', options: CodeBlockOptions = {}) => {
    const editor = open(content, withCode(options))
    caretIn(editor, 'code_block', offset)
    return editor
  }

  it('Enter and Shift-Enter insert a newline, never a hard break or a split', () => {
    const editor = at(doc(cb('js', 'ab')), 1)
    expect(press(editor, ENTER)).toBe(true)
    expect(press(editor, { key: 'Enter', shift: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(cb('js', 'a\n\nb')))
    const listed = open(doc(ul(li(p('i'), cb('', 'ab')))), withCode())
    caretIn(listed, 'code_block', 1)
    press(listed, ENTER)
    expect(listed.getJSON()).toEqual(doc(ul(li(p('i'), cb('', 'a\nb')))))
  })

  it('Enter at the end of a block ending with two newlines removes them and leaves it, one undo step', () => {
    const editor = at(doc(cb('js', 'a\n\n'), p('z')), 'end')
    press(editor, ENTER)
    expect(editor.getJSON()).toEqual(doc(cb('js', 'a'), p(''), p('z')))
    expect(selectionAt(editor)).toBe(positionOf(editor, 'paragraph') + 1)
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(cb('js', 'a\n\n'), p('z')))
    // One newline only, or not at the end: a newline.
    const one = at(doc(cb('', 'a\n')), 'end')
    press(one, ENTER)
    expect(one.getJSON()).toEqual(doc(cb('', 'a\n\n')))
    const inside = at(doc(cb('', 'a\n\n')), 1)
    press(inside, ENTER)
    expect(inside.getJSON()).toEqual(doc(cb('', 'a\n\n\n')))
  })

  it('Mod-Enter leaves the block into a new paragraph, from anywhere in it', () => {
    const editor = at(doc(cb('js', 'ab'), p('z')), 1)
    expect(press(editor, { key: 'Enter', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(cb('js', 'ab'), p(''), p('z')))
    expect(parentName(editor)).toBe('paragraph')
    expect(selectionAt(editor)).toBe(positionOf(editor, 'paragraph') + 1)
  })

  it('ArrowDown at the end, with no textblock after, adds a paragraph after at the same depth', () => {
    const editor = at(doc(p('x'), cb('', 'ab'), hr), 'end')
    expect(press(editor, { key: 'ArrowDown' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('x'), cb('', 'ab'), p(''), hr))
    expect(parentName(editor)).toBe('paragraph')
    const nested = open(doc(ul(li(p('i'), cb('', 'ab')))), withCode())
    caretIn(nested, 'code_block', 'end')
    press(nested, { key: 'ArrowDown' })
    expect(nested.getJSON()).toEqual(doc(ul(li(p('i'), cb('', 'ab'), p('')))))
    // A textblock follows, or the caret is not at the end: left to the browser.
    const followed = at(doc(cb('', 'ab'), hr, p('z')), 'end')
    expect(press(followed, { key: 'ArrowDown' })).toBe(false)
    expect(followed.getJSON()).toEqual(doc(cb('', 'ab'), hr, p('z')))
    const middle = at(doc(cb('', 'ab')), 1)
    expect(press(middle, { key: 'ArrowDown' })).toBe(false)
  })

  it('ArrowUp at the start, with no textblock before, adds a paragraph before', () => {
    const editor = at(doc(cb('', 'ab'), p('z')), 0)
    expect(press(editor, { key: 'ArrowUp' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p(''), cb('', 'ab'), p('z')))
    expect(selectionAt(editor)).toBe(1)
    const preceded = at(doc(p('x'), cb('', 'ab')), 0)
    expect(press(preceded, { key: 'ArrowUp' })).toBe(false)
    const middle = at(doc(cb('', 'ab')), 1)
    expect(press(middle, { key: 'ArrowUp' })).toBe(false)
  })

  it('Backspace at the start makes one paragraph per line, one undo step; elsewhere it deletes', () => {
    const editor = at(doc(p('x'), cb('js', 'a\n\nb')), 0)
    expect(press(editor, { key: 'Backspace' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('x'), p('a'), p(''), p('b')))
    expect(selectionAt(editor)).toBe(positionOf(editor, 'paragraph', 1) + 1)
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('x'), cb('js', 'a\n\nb')))
    const empty = at(doc(cb('js')), 0)
    press(empty, { key: 'Backspace' })
    expect(empty.getJSON()).toEqual(doc(p('')))
    // Elsewhere the key is not handled: the browser deletes one character (lot 3's end-to-end test).
    for (const offset of [1, 2, 'end'] as const) {
      const inside = at(doc(p('x'), cb('js', 'a\nb')), offset)
      expect(press(inside, { key: 'Backspace' }), String(offset)).toBe(false)
      expect(inside.getJSON()).toEqual(doc(p('x'), cb('js', 'a\nb')))
    }
  })

  it('Tab is not handled: the focus moves on (WCAG 2.1.2)', () => {
    const editor = at(doc(cb('', 'ab')), 1)
    expect(press(editor, { key: 'Tab' })).toBe(false)
    expect(press(editor, { key: 'Tab', shift: true })).toBe(false)
    expect(editor.getJSON()).toEqual(doc(cb('', 'ab')))
  })

  it('with indentWithTab, Tab indents and Shift-Tab outdents the touched lines', () => {
    const editor = at(doc(cb('', 'ab\ncd\nef')), 1, { indentWithTab: true })
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(cb('', 'a  b\ncd\nef')))
    select(editor, 2, 8) // from the first line into the second
    press(editor, { key: 'Tab' })
    expect(editor.getJSON()).toEqual(doc(cb('', '  a  b\n  cd\nef')))
    press(editor, { key: 'Tab', shift: true })
    press(editor, { key: 'Tab', shift: true })
    expect(editor.getJSON()).toEqual(doc(cb('', 'a  b\ncd\nef')))
    caretIn(editor, 'code_block', 'end')
    expect(press(editor, { key: 'Tab', shift: true })).toBe(true) // nothing to outdent
    expect(editor.getJSON()).toEqual(doc(cb('', 'a  b\ncd\nef')))
    // Outside code, Tab keeps its meaning.
    const outside = open(doc(p('x')), withCode({ indentWithTab: true }))
    expect(press(outside, { key: 'Tab' })).toBe(false)
  })

  it('with indentWithTab, in block mode Tab and Shift-Tab go to the browser (Escape then Tab)', () => {
    const editor = open(doc(cb('', 'ab')), {
      ...withCode({ indentWithTab: true }),
      features: [blockActionsFeature()],
    })
    caretIn(editor, 'code_block', 1)
    press(editor, { key: 'Escape' })
    expect(press(editor, { key: 'Tab' })).toBe(false)
    expect(press(editor, { key: 'Tab', shift: true })).toBe(false)
    expect(editor.getJSON()).toEqual(doc(cb('', 'ab')))
  })

  it('every key is inactive in read-only mode', () => {
    const content = doc(cb('', 'a\n\n'))
    const editor = open(content, { ...withCode({ indentWithTab: true }), editable: false })
    for (const [offset, keys] of [
      ['end', ENTER],
      ['end', { key: 'Enter', shift: true }],
      ['end', { key: 'Enter', mod: true }],
      ['end', { key: 'ArrowDown' }],
      [0, { key: 'ArrowUp' }],
      [0, { key: 'Backspace' }],
      [0, { key: 'Tab' }],
    ] as const) {
      caretIn(editor, 'code_block', offset)
      press(editor, keys)
      expect(editor.getJSON(), keys.key).toEqual(content)
    }
    const paragraph = open(doc(p('```js')), { ...withCode(), editable: false })
    caretIn(paragraph, 'paragraph', 'end')
    press(paragraph, ENTER)
    expect(paragraph.getJSON()).toEqual(doc(p('```js')))
  })
})

describe('FR-I2: composition', () => {
  it('the input rule waits for compositionend (the dead backtick of AZERTY)', async () => {
    const editor = open(doc(p('')), withCode())
    compose(editor, 'compositionstart')
    type(editor, '```js ')
    expect(editor.getJSON()).toEqual(doc(p('```js ')))
    compose(editor, 'compositionend')
    await task()
    expect(editor.getJSON()).toEqual(doc(cb('js')))
  })

  it('no key changes the document during a composition: Enter, triple Enter, arrows, Backspace, Tab', () => {
    const cases: Array<
      [NodeJSON, number | 'end', { key: string; mod?: boolean; shift?: boolean }]
    > = [
      [doc(cb('', 'a\n\n')), 'end', ENTER],
      [doc(cb('', 'ab')), 1, { key: 'Enter', shift: true }],
      [doc(cb('', 'ab')), 1, { key: 'Enter', mod: true }],
      [doc(cb('', 'ab')), 'end', { key: 'ArrowDown' }],
      [doc(cb('', 'ab')), 0, { key: 'ArrowUp' }],
      [doc(cb('', 'ab')), 0, { key: 'Backspace' }],
      [doc(cb('', 'ab')), 1, { key: 'Tab' }],
    ]
    for (const [content, offset, keys] of cases) {
      for (const flagged of [true, false]) {
        const editor = open(content, withCode({ indentWithTab: true }))
        caretIn(editor, 'code_block', offset)
        if (flagged) press(editor, { ...keys, isComposing: true })
        else {
          compose(editor, 'compositionstart')
          expect(askKeys(editor, keys)).toBeFalsy()
          expect(editor.view.composing).toBe(true)
        }
        expect(editor.getJSON(), `${keys.key} ${flagged}`).toEqual(content)
      }
    }
    const fence = open(doc(p('```js')), withCode())
    caretIn(fence, 'paragraph', 'end')
    compose(fence, 'compositionstart')
    expect(askKeys(fence, ENTER)).toBeFalsy()
    expect(fence.getJSON()).toEqual(doc(p('```js')))
  })

  it('the commands are queued during a composition and run after it', async () => {
    const editor = open(doc(p('a')), withCode())
    caretIn(editor, 'paragraph', 'end')
    compose(editor, 'compositionstart')
    expect(editor.run('setCodeBlock', 'js')).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p('a')))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(cb('js', 'a')))
    compose(editor, 'compositionstart')
    expect(editor.run('setCodeLanguage', 'ts')).toBe('queued')
    expect(editor.run('codeToParagraphs')).toBe('queued')
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(p('a')))
  })
})

describe('FR-CB6: the node view', () => {
  const groupOf = (editor: Editor) =>
    editor.view.dom.querySelector('div.belisama-code-view') as HTMLElement

  it('wraps the pre in a group named by its language, updated when the language changes', () => {
    const editor = open(doc(cb('ts', 'a')), withCode())
    const group = groupOf(editor)
    expect(group.getAttribute('role')).toBe('group')
    expect(group.getAttribute('aria-label')).toBe('Code, ts')
    const pre = group.querySelector('pre.belisama-code') as HTMLElement
    expect(pre.getAttribute('data-language')).toBe('ts')
    expect(pre.getAttribute('spellcheck')).toBe('false')
    expect(pre.getAttribute('translate')).toBe('no')
    expect(pre.querySelector('code')?.className).toBe('language-ts')
    expect(pre.querySelector('code')?.textContent).toBe('a')
    caretIn(editor, 'code_block')
    editor.run('setCodeLanguage', '')
    expect(groupOf(editor)).toBe(group)
    expect(group.getAttribute('aria-label')).toBe('Code')
    expect(pre.hasAttribute('data-language')).toBe(false)
    expect(pre.querySelector('code')?.hasAttribute('class')).toBe(false)
    type(editor, 'b')
    expect(pre.querySelector('code')?.textContent).toBe('ba')
    const named = open(
      doc(cb('py')),
      withCode({ strings: { codeBlock: (language) => `Code ${language || 'brut'}` } }),
    )
    expect(groupOf(named).getAttribute('aria-label')).toBe('Code py')
    expect(defaultBlockStrings.codeBlock('')).toBe('Code')
  })

  it('a block that does not wrap is a tab stop in read-only mode only', async () => {
    const style = document.createElement('style')
    style.textContent =
      '.belisama-code { white-space: var(--belisama-code-wrap) } :root { --belisama-code-wrap: pre-wrap } #article { --belisama-code-wrap: pre }'
    document.head.append(style)
    try {
      const editor = open(doc(cb('', 'a')), { ...withCode(), editable: false })
      await task()
      const pre = () => groupOf(editor).querySelector('pre') as HTMLElement
      expect(pre().getAttribute('tabindex')).toBe('0')
      editor.setEditable(true)
      await task()
      expect(pre().hasAttribute('tabindex')).toBe(false)
      editor.setEditable(false)
      await task()
      expect(pre().getAttribute('tabindex')).toBe('0')
    } finally {
      style.remove()
    }
    const wrapping = open(doc(cb('', 'a')), { ...withCode(), editable: false })
    await task()
    expect(groupOf(wrapping).querySelector('pre')?.hasAttribute('tabindex')).toBe(false)
  })
})

describe('blocks() and the code block', () => {
  it('blocks() registers it and passes indentWithTab and the strings on', () => {
    const editor = open(doc(cb('', 'ab')), {
      extensions: blocks({ indentWithTab: true, strings: { slashCodeBlock: 'Code!' } }),
    })
    caretIn(editor, 'code_block', 1)
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(cb('', 'a  b')))
    const plain = open(doc(p('')), { extensions: blocks() })
    type(plain, '/')
    expect(plain.menu.state().items.map((item) => item.label)).toContain('Code block')
  })
})
