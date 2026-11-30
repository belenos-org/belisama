// SPDX-License-Identifier: CECILL-C
// The extension API (M1-T5; ADR 0003, section 3): node and mark definitions, their registration,
// validation and node views, through the test block only.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { NodeSelection } from 'prosemirror-state'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  createEditor,
  type Definition,
  DocumentError,
  defineMark,
  defineNode,
  type Editor,
  type EditorOptions,
  insertNode,
  type NodeViewFactory,
} from '../src/index.ts'
import { testBlock, testBlockViews, testMark } from './support/test-block.ts'

const text = (value: string, marks?: unknown[]) => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
})
const paragraph = (...content: unknown[]) => ({
  type: 'paragraph',
  ...(content.length && { content }),
})
const block = (title: string, tone = 'plain') => ({ type: 'test_block', attrs: { title, tone } })
const doc = (...content: unknown[]) => ({ type: 'doc', content })

let editor: Editor | undefined
let mount: HTMLElement
beforeEach(() => {
  testBlockViews.created = 0
  testBlockViews.destroyed = 0
  testBlockViews.contexts.length = 0
})
afterEach(() => {
  editor?.destroy()
  editor = undefined
  mount?.remove()
})

function open(options: Partial<EditorOptions> = {}): Editor {
  mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  editor = createEditor({ mount, extensions: [testBlock, testMark], ...options })
  return editor
}

/** Creation must fail with a ConfigurationError naming `name`, without touching the DOM. */
function expectRefused(extensions: readonly Definition[], name: string, reason: RegExp) {
  const host = document.createElement('div')
  host.id = 'refused'
  let error: unknown
  try {
    createEditor({ mount: host, extensions })
  } catch (caught) {
    error = caught
  }
  expect(error).toBeInstanceOf(ConfigurationError)
  expect((error as Error).message).toContain(name)
  expect((error as Error).message).toMatch(reason)
  expect(host.childNodes.length).toBe(0)
}

describe('definitions', () => {
  it('are frozen values that keep what the host gave, nested objects included', () => {
    expect(Object.isFrozen(testBlock)).toBe(true)
    expect(Object.isFrozen(testBlock.spec)).toBe(true)
    expect(Object.isFrozen(testBlock.spec.attrs)).toBe(true)
    expect(Object.isFrozen(testBlock.spec.parseDOM)).toBe(true)
    expect(Object.isFrozen(testBlock.commands)).toBe(true)
    expect(testBlock.kind).toBe('node')
    expect(testBlock.name).toBe('test_block')
    expect(testMark.kind).toBe('mark')
  })
})

describe('the test block', () => {
  it('FR-X1: is inserted by its command, saved and loaded with its attributes', () => {
    const editor = open({ content: doc(paragraph(text('Before'))) })
    expect(editor.run('insertTestBlock', { title: 'Hello', tone: 'loud' })).toBe('done')
    const saved = editor.getJSON()
    expect(saved.content).toContainEqual(block('Hello', 'loud'))
    expect(editor.setJSON(saved)).toBe('done')
    expect(editor.getJSON()).toEqual(saved)
  })

  it('FR-X1: is refused by its command when its attributes fail its validator', () => {
    const editor = open({ content: doc(paragraph(text('Before'))) })
    const before = editor.getJSON()
    expect(editor.run('insertTestBlock', { title: '  ' })).toBe('refused')
    expect(editor.run('insertTestBlock', { title: 'x', tone: 'shrill' })).toBe('refused')
    expect(editor.getJSON()).toEqual(before)
  })

  it('FR-X1: gets its node view on insertion and loses it on removal', () => {
    const editor = open({ content: doc(paragraph(text('Before'))) })
    expect(testBlockViews.created).toBe(0)
    editor.run('insertTestBlock', { title: 'Viewed' })
    expect(testBlockViews.created).toBe(1)
    expect(editor.view.dom.querySelector('.test-block-view')?.textContent).toBe('Viewed')
    const [context] = testBlockViews.contexts
    expect(context?.idPrefix).toBe('article')
    expect(context?.strings.editorLabel).toBe('Rich-text editor')

    const { state } = editor.view
    const position = context?.getPos() ?? -1
    editor.view.dispatch(
      state.tr.setSelection(NodeSelection.create(state.doc, position)).deleteSelection(),
    )
    expect(testBlockViews.destroyed).toBe(1)
    expect(editor.view.dom.querySelector('.test-block-view')).toBeNull()
  })

  it('lets a host or an adapter replace its node view by name', () => {
    const replacement: NodeViewFactory = ({ node }) => {
      const dom = document.createElement('section')
      dom.className = 'adapter-view'
      dom.textContent = String(node.attrs.title)
      return { dom }
    }
    const editor = open({ content: doc(block('Replaced')), nodeViews: { test_block: replacement } })
    expect(editor.view.dom.querySelector('.adapter-view')?.textContent).toBe('Replaced')
    expect(testBlockViews.created).toBe(0)
  })

  it('FR-J3: refuses a document whose test block fails its validator, leaving the editor unchanged', () => {
    const editor = open({ content: doc(block('Kept')) })
    const state = editor.view.state
    for (const invalid of [block(''), block('x', 'shrill'), doc(block('x', 'shrill'))]) {
      const json = 'content' in invalid ? invalid : doc(invalid)
      expect(() => editor.setJSON(json)).toThrow(DocumentError)
      expect(() => editor.setJSON(json)).toThrow(/test_block/)
    }
    expect(editor.view.state).toBe(state)
  })

  it('FR-J3: refuses a document whose mark fails its validator', () => {
    const editor = open()
    const highlighted = (colour: string) =>
      doc(paragraph(text('lit', [{ type: 'test_highlight', attrs: { colour } }])))
    expect(editor.setJSON(highlighted('green'))).toBe('done')
    expect(editor.getJSON()).toEqual(highlighted('green'))
    expect(() => editor.setJSON(highlighted('red'))).toThrow(/test_highlight/)
  })

  it('FR-X1: refuses an insertion that misses a required attribute', () => {
    const strict = defineNode({
      name: 'strict',
      spec: { group: 'block', atom: true, attrs: { required: {} }, toDOM: () => ['div'] },
      markdown: 'fenced',
      commands: { insertStrict: (attrs?: Record<string, unknown>) => insertNode('strict', attrs) },
    })
    const editor = open({ extensions: [strict] })
    expect(editor.run('insertStrict')).toBe('refused')
    expect(editor.run('insertStrict', {})).toBe('refused')
    expect(editor.run('insertStrict', { required: 'yes' })).toBe('done')
  })

  it('FR-X1: refuses an insertion whose filled content fails a validator', () => {
    const child = defineNode({
      name: 'child',
      spec: { atom: true, attrs: { label: { default: '' } }, toDOM: () => ['span'] },
      markdown: 'fenced',
      validate: ({ label }) => (label === '' ? 'label is empty' : null),
    })
    const box = defineNode({
      name: 'box',
      spec: { group: 'block', content: 'child', toDOM: () => ['div', 0] },
      markdown: 'fenced',
      commands: { insertBox: () => insertNode('box') },
    })
    expect(open({ extensions: [child, box] }).run('insertBox')).toBe('refused')
  })

  it('checks a command that needs the view with the view', () => {
    const viewOnly = defineNode({
      ...minimalNode('view_only'),
      commands: {
        needsView: () => (state, dispatch, view) => {
          if (!view) return false
          dispatch?.(state.tr.insertText('v'))
          return true
        },
      },
    })
    expect(open({ extensions: [viewOnly] }).run('needsView')).toBe('done')
  })

  it('FR-J3: turns a validator that throws into a document error naming the node', () => {
    const throwing = defineNode({
      ...minimalNode('throwing'),
      validate: () => {
        throw new TypeError('boom')
      },
    })
    const editor = open({ extensions: [throwing] })
    expect(() => editor.setJSON(doc({ type: 'throwing' }))).toThrow(DocumentError)
    expect(() => editor.setJSON(doc({ type: 'throwing' }))).toThrow(/throwing.*boom/)
  })

  it('refuses an unknown command name with a configuration error', () => {
    expect(() => open().run('noSuchCommand')).toThrow(ConfigurationError)
  })
})

const minimalNode = (name: string) =>
  defineNode({
    name,
    spec: { group: 'block', atom: true, toDOM: () => ['div'] },
    markdown: 'fenced',
  })

describe('registration', () => {
  const minimal = (name: string, spec: object = { group: 'block', atom: true }) =>
    defineNode({ name, spec, markdown: 'fenced', ...{} })

  it('FR-X2: refuses two definitions with the same name', () => {
    expectRefused([minimal('twin'), minimal('twin')], 'twin', /defined twice/)
    expectRefused(
      [minimal('twin'), defineMark({ name: 'twin', spec: {}, markdown: { loss: 'text' } })],
      'twin',
      /defined twice/,
    )
  })

  it('FR-X2: refuses a definition named like a built-in node', () => {
    for (const name of ['paragraph', 'doc', 'text'])
      expectRefused([minimal(name)], name, /built-in/)
  })

  it('FR-X2: refuses a node specification that ProseMirror refuses', () => {
    expectRefused(
      [minimal('broken', { group: 'block', content: 'nothing_like_this+' })],
      'broken',
      /nothing_like_this/,
    )
  })

  it('FR-X2: names the definition that ProseMirror refuses, even with forward references', () => {
    const extensions = [
      minimal('a_node', { group: 'block', content: 'c_node+' }),
      minimal('b_node', { group: 'block', content: 'nothing+' }),
      minimal('c_node', { atom: true }),
    ]
    expect(() =>
      createEditor({ mount: document.createElement('div'), idPrefix: 'x', extensions }),
    ).toThrow(/^b_node: .*nothing/)
  })

  it('FR-X2: refuses a definition that defineNode or defineMark did not make', () => {
    const widget = {
      kind: 'widget',
      name: 'widget',
      spec: {},
      markdown: 'fenced',
    } as unknown as Definition
    expectRefused([widget], 'widget', /kind/)
    const specless = { kind: 'node', name: 'specless', markdown: 'fenced' } as unknown as Definition
    expectRefused([specless], 'specless', /spec/)
  })

  it('FR-X2: turns a render rule that throws on its sample into a configuration error', () => {
    const throwing = minimal('throws_on_sample', {
      group: 'block',
      atom: true,
      toDOM: () => {
        throw new TypeError('no sample')
      },
    })
    expectRefused([throwing], 'throws_on_sample', /no sample/)
  })

  it('FR-X2: checks every render, so that data cannot reach a refused output', () => {
    const switching = defineNode({
      name: 'switching',
      spec: {
        group: 'block',
        atom: true,
        attrs: { unsafe: { default: false } },
        toDOM: (node) => (node.attrs.unsafe ? ['div', { onclick: 'x()' }] : ['div']),
      },
      markdown: 'fenced',
      commands: {
        insertUnsafe: () => (state, dispatch) => {
          const type = state.schema.nodes.switching
          if (!type) return false
          dispatch?.(state.tr.replaceSelectionWith(type.create({ unsafe: true })))
          return true
        },
      },
    })
    const editor = open({ extensions: [switching] })
    const before = editor.getJSON()
    expect(() => editor.setJSON(doc({ type: 'switching', attrs: { unsafe: true } }))).toThrow(
      /switching.*onclick/,
    )
    expect(editor.getJSON()).toEqual(before)
    expect(() => editor.run('insertUnsafe')).toThrow(ConfigurationError)
    expect(editor.view.dom.querySelector('[onclick]')).toBeNull()
  })

  it('FR-X2: refuses elements that run code, style, load resources, hold raw text or foreign content, and resource attributes', () => {
    for (const tag of [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'link',
      'meta',
      'base',
      'SCRIPT',
      'textarea',
      'title',
      'noscript',
      'xmp',
      'noembed',
      'noframes',
      'plaintext',
      'template',
      'svg',
      'math',
      'animate',
      'set',
    ]) {
      expectRefused(
        [minimal('bad_tag', { group: 'block', atom: true, toDOM: () => [tag] })],
        'bad_tag',
        /tag/,
      )
    }
    for (const attribute of [
      'src',
      'srcset',
      'srcdoc',
      'poster',
      'action',
      'formaction',
      'background',
      'data',
      'SRC',
    ]) {
      const toDOM = () => ['div', ['span', { [attribute]: 'https://example.org/x' }]]
      expectRefused(
        [minimal('bad_attribute', { group: 'block', atom: true, toDOM })],
        'bad_attribute',
        /attribute/,
      )
    }
  })

  it('FR-X2: refuses a name that is not a plain identifier', () => {
    expectRefused([minimal('has space')], 'has space', /name/)
  })

  it('FR-M4: refuses a definition without a Markdown mapping', () => {
    const unmapped = { ...minimal('unmapped'), markdown: undefined } as unknown as Definition
    expectRefused([unmapped], 'unmapped', /Markdown/)
    const inlineFenced = minimal('inline_atom', { group: 'inline', inline: true, atom: true })
    expectRefused([inlineFenced], 'inline_atom', /fenced/)
  })

  it('FR-M4: refuses a Markdown mapping that does not fit the kind of definition', () => {
    const lossyBlock = defineNode({ ...minimal('lossy_block'), markdown: { loss: 'text' } })
    expectRefused([lossyBlock], 'lossy_block', /Markdown/)
    const fencedMark = defineMark({ name: 'fenced_mark', spec: {}, markdown: 'fenced' })
    expectRefused([fencedMark], 'fenced_mark', /fenced/)
    const unknown = { ...minimal('odd_mapping'), markdown: 'yaml' } as unknown as Definition
    expectRefused([unknown], 'odd_mapping', /Markdown/)
    const notCommonMark = {
      ...minimal('image_like'),
      markdown: { commonmark: 'image' },
    } as unknown as Definition
    expectRefused([notCommonMark], 'image_like', /Markdown/)
    const markAsBlock = defineMark({
      name: 'para_mark',
      spec: {},
      markdown: { commonmark: 'paragraph' },
    })
    expectRefused([markAsBlock], 'para_mark', /Markdown/)
    const blockAsMark = defineNode({
      ...minimal('strong_block'),
      markdown: { commonmark: 'strong' },
    })
    expectRefused([blockAsMark], 'strong_block', /Markdown/)
    const reused = defineNode({
      ...minimal('second_paragraph'),
      markdown: { commonmark: 'paragraph' },
    })
    expect(() => open({ extensions: [reused] })).not.toThrow()
  })

  it('FR-X2: refuses a node view for a node that is not registered', () => {
    const host = document.createElement('div')
    host.id = 'refused'
    const nodeViews = { no_such_node: () => ({ dom: document.createElement('div') }) }
    expect(() => createEditor({ mount: host, nodeViews })).toThrow(/no_such_node/)
    expect(() => createEditor({ mount: host, nodeViews })).toThrow(ConfigurationError)
    expect(host.childNodes.length).toBe(0)
  })

  it('FR-X2: checks the render rule of a mark on a sample', () => {
    const styled = defineMark({
      name: 'styled_mark',
      spec: { toDOM: () => ['span', { style: 'color: red' }, 0] },
      markdown: { loss: 'text' },
    })
    expectRefused([styled], 'styled_mark', /style/)
  })

  it('FR-X2: checks the render rule of a node that cannot be sampled when it is first rendered', () => {
    const unsampled = defineNode({
      name: 'unsampled',
      spec: {
        group: 'block',
        atom: true,
        attrs: { required: {} },
        toDOM: () => ['div', { onclick: 'x()' }],
      },
      markdown: 'fenced',
    })
    const editor = open({ extensions: [unsampled] })
    const json = doc({ type: 'unsampled', attrs: { required: 'yes' } })
    expect(() => editor.setJSON(json)).toThrow(ConfigurationError)
    expect(() => editor.setJSON(json)).toThrow(/unsampled.*onclick/)
  })

  it('FR-X2: refuses a render rule that the server renderer could not use', () => {
    const rendering = (name: string, toDOM: () => unknown) =>
      minimal(name, { group: 'block', atom: true, toDOM })
    expectRefused([rendering('dom_node', () => document.createElement('div'))], 'dom_node', /array/)
    expectRefused([rendering('styled', () => ['div', { style: 'color: red' }])], 'styled', /style/)
    expectRefused([rendering('handler', () => ['div', { onclick: 'x()' }])], 'handler', /onclick/)
    expectRefused([rendering('spaced', () => ['svg rect', {}])], 'spaced', /tag/)
    expectRefused(
      [rendering('nested', () => ['div', ['span', { 'xlink:href': '#a' }]])],
      'nested',
      /xlink:href/,
    )
  })

  it('FR-X2: refuses two definitions that declare the same command', () => {
    const command = { twice: () => () => false }
    expectRefused(
      [
        defineNode({ ...minimal('first'), commands: command }),
        defineNode({ ...minimal('second'), commands: command }),
      ],
      'second',
      /twice/,
    )
  })
})
