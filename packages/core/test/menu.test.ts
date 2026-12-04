// SPDX-License-Identifier: CECILL-C
// The headless slash menu (M1-T10): opening, filtering, keyboard, selection, ARIA attributes and
// announcements (FR-L1 to FR-L5), with its composition paths (FR-I1, FR-I2) and the test block's
// slash entry (FR-X1).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { undo } from 'prosemirror-history'
import { Selection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  defaultStrings,
  defineMark,
  defineNode,
  type Editor,
  type EditorOptions,
  insertNode,
  type NodeJSON,
  type Strings,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import {
  br,
  caretAtStart,
  closeAll,
  code,
  countDispatches,
  doc,
  h,
  open,
  p,
  press,
  text,
  type,
} from './support/editing.ts'
import { type TestRenderer, testRenderer } from './support/menu-renderer.ts'
import { testBlock, testBlockViews } from './support/test-block.ts'

const BUILT_IN_ENTRIES = [
  'paragraph',
  'heading-1',
  'heading-2',
  'heading-3',
  'blockquote',
  'bullet-list',
  'ordered-list',
  'horizontal-rule',
]
const ALL_ENTRIES = [...BUILT_IN_ENTRIES, 'test-block']
const empty: NodeJSON = { type: 'paragraph' }

const caption = defineNode({
  name: 'caption_block',
  spec: { group: 'block', content: 'inline*', toDOM: () => ['p', { class: 'caption' }, 0] },
  markdown: 'fenced',
  slash: [
    {
      id: 'caption',
      label: 'Légende',
      keywords: ['Écriture sous image'],
      command: (state, dispatch) => {
        const type = state.schema.nodes.caption_block
        if (!type) return false
        dispatch?.(state.tr.setBlockType(state.selection.from, state.selection.to, type))
        return true
      },
    },
  ],
})

type Opened = { editor: Editor; renderer: TestRenderer; announced: string[] }

const created: TestRenderer[] = []
afterEach(() => {
  closeAll()
  for (const renderer of created.splice(0)) renderer.host.remove()
})

function menuEditor(content: NodeJSON = doc(empty), options: Partial<EditorOptions> = {}): Opened {
  const renderer = testRenderer()
  created.push(renderer)
  const announced: string[] = []
  const editor = open(content, {
    extensions: [testBlock],
    onMenu: renderer.onMenu,
    onAnnounce: (message) => announced.push(message),
    ...options,
  })
  renderer.attach(editor)
  caretAtStart(editor)
  return { editor, renderer, announced }
}

const ids = (editor: Editor) => editor.menu.state().items.map((item) => item.id)
const activeId = (editor: Editor) => editor.menu.state().items.find((item) => item.active)?.id

/** Moves the caret to the end of the document's text. */
function caretAtEnd(editor: Editor): void {
  const { view } = editor
  view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
}

/** Deletes `count` characters before the caret, as Backspace does in a browser. */
function erase(editor: Editor, count: number): void {
  const { view } = editor
  const { head } = view.state.selection
  view.dispatch(view.state.tr.delete(head - count, head))
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

describe('slash menu', () => {
  it('FR-L1: opens on / at the start of an empty text block, with every entry in order', () => {
    const { editor } = menuEditor()
    expect(editor.menu.state().open).toBe(false)
    type(editor, '/')
    const state = editor.menu.state()
    expect(state.open).toBe(true)
    expect(state.query).toBe('')
    expect(ids(editor)).toEqual(ALL_ENTRIES)
    expect(editor.getJSON()).toEqual(doc(p('/')))
  })

  it('FR-L1: opens after a space and after a hard break', () => {
    const afterSpace = menuEditor(doc(p('Hello '))).editor
    caretAtEnd(afterSpace)
    type(afterSpace, '/')
    expect(afterSpace.menu.state().open).toBe(true)
    const afterBreak = menuEditor(doc(p(text('Line'), br))).editor
    caretAtEnd(afterBreak)
    type(afterBreak, '/')
    expect(afterBreak.menu.state().open).toBe(true)
  })

  it('FR-L1: stays closed inside a word and inside inline code', () => {
    const word = menuEditor(doc(p('and'))).editor
    caretAtEnd(word)
    type(word, '/or')
    expect(word.menu.state().open).toBe(false)
    expect(word.getJSON()).toEqual(doc(p('and/or')))
    const inCode = menuEditor(doc(p(text('x ', code)))).editor
    caretAtEnd(inCode)
    type(inCode, '/')
    expect(inCode.menu.state().open).toBe(false)
  })

  it('FR-L1: closes when the query starts with a space, the caret leaves it or / is deleted', () => {
    const { editor } = menuEditor()
    type(editor, '/ ')
    expect(editor.menu.state().open).toBe(false)
    type(editor, 'x /he')
    expect(editor.menu.state().query).toBe('he')
    caretAtStart(editor)
    expect(editor.menu.state().open).toBe(false)
    caretAtEnd(editor)
    expect(editor.menu.state().open).toBe(false) // closed stays closed until a new /
    const other = menuEditor().editor
    type(other, '/h')
    erase(other, 2)
    expect(other.menu.state().open).toBe(false)
  })

  it('FR-L2: ignores case and accents in labels and keywords; no match gives an empty list', () => {
    const { editor, announced } = menuEditor(undefined, { extensions: [testBlock, caption] })
    type(editor, '/legende')
    expect(ids(editor)).toEqual(['caption'])
    erase(editor, 7)
    type(editor, 'LÉGENDE')
    expect(ids(editor)).toEqual(['caption'])
    erase(editor, 7)
    type(editor, 'ecriture')
    expect(ids(editor)).toEqual(['caption'])
    type(editor, 'zzz')
    expect(editor.menu.state()).toMatchObject({ open: true, items: [] })
    expect(announced.at(-1)).toBe('No result')
  })

  it('FR-L2: matches the localised labels of the built-in entries', () => {
    const { editor } = menuEditor(undefined, {
      strings: { slashHeading: (level) => `Titre ${level}` },
    })
    type(editor, '/titre')
    expect(ids(editor)).toEqual(['heading-1', 'heading-2', 'heading-3'])
    expect(editor.menu.state().items[0]?.label).toBe('Titre 1')
  })

  it('FR-L3: the arrows move the active entry and stop at both ends; Home and End stay with the caret', () => {
    const { editor } = menuEditor()
    type(editor, '/head')
    expect(activeId(editor)).toBe('heading-1')
    const before = editor.view.state.selection.head
    expect(press(editor, { key: 'ArrowUp' })).toBe(true)
    expect(activeId(editor)).toBe('heading-1')
    press(editor, { key: 'ArrowDown' })
    expect(activeId(editor)).toBe('heading-2')
    press(editor, { key: 'ArrowDown' })
    expect(press(editor, { key: 'ArrowDown' })).toBe(true)
    expect(activeId(editor)).toBe('heading-3')
    press(editor, { key: 'ArrowUp' })
    expect(activeId(editor)).toBe('heading-2')
    expect(editor.view.state.selection.head).toBe(before)
    expect(editor.getJSON()).toEqual(doc(p('/head')))
    expect(press(editor, { key: 'Home' })).toBe(false)
    expect(press(editor, { key: 'End' })).toBe(false)
  })

  it('FR-L3: Escape closes the menu and leaves /query in the text; focus stays in the editable area', () => {
    const { editor } = menuEditor()
    editor.view.focus()
    type(editor, '/quo')
    press(editor, { key: 'ArrowDown' })
    expect(press(editor, { key: 'Escape' })).toBe(true)
    expect(editor.menu.state().open).toBe(false)
    expect(editor.getJSON()).toEqual(doc(p('/quo')))
    expect(document.activeElement).toBe(editor.view.dom)
    type(editor, 'te')
    expect(editor.menu.state().open).toBe(false)
  })

  it('FR-L3 and FR-L4: Enter runs the active entry and removes /query in one transaction, one undo step', () => {
    const { editor } = menuEditor()
    editor.view.focus()
    type(editor, '/head')
    press(editor, { key: 'ArrowDown' })
    const dispatches = countDispatches(editor)
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(dispatches.count).toBe(1)
    expect(editor.getJSON()).toEqual(doc(h(2)))
    expect(editor.menu.state().open).toBe(false)
    expect(document.activeElement).toBe(editor.view.dom)
    undo(editor.view.state, editor.view.dispatch)
    expect(editor.getJSON()).toEqual(doc(p('/head')))
  })

  it('FR-L4: a pointer click on an option runs its entry the same way', () => {
    const { editor, renderer } = menuEditor(doc(p('Intro '), empty))
    caretAtEnd(editor)
    type(editor, '/divi')
    const option = renderer.option('horizontal-rule')
    expect(option).not.toBeNull()
    option?.dispatchEvent(new testWindow.MouseEvent('click', { bubbles: true }) as unknown as Event)
    expect(editor.getJSON().content?.[1]).toEqual({ type: 'horizontal_rule' })
    expect(JSON.stringify(editor.getJSON())).not.toContain('/divi')
    undo(editor.view.state, editor.view.dispatch)
    expect(editor.getJSON()).toEqual(doc(p('Intro '), p('/divi')))
  })

  it('FR-L4: Enter with no result is left to the document', () => {
    const { editor } = menuEditor()
    type(editor, '/zzz')
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(p('/zzz'), empty))
    expect(editor.menu.state().open).toBe(false)
  })

  it('FR-L4: select refuses an entry that is not listed or a closed menu', () => {
    const { editor } = menuEditor()
    expect(editor.menu.select('paragraph')).toBe('refused')
    type(editor, '/head')
    expect(editor.menu.select('blockquote')).toBe('refused')
    expect(editor.menu.select('unknown')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('/head')))
    expect(editor.menu.select('heading-3')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(h(3)))
  })

  it('FR-L5: the editable area, the listbox and the options carry the ARIA attributes', () => {
    const { editor, renderer } = menuEditor()
    const area = editor.view.dom
    type(editor, '/')
    const listbox = renderer.host.querySelector('ul')
    expect(listbox?.id).toBe('article-menu')
    expect(listbox?.getAttribute('role')).toBe('listbox')
    expect(listbox?.getAttribute('aria-label')).toBe('Insert menu')
    expect(listbox?.className).toBe('belisama-menu')
    expect(area.classList.contains('belisama-editor')).toBe(true)
    expect(area.getAttribute('aria-controls')).toBe('article-menu')
    expect(area.getAttribute('aria-autocomplete')).toBe('list')
    expect(area.getAttribute('aria-activedescendant')).toBe('article-option-paragraph')
    expect(area.getAttribute('role')).toBe('textbox')
    expect(area.hasAttribute('aria-expanded')).toBe(false)
    const options = [...renderer.host.querySelectorAll('li')]
    expect(options.map((o) => o.id)).toEqual(ALL_ENTRIES.map((id) => `article-option-${id}`))
    expect(options.every((o) => o.getAttribute('role') === 'option')).toBe(true)
    expect(options.every((o) => o.className === 'belisama-menu-option')).toBe(true)
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(
      ALL_ENTRIES.map((_, i) => (i === 0 ? 'true' : 'false')),
    )
    press(editor, { key: 'ArrowDown' })
    expect(area.getAttribute('aria-activedescendant')).toBe('article-option-heading-1')
    expect(renderer.option('heading-1')?.getAttribute('aria-selected')).toBe('true')
    expect(renderer.option('paragraph')?.getAttribute('aria-selected')).toBe('false')
    type(editor, 'zzz')
    expect(area.hasAttribute('aria-activedescendant')).toBe(false)
    expect(area.getAttribute('aria-controls')).toBe('article-menu')
    press(editor, { key: 'Escape' })
    for (const name of ['aria-controls', 'aria-activedescendant', 'aria-autocomplete']) {
      expect(area.hasAttribute(name), name).toBe(false)
    }
    expect(renderer.host.children).toHaveLength(0)
  })

  it('FR-L5: announces the opening, each change of the result count and the closing', () => {
    const { editor, announced } = menuEditor()
    type(editor, '/')
    expect(announced).toEqual(['Insert menu, 9 results'])
    type(editor, 'h')
    const afterH = announced.length
    type(editor, 'ead')
    expect(announced.at(-1)).toBe('3 results')
    type(editor, 'ing 2')
    expect(announced.at(-1)).toBe('1 result')
    press(editor, { key: 'Escape' })
    expect(announced.at(-1)).toBe('Menu closed')
    expect(afterH).toBeGreaterThan(1)
    const count = announced.length
    type(editor, 'x')
    expect(announced).toHaveLength(count)
  })

  it('FR-L5: announces through a polite live region next to the editable area by default', () => {
    const editor = open(doc(empty))
    caretAtStart(editor)
    const mount = editor.view.dom.parentElement as HTMLElement
    const region = mount.querySelector('[aria-live]')
    expect(region?.getAttribute('aria-live')).toBe('polite')
    expect(region?.parentElement).toBe(mount)
    type(editor, '/')
    expect(region?.textContent).toBe('Insert menu, 8 results')
    editor.destroy()
    expect(mount.querySelector('[aria-live]')).toBeNull()
  })

  it('FR-L5: creates no live region when the host announces', () => {
    const { editor } = menuEditor()
    expect(editor.view.dom.parentElement?.querySelector('[aria-live]')).toBeNull()
  })

  it('closes when the editable area loses the focus', () => {
    const { editor } = menuEditor()
    editor.view.focus()
    type(editor, '/')
    editor.view.dom.dispatchEvent(new testWindow.FocusEvent('blur') as unknown as Event)
    expect(editor.menu.state().open).toBe(true) // the focus stayed
    ;(editor.view.dom as HTMLElement).blur()
    expect(editor.menu.state().open).toBe(false)
    expect(editor.getJSON()).toEqual(doc(p('/')))
  })

  it('FR-L5: setJSON (and so setMarkdown) closes an open menu, tells the renderer and announces it', () => {
    const { editor, renderer, announced } = menuEditor()
    type(editor, '/he')
    editor.setJSON(doc(p('x')))
    expect(editor.menu.state().open).toBe(false)
    expect(renderer.states.at(-1)?.open).toBe(false)
    expect(renderer.host.children).toHaveLength(0)
    expect(announced.at(-1)).toBe('Menu closed')
    expect(editor.view.dom.hasAttribute('aria-controls')).toBe(false)
  })

  it('FR-L4: typing after a selection is a new undo step', () => {
    const { editor } = menuEditor()
    type(editor, '/head')
    press(editor, { key: 'Enter' })
    type(editor, 'Title')
    undo(editor.view.state, editor.view.dispatch)
    expect(editor.getJSON()).toEqual(doc(h(1)))
    undo(editor.view.state, editor.view.dispatch)
    expect(editor.getJSON()).toEqual(doc(p('/head')))
  })

  it('close() closes the menu and leaves the text', () => {
    const { editor, renderer } = menuEditor()
    type(editor, '/he')
    editor.menu.close()
    expect(editor.menu.state().open).toBe(false)
    expect(renderer.states.at(-1)?.open).toBe(false)
    expect(editor.getJSON()).toEqual(doc(p('/he')))
  })

  it('FR-X1: the slash entry of the test block inserts it with its attributes and node view', () => {
    const { editor } = menuEditor()
    const created = testBlockViews.created
    type(editor, '/test')
    expect(ids(editor)).toEqual(['test-block'])
    press(editor, { key: 'Enter' })
    expect(editor.getJSON().content?.[0]).toEqual({
      type: 'test_block',
      attrs: { title: 'From the menu', tone: 'loud' },
    })
    expect(testBlockViews.created).toBe(created + 1)
  })

  it('FR-I2: keys flagged isComposing are left to the input method while the menu is open', () => {
    const { editor } = menuEditor()
    editor.view.focus()
    type(editor, '/head')
    const before = editor.menu.state()
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) {
      expect(press(editor, { key, isComposing: true }), key).toBe(false)
    }
    expect(editor.menu.state()).toEqual(before)
    expect(editor.getJSON()).toEqual(doc(p('/head')))
  })

  it('FR-I2: / typed during a composition does not open the menu', () => {
    const { editor } = menuEditor()
    compose(editor, 'compositionstart')
    type(editor, '/')
    expect(editor.menu.state().open).toBe(false)
    compose(editor, 'compositionend')
  })

  it('FR-I1: a selection requested during a composition is queued, then runs on the mapped range', async () => {
    const settled: unknown[] = []
    const { editor } = menuEditor(doc(p('Intro'), empty), {
      onSettled: (s) => settled.push(s),
    })
    caretAtEnd(editor)
    type(editor, '/quo')
    compose(editor, 'compositionstart')
    const { view } = editor
    expect(editor.menu.select('blockquote')).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p('Intro'), p('/quo')))
    view.dispatch(view.state.tr.insertText('New ', 1)) // the range moves meanwhile
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([{ name: 'menu', outcome: 'done' }])
    expect(editor.getJSON()).toEqual(doc(p('New Intro'), { type: 'blockquote', content: [empty] }))
  })

  it('FR-G2: shows and announces no default string when the host supplies every string', () => {
    const strings: Strings = {
      editorLabel: '[editorlabel]',
      placeholder: '[placeholder]',
      headingFocused: (level, title) => `[headingfocused ${level} ${title}]`,
      menuLabel: '[menulabel]',
      menuOpened: (count) => `[menuopened ${count}]`,
      menuResults: (count) => `[menuresults ${count}]`,
      menuClosed: '[menuclosed]',
      slashParagraph: '[slashparagraph]',
      slashHeading: (level) => `[slashheading ${level}]`,
      slashBlockquote: '[slashblockquote]',
      slashBulletList: '[slashbulletlist]',
      slashOrderedList: '[slashorderedlist]',
      slashHorizontalRule: '[slashhorizontalrule]',
      suggestionEntered: ({ label }) => `[suggestionentered ${label}]`,
      suggestionsApplied: (count) => `[suggestionsapplied ${count}]`,
      suggestionsIgnored: (count) => `[suggestionsignored ${count}]`,
      suggestionsStale: (count) => `[suggestionsstale ${count}]`,
      blockMoved: (at, count) => `[blockmoved ${at} ${count}]`,
      blockNotMoved: (direction) => `[blocknotmoved ${direction}]`,
      blockProtected: () => '[blockprotected]',
      blockDuplicated: (at, count) => `[blockduplicated ${at} ${count}]`,
      blockDeleted: (count) => `[blockdeleted ${count}]`,
      blockSelected: (at, count) => `[blockselected ${at} ${count}]`,
      blockReleased: () => '[blockreleased]',
      blockHandle: (position, count) => `[blockhandle ${position} ${count}]`,
      blockActionsLabel: (at, count) => `[blockactionslabel ${at} ${count}]`,
      blockMoveUp: '[blockmoveup]',
      blockMoveDown: '[blockmovedown]',
      blockDuplicate: '[blockduplicate]',
      blockDelete: '[blockdelete]',
      blockSelect: '[blockselect]',
      filesPending: (count) => `[filespending ${count}]`,
      filesInserted: (count) => `[filesinserted ${count}]`,
      filesRefused: (count) => `[filesrefused ${count}]`,
    }
    const { editor, renderer, announced } = menuEditor(undefined, { strings, extensions: [] })
    type(editor, '/')
    press(editor, { key: 'ArrowDown' })
    type(editor, 'slashh')
    press(editor, { key: 'Escape' })
    const shown = [
      renderer.host.outerHTML,
      ...renderer.states.flatMap((s) => s.items.map((i) => i.label)),
    ]
    type(editor, ' /')
    shown.push(
      renderer.host.outerHTML,
      editor.view.dom.parentElement?.outerHTML ?? '',
      ...announced,
    )
    const defaults = [
      // The empty default placeholder shows nothing, and any text contains the empty string.
      ...Object.values(defaultStrings).filter((value) => typeof value === 'string' && value !== ''),
      defaultStrings.menuOpened(8),
      defaultStrings.menuResults(3),
      defaultStrings.menuResults(1),
      defaultStrings.menuResults(0),
      defaultStrings.slashHeading(1),
    ]
    for (const value of defaults) {
      for (const text of shown) expect(text).not.toContain(value)
    }
    expect(announced).toContain('[menuopened 8]')
    expect(announced).toContain('[menuclosed]')
  })
})

describe('applicable slash entries (ADR 0010, section 2.3)', () => {
  /** An entry that applies only where the caret's paragraph is the document's first child. */
  const firstOnly = defineNode({
    name: 'first_block',
    spec: { group: 'block', atom: true, toDOM: () => ['div', { class: 'first' }] },
    markdown: 'fenced',
    slash: [
      {
        id: 'first-only',
        label: 'First only',
        command: insertNode('first_block'),
        when: (state) => state.selection.$from.index(0) === 0,
      },
    ],
  })
  /** An isolating container that holds one paragraph, as a table cell does. */
  const cell = defineNode({
    name: 'test_cell',
    spec: {
      group: 'block',
      content: 'paragraph',
      isolating: true,
      toDOM: () => ['div', { class: 'test-cell' }, 0],
    },
    markdown: 'fenced',
  })
  /** An isolating container that holds several paragraphs, as a quote's body does. */
  const box = defineNode({
    name: 'test_box',
    spec: {
      group: 'block',
      content: 'paragraph+',
      isolating: true,
      toDOM: () => ['section', { class: 'test-box' }, 0],
    },
    markdown: 'fenced',
  })
  const extensions = [testBlock, firstOnly, cell, box]

  it('FR-L1: lists an entry with `when` only where it holds, on the state where the menu opened', () => {
    const first = menuEditor(doc(empty, p('second')), { extensions }).editor
    type(first, '/')
    expect(ids(first)).toEqual([...ALL_ENTRIES, 'first-only'])
    closeAll()
    const second = menuEditor(doc(p('first'), empty), { extensions }).editor
    second.view.dispatch(second.view.state.tr.setSelection(Selection.atEnd(second.view.state.doc)))
    type(second, '/')
    expect(ids(second)).toEqual(ALL_ENTRIES)
  })

  it('FR-L1: hides the entries without `when` where the nearest isolating ancestor cannot hold a block', () => {
    const { editor } = menuEditor(doc({ type: 'test_cell', content: [empty] }), { extensions })
    type(editor, '/')
    expect(editor.menu.state().open).toBe(true)
    expect(ids(editor)).toEqual(['first-only'])
    type(editor, 'f')
    expect(ids(editor)).toEqual(['first-only'])
  })

  it('FR-L1: keeps every entry in an isolating ancestor that can hold one more block, even only a paragraph', () => {
    const { editor } = menuEditor(doc({ type: 'test_box', content: [empty] }), { extensions })
    type(editor, '/')
    expect(ids(editor)).toEqual([...ALL_ENTRIES, 'first-only'])
  })
})

describe('slash entries at registration', () => {
  const entry = { id: 'x', label: 'X', command: insertNode('x_block') }
  const block = (name: string, slash: unknown) =>
    defineNode({
      name,
      spec: { group: 'block', atom: true, toDOM: () => ['div', { class: name }] },
      markdown: 'fenced',
      slash: slash as never,
    })

  it('FR-X2: refuses a slash-entry id declared twice', () => {
    expect(() =>
      open(doc(empty), { extensions: [block('x_block', [entry]), block('y_block', [entry])] }),
    ).toThrow(new ConfigurationError('y_block: the slash entry "x" is declared twice'))
    expect(() =>
      open(doc(empty), { extensions: [block('x_block', [{ ...entry, id: 'paragraph' }])] }),
    ).toThrow(ConfigurationError)
  })

  it('FR-X2: refuses a label that fails or gives no text, and slash entries on a mark', () => {
    const failing = () => {
      throw new Error('boom')
    }
    for (const label of [failing, () => 42]) {
      expect(() =>
        open(doc(empty), { extensions: [block('x_block', [{ ...entry, label }])] }),
      ).toThrow(ConfigurationError)
    }
    const mark = { ...defineMark({ name: 'x_mark', spec: {}, markdown: { loss: 'text' } }) }
    expect(() => open(doc(empty), { extensions: [{ ...mark, slash: [entry] } as never] })).toThrow(
      new ConfigurationError('x_mark: a mark has no slash entries'),
    )
  })

  it('refuses strings of the wrong kind', () => {
    for (const strings of [{ menuOpened: 'Opened' }, { menuLabel: () => 'Menu' }]) {
      expect(
        () => open(doc(empty), { strings: strings as never }),
        JSON.stringify(strings),
      ).toThrow(ConfigurationError)
    }
  })

  it('FR-X2: refuses a malformed slash entry', () => {
    for (const bad of [
      [{ ...entry, id: 'has space' }],
      [{ ...entry, id: '' }],
      [{ ...entry, label: 3 }],
      [{ ...entry, command: 'insert' }],
      [{ ...entry, keywords: 'x' }],
      [{ ...entry, when: true }],
      'not a list',
    ]) {
      expect(
        () => open(doc(empty), { extensions: [block('x_block', bad)] }),
        JSON.stringify(bad),
      ).toThrow(ConfigurationError)
    }
  })
})

describe('choosing the type a block already has (MC-2 finding, 2026-12-04)', () => {
  it('MC-2: Heading 1 on a heading 1 removes /query and closes the menu, the heading unchanged', () => {
    const { editor } = menuEditor(doc(h(1, 'Mon titre')))
    type(editor, '/ti')
    expect(activeId(editor)).toBe('heading-1')
    press(editor, { key: 'Enter' })
    expect(editor.menu.state().open).toBe(false)
    expect(editor.getJSON()).toEqual(doc(h(1, 'Mon titre')))
  })

  it('MC-2: Paragraph on a paragraph removes /query and closes the menu; one undo brings it back', () => {
    const { editor } = menuEditor(doc(p('Texte')))
    type(editor, '/para')
    press(editor, { key: 'Enter' })
    expect(editor.menu.state().open).toBe(false)
    expect(editor.getJSON()).toEqual(doc(p('Texte')))
    undo(editor.view.state, editor.view.dispatch)
    expect(editor.getJSON()).toEqual(doc(p('/paraTexte')))
  })

  it('MC-2: Heading 2 on a heading 1 still sets level 2', () => {
    const { editor } = menuEditor(doc(h(1, 'Mon titre')))
    type(editor, '/h2')
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(h(2, 'Mon titre')))
  })

  it('MC-2: the setHeading command keeps its meaning: refused on a heading of that level', () => {
    const { editor } = menuEditor(doc(h(1, 'Mon titre')))
    expect(editor.can('setHeading', 1)).toBe(false)
  })
})
