// SPDX-License-Identifier: CECILL-C
// Commands from ports and node views, and Markdown rewriting (M2-T3; ADR 0004, sections 1, 3 and
// 4): `runCommand`, `NodeViewContext.run`, a custom mapping's `rewrite`, and the port types.

import { undo } from 'prosemirror-history'
import { type Command, EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  defineNode,
  type Editor,
  type EmbedChoice,
  type EmbedPicker,
  type EmbedPolicy,
  type ImageChoice,
  type ImagePicker,
  type NodeViewContext,
  runCommand,
} from '../src/index.ts'
import { getMarkdown, setMarkdown } from '../src/markdown.ts'
import { testWindow } from './support/dom.ts' // first: the DOM globals exist before ProseMirror
import { closeAll, doc, open, p } from './support/editing.ts'
import { testBlock, testBlockViews } from './support/test-block.ts'

afterEach(closeAll)

const insert =
  (text: string): Command =>
  (state, dispatch) => {
    dispatch?.(state.tr.insertText(text, state.doc.content.size - 1))
    return true
  }
const never: Command = () => false

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  editor.view.dom.dispatchEvent(new testWindow.CompositionEvent(phase, { bubbles: true }) as never)
}
const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}
const textOf = (editor: Editor) => editor.view.state.doc.textContent

describe('FR-A1: runCommand', () => {
  it('FR-A1: runs a command as its own undo step, apart from typing before and after', () => {
    const editor = open(doc(p('a')))
    editor.view.dispatch(editor.view.state.tr.insertText('b', 2))
    expect(runCommand(editor.view, 'insert', insert('c'))).toBe('done')
    editor.view.dispatch(editor.view.state.tr.insertText('d', 4))
    expect(textOf(editor)).toBe('abcd')
    undo(editor.view.state, editor.view.dispatch)
    expect(textOf(editor)).toBe('abc')
    undo(editor.view.state, editor.view.dispatch)
    expect(textOf(editor)).toBe('ab')
  })

  it('FR-A1: refuses a command that does not apply, without dispatching', () => {
    const editor = open(doc(p('a')))
    const before = editor.view.state
    expect(runCommand(editor.view, 'never', never)).toBe('refused')
    expect(editor.view.state).toBe(before)
  })

  it('FR-A1: queues during a composition and reports the outcome with its name', async () => {
    const settled: unknown[] = []
    const editor = open(doc(p('a')), { onSettled: (s) => settled.push(s) })
    compose(editor, 'compositionstart')
    expect(runCommand(editor.view, 'insert', insert('x'))).toBe('queued')
    expect(textOf(editor)).toBe('a')
    compose(editor, 'compositionend')
    await settle()
    expect(textOf(editor)).toBe('ax')
    expect(settled).toEqual([{ name: 'insert', outcome: 'done' }])
  })

  it('FR-A1: refuses on a destroyed editor and on a view that belisama does not own', () => {
    const editor = open(doc(p('a')))
    const { view } = editor
    editor.destroy()
    expect(runCommand(view, 'insert', insert('x'))).toBe('refused')
    const host = document.createElement('div')
    const foreign = new EditorView(host, {
      state: EditorState.create({ schema: view.state.schema }),
    })
    expect(runCommand(foreign, 'insert', insert('x'))).toBe('refused')
    foreign.destroy()
  })

  it('FR-A1: a node view runs commands through its context, and so does a replaced state', () => {
    testBlockViews.contexts.length = 0
    const editor = open(doc({ type: 'test_block', attrs: { title: 'T', tone: 'plain' } }, p('a')), {
      extensions: [testBlock],
    })
    const context = testBlockViews.contexts.at(-1) as NodeViewContext
    expect(context.run('insert', insert('x'))).toBe('done')
    expect(textOf(editor)).toBe('ax')
    editor.setJSON(doc(p('b')))
    expect(runCommand(editor.view, 'insert', insert('y'))).toBe('done')
    expect(textOf(editor)).toBe('by')
  })
})

describe('FR-K1: Markdown rewrite', () => {
  const calls: string[] = []
  type Token = { type: string; content: string; children: Token[] | null }
  /** `!! text` alone in a paragraph becomes a shout. */
  const shoutRewrite = (tokens: Token[], context: { schema: unknown }) => {
    calls.push(`shout:${context.schema ? 'schema' : 'none'}`)
    return tokens.map((token, i) => {
      const inline = tokens[i + 1]
      if (token.type === 'paragraph_open' && inline?.content.startsWith('!! ')) {
        return { ...token, type: 'shout_open' }
      }
      if (token.type === 'inline' && token.content.startsWith('!! ')) {
        const [first, ...rest] = token.children ?? []
        return {
          ...token,
          children: [{ ...first, content: first?.content.slice(3) ?? '' }, ...rest],
        }
      }
      if (token.type === 'paragraph_close' && tokens[i - 1]?.content.startsWith('!! ')) {
        return { ...token, type: 'shout_close' }
      }
      return token
    })
  }
  const shout = defineNode({
    name: 'shout',
    spec: { group: 'block', content: 'inline*', toDOM: () => ['p', { class: 'shout' }, 0] },
    markdown: {
      parse: { shout: { block: 'shout' } },
      serialize: (
        state: {
          write(t: string): void
          renderInline(n: unknown): void
          closeBlock(n: unknown): void
        },
        node: unknown,
      ) => {
        state.write('!! ')
        state.renderInline(node)
        state.closeBlock(node)
      },
      rewrite: shoutRewrite as never,
    },
  })
  const second = defineNode({
    name: 'second',
    spec: { group: 'block', atom: true, toDOM: () => ['hr', { class: 'second' }] },
    markdown: {
      parse: {},
      serialize: () => undefined,
      rewrite: ((tokens: Token[]) => {
        calls.push(
          `second:${tokens.some((t) => t.type === 'shout_open') ? 'after shout' : 'first'}`,
        )
        return tokens
      }) as never,
    },
  })

  it('FR-K1: rewrites run in registration order, with the schema, before core images become text', () => {
    calls.length = 0
    const editor = open(doc(p('a')), { extensions: [shout, second] })
    setMarkdown(editor, '!! Loud\n\nquiet ![an image](/a.png)')
    expect(calls).toEqual(['shout:schema', 'second:after shout'])
    expect(editor.getJSON()).toEqual(
      doc({ type: 'shout', content: [{ type: 'text', text: 'Loud' }] }, p('quiet an image')),
    )
    expect(getMarkdown(editor)).toBe('!! Loud\n\nquiet an image')
  })

  it('FR-K1: refuses a rewrite that is not a function', () => {
    const bad = defineNode({
      name: 'bad_rewrite',
      spec: { group: 'block', atom: true, toDOM: () => ['hr'] },
      markdown: { parse: {}, serialize: () => undefined, rewrite: 'no' as never },
    })
    expect(() => open(doc(p('a')), { extensions: [bad] })).toThrow(ConfigurationError)
    expect(() => open(doc(p('a')), { extensions: [bad] })).toThrow(/bad_rewrite: .*rewrite/)
  })
})

describe('port types', () => {
  it('describes the image picker, the embed picker and the embed policy', async () => {
    const image: ImageChoice = {
      src: '/a.png',
      alt: 'A cat',
      caption: 'Tom',
      credit: 'Me',
      width: 4,
      height: 3,
    }
    const picker: ImagePicker = async ({ multiple }) => (multiple ? [image, image] : [image])
    const embed: EmbedChoice = { url: 'https://example.org/v', title: 'A video' }
    const pickEmbed: EmbedPicker = async () => embed
    const policy: EmbedPolicy = (url) => ({
      dom: document.createElement('div'),
      destroy: () => url,
    })
    expect(await picker({ multiple: true })).toHaveLength(2)
    expect(await pickEmbed()).toEqual(embed)
    expect(policy('https://example.org/v')?.dom.tagName).toBe('DIV')
  })
})
