// SPDX-License-Identifier: CECILL-C
// The block actions menu, M6-T13 (ADR 0009, section 4): a headless APG menu button whose state
// gives the roles, ids, focus order, disabled states and platform shortcuts; its keys move, select
// and close; closing returns focus to the editor with block mode kept; host items run by name.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { type Command, Plugin, PluginKey } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type BlockActionsOptions,
  type BlockMenuState,
  blockActions,
  blockActionsFeature,
} from '../src/block-actions.ts'
import {
  ConfigurationError,
  defaultStrings,
  type Editor,
  type EditorOptions,
  type Feature,
  type NodeJSON,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, open, p, press, select } from './support/editing.ts'

afterEach(closeAll)

const SELECTED = 'belisama-block-selected'
const IDS = ['moveUp', 'moveDown', 'duplicate', 'delete', 'select']

/** A host feature with a command that stamps its argument at the start of the document. */
const STAMPED = new PluginKey<string>('stamped')
const stamp: Feature = {
  name: 'stamp',
  plugins: () => [
    new Plugin<string>({
      key: STAMPED,
      state: { init: () => '', apply: (tr, value) => tr.getMeta(STAMPED) ?? value },
    }),
  ],
  commands: {
    stamp:
      (text?: unknown): Command =>
      (state, dispatch) => {
        if (typeof text !== 'string') return false
        dispatch?.(state.tr.setMeta(STAMPED, text))
        return true
      },
  },
}

function editorWith(
  options: BlockActionsOptions = {},
  editorOptions: Partial<EditorOptions> = {},
  content: NodeJSON = doc(p('Alpha'), p('Bravo'), p('Charlie'), p('Delta')),
) {
  const said: string[] = []
  const pushed: BlockMenuState[] = []
  const editor = open(content, {
    features: [blockActionsFeature({ onMenu: (state) => pushed.push(state), ...options }), stamp],
    onAnnounce: (text) => said.push(text),
    ...editorOptions,
  })
  return { editor, said, pushed, actions: blockActions(editor) }
}
const texts = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((child) => {
    out.push(child.textContent)
  })
  return out
}
const marked = (editor: Editor) =>
  [...editor.view.dom.children].flatMap((child, index) =>
    child.classList.contains(SELECTED) ? [index] : [],
  )
const key = (name: string, init: Record<string, boolean> = {}) =>
  new testWindow.KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  }) as unknown as KeyboardEvent
/** Focus leaves the editor for the host's menu, as when the host focuses the active item. */
function focusMenu(editor: Editor): HTMLElement {
  const item = document.createElement('div')
  item.tabIndex = 0
  document.body.append(item)
  item.focus()
  editor.view.dom.dispatchEvent(new testWindow.FocusEvent('blur') as unknown as Event)
  return item
}
const shortcuts = (state: BlockMenuState) =>
  state.items.map((item) => item.attributes['aria-keyshortcuts'] ?? null)
/** Runs `check` with `navigator.platform` set to `platform`. */
function onPlatform(platform: string, check: () => void): void {
  Object.defineProperty(navigator, 'platform', { value: platform, configurable: true })
  try {
    check()
  } finally {
    delete (navigator as { platform?: string }).platform
  }
}

describe('M6-T13-1: opening the menu', () => {
  it('M6-T13-1: open(index) enters block mode on that block, opens the menu and pushes its state', () => {
    const { editor, said, pushed, actions } = editorWith()
    select(editor, 'Alpha', 1)
    expect(actions.open(2)).toBe(true)
    expect(marked(editor)).toEqual([2])
    expect(said).toEqual([defaultStrings.blockSelected(3, 4)])
    const state = actions.state()
    expect(state).toMatchObject({ open: true, index: 2, count: 4, active: 0 })
    expect(pushed.at(-1)).toEqual(state)
    expect(editor.view.state.selection.head).toBe(2) // the caret is left where it was
  })

  it('M6-T13-1: open() uses the block of the caret, or the block of block mode', () => {
    const { editor, actions } = editorWith()
    select(editor, 'Bravo', 2)
    expect(actions.open()).toBe(true)
    expect(actions.state().index).toBe(1)
    expect(marked(editor)).toEqual([1])
    actions.close()
    expect(editor.run('selectBlock', 3)).toBe('done')
    expect(actions.open()).toBe(true)
    expect(actions.state().index).toBe(3)
  })

  it('M6-T13-1: the menu does not open in read-only, or on an invalid index', () => {
    const { editor, actions, pushed } = editorWith({}, { editable: false })
    expect(actions.open()).toBe(false)
    expect(actions.open(1)).toBe(false)
    expect(actions.state().open).toBe(false)
    editor.setEditable(true)
    expect(actions.open(9)).toBe(false)
    expect(pushed.every((state) => !state.open)).toBe(true)
  })

  it('M6-T13-1: the menu does not open during a composition', () => {
    const { editor, actions, said } = editorWith()
    select(editor, 'Bravo', 2)
    editor.view.dom.dispatchEvent(
      new testWindow.CompositionEvent('compositionstart', { bubbles: true }) as unknown as Event,
    )
    expect(editor.view.composing).toBe(true)
    expect(actions.open(1)).toBe(false)
    expect(actions.state().open).toBe(false)
    expect(marked(editor)).toEqual([])
    expect(said).toEqual([])
  })

  it('M6-T13-1: Shift-F10 and ContextMenu open the menu and prevent the browser menu', () => {
    const { editor, actions } = editorWith()
    select(editor, 'Charlie', 1)
    expect(press(editor, { key: 'F10', shift: true })).toBe(true)
    expect(actions.state()).toMatchObject({ open: true, index: 2 })
    actions.close()
    expect(press(editor, { key: 'ContextMenu' })).toBe(true)
    expect(actions.state().open).toBe(true)
    const menu = new testWindow.MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    editor.view.dom.dispatchEvent(menu as unknown as Event)
    expect(menu.defaultPrevented).toBe(true)
  })

  it('M6-T13-1: with keys: false, neither key is bound', () => {
    const { editor, actions } = editorWith({ keys: false })
    expect(press(editor, { key: 'F10', shift: true })).toBe(false)
    expect(press(editor, { key: 'ContextMenu' })).toBe(false)
    expect(actions.state().open).toBe(false)
  })
})

describe('M6-T13-2: the state and its attributes', () => {
  it('M6-T13-2: a menu of menuitems, only the active one in the tab order', () => {
    const { actions } = editorWith()
    actions.open(1)
    const state = actions.state()
    expect(state.attributes).toEqual({
      role: 'menu',
      id: 'article-block-menu',
      'aria-label': defaultStrings.blockActionsLabel(2, 4),
    })
    expect(state.items.map((item) => item.id)).toEqual(IDS)
    expect(state.items.map((item) => item.label)).toEqual([
      'Move up',
      'Move down',
      'Duplicate',
      'Delete',
      'Select block',
    ])
    expect(state.items.map((item) => item.attributes.role)).toEqual(IDS.map(() => 'menuitem'))
    expect(state.items.map((item) => item.attributes.id)).toEqual(
      IDS.map((id) => `article-block-menu-${id}`),
    )
    expect(state.items.map((item) => item.attributes.tabindex)).toEqual([
      '0',
      '-1',
      '-1',
      '-1',
      '-1',
    ])
    actions.move('next')
    expect(actions.state().items.map((item) => item.attributes.tabindex)).toEqual([
      '-1',
      '0',
      '-1',
      '-1',
      '-1',
    ])
  })

  it('M6-T13-2: aria-labelledby names the menu by the handle when the host renders one, aria-label as a fallback', () => {
    const onHandle = () => undefined
    const options = { onHandle, onMenu: () => undefined }
    const { actions } = editorWith(options)
    actions.open(0)
    expect(actions.state().attributes).toEqual({
      role: 'menu',
      id: 'article-block-menu',
      'aria-labelledby': 'article-block-handle',
      'aria-label': defaultStrings.blockActionsLabel(1, 4),
    })
  })

  it('M6-T13-2: aria-disabled follows editor.can, and disabled items stay focusable', () => {
    const { editor, actions } = editorWith()
    actions.open(0)
    const items = actions.state().items
    expect(items.map((item) => item.disabled)).toEqual([true, false, false, false, false])
    expect(items.map((item) => item.attributes['aria-disabled'] ?? null)).toEqual([
      'true',
      null,
      null,
      null,
      null,
    ])
    expect(editor.can('moveBlockUp')).toBe(false)
    expect(items[0]?.attributes.tabindex).toBe('0')
  })

  it('M6-T13-2: aria-keyshortcuts are resolved for the platform, never Mod', () => {
    const { actions } = editorWith()
    onPlatform('Linux x86_64', () => {
      actions.open(1)
      expect(shortcuts(actions.state())).toEqual([
        'Control+Shift+ArrowUp',
        'Control+Shift+ArrowDown',
        'Control+Shift+D',
        'Delete',
        'Escape',
      ])
      expect(actions.state().items.map((item) => item.shortcut)).toEqual(shortcuts(actions.state()))
    })
    onPlatform('MacIntel', () => {
      expect(shortcuts(actions.state())).toEqual([
        'Meta+Shift+ArrowUp',
        'Meta+Shift+ArrowDown',
        'Meta+Shift+D',
        'Delete',
        'Escape',
      ])
    })
  })

  it('M6-T13-2: a default key the host frees or rebinds is not advertised', () => {
    const keymap = {
      'Mod-Shift-d': false,
      'Shift-Mod-ArrowUp': 'setParagraph',
      Delete: 'stamp',
    } as const
    const { actions } = editorWith({}, { keymap })
    onPlatform('Linux x86_64', () => {
      actions.open(1)
      expect(shortcuts(actions.state())).toEqual([
        null,
        'Control+Shift+ArrowDown',
        null,
        null,
        'Escape',
      ])
      expect(actions.state().items.map((item) => item.shortcut)).toEqual(shortcuts(actions.state()))
    })
  })

  it('M6-T13-2: without the default keys, items have no shortcut', () => {
    const { actions } = editorWith({ keys: false })
    actions.open(1)
    expect(shortcuts(actions.state())).toEqual([null, null, null, null, null])
  })

  it("M6-T13-2: labels come from the host's strings", () => {
    const strings = {
      blockActionsLabel: (position: number, count: number) =>
        `Actions du bloc ${position}/${count}`,
      blockMoveUp: 'Monter',
    }
    const { actions } = editorWith({}, { strings })
    actions.open(2)
    expect(actions.state().attributes['aria-label']).toBe('Actions du bloc 3/4')
    expect(actions.state().items[0]?.label).toBe('Monter')
  })
})

describe('M6-T13-3: keys in the menu', () => {
  it('M6-T13-3: ArrowDown, ArrowUp, Home and End move the active item, wrapping', () => {
    const { actions } = editorWith()
    actions.open(1)
    const active = () => actions.state().active
    expect(actions.keydown(key('ArrowUp'))).toBe(true)
    expect(active()).toBe(4)
    expect(actions.keydown(key('ArrowDown'))).toBe(true)
    expect(active()).toBe(0)
    expect(actions.keydown(key('End'))).toBe(true)
    expect(active()).toBe(4)
    expect(actions.keydown(key('Home'))).toBe(true)
    expect(active()).toBe(0)
    expect(actions.keydown(key('ArrowDown'))).toBe(true)
    expect(active()).toBe(1)
    actions.move('last')
    actions.move('next')
    expect(active()).toBe(0)
    actions.move('prev')
    expect(active()).toBe(4)
    actions.move('first')
    expect(active()).toBe(0)
  })

  it('M6-T13-3: Enter and Space select the active item', () => {
    const { editor, actions } = editorWith()
    actions.open(1)
    actions.move('next')
    expect(actions.keydown(key('Enter'))).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(actions.state().open).toBe(false)
    actions.open()
    expect(actions.keydown(key(' '))).toBe(true) // Move up
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T13-3: Escape, Tab and Shift-Tab close the menu', () => {
    const { actions } = editorWith()
    for (const [name, init] of [
      ['Escape', {}],
      ['Tab', {}],
      ['Tab', { shiftKey: true }],
    ] as const) {
      actions.open(1)
      expect(actions.keydown(key(name, init))).toBe(true)
      expect(actions.state().open).toBe(false)
    }
  })

  it('M6-T13-3: other keys, modified keys and keys while closed are not handled', () => {
    const { editor, actions } = editorWith()
    expect(actions.keydown(key('ArrowDown'))).toBe(false)
    actions.open(1)
    for (const event of [
      key('a'),
      key('ArrowLeft'),
      key('ArrowDown', { ctrlKey: true }),
      key('Enter', { altKey: true }),
      key('End', { metaKey: true }),
    ]) {
      expect(actions.keydown(event)).toBe(false)
    }
    expect(actions.state()).toMatchObject({ open: true, active: 0 })
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T13-3: Enter on a disabled item does nothing and keeps the menu open', () => {
    const { editor, actions, said } = editorWith()
    actions.open(0)
    said.length = 0
    expect(actions.keydown(key('Enter'))).toBe(true)
    expect(actions.select('moveUp')).toBe(false)
    expect(actions.state().open).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })
})

describe('M6-T13-4: focus returns to the editor, block mode kept', () => {
  it('M6-T13-4: block mode survives the focus moving into the menu', () => {
    const { editor, actions, said } = editorWith()
    actions.open(1)
    said.length = 0
    focusMenu(editor)
    expect(marked(editor)).toEqual([1])
    expect(said).toEqual([])
  })

  it('M6-T13-4: selecting an item returns focus to the editor, block mode following the block, and announces', () => {
    const { editor, actions, said } = editorWith()
    select(editor, 'Bravo', 2)
    actions.open()
    focusMenu(editor)
    said.length = 0
    expect(actions.select('moveDown')).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(document.activeElement).toBe(editor.view.dom)
    expect(marked(editor)).toEqual([2])
    expect(said).toEqual([defaultStrings.blockMoved(3, 4)])
    expect(actions.state().open).toBe(false)
  })

  it('M6-T13-4: Escape, Tab and close() return focus with block mode kept', () => {
    const { editor, actions, said } = editorWith()
    const closers = [
      () => actions.keydown(key('Escape')),
      () => actions.keydown(key('Tab')),
      () => actions.close(),
    ]
    for (const closeMenu of closers) {
      actions.open(2)
      focusMenu(editor)
      said.length = 0
      closeMenu()
      expect(document.activeElement).toBe(editor.view.dom)
      expect(marked(editor)).toEqual([2])
      expect(said).toEqual([])
      expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    }
  })

  it('M6-T13-4: a blur with the menu closed still ends block mode', () => {
    const { editor, actions, said } = editorWith()
    actions.open(2)
    actions.close()
    said.length = 0
    focusMenu(editor)
    expect(marked(editor)).toEqual([])
    expect(said).toEqual([defaultStrings.blockReleased()])
  })

  it('M6-T13-4: Delete removes the block, announces, and the caret is back in the text', () => {
    const { editor, actions, said } = editorWith()
    actions.open(1)
    focusMenu(editor)
    said.length = 0
    expect(actions.select('delete')).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Delta'])
    expect(document.activeElement).toBe(editor.view.dom)
    expect(said).toEqual([defaultStrings.blockDeleted(3)])
  })
})

describe('M6-T13-5: host items', () => {
  it('M6-T13-5: a host item runs its command by name with its arguments', () => {
    const items = [
      { id: 'stamp', label: 'Stamp', command: 'stamp', args: ['X'] },
      { id: 'broken', label: 'Broken', command: 'stamp' },
    ]
    const { editor, actions } = editorWith({ items })
    actions.open(1)
    const state = actions.state()
    expect(state.items.map((item) => item.id)).toEqual([...IDS, 'stamp', 'broken'])
    expect(state.items.slice(5).map((item) => [item.label, item.disabled, item.shortcut])).toEqual([
      ['Stamp', false, null],
      ['Broken', true, null],
    ])
    expect(state.items[5]?.attributes.id).toBe('article-block-menu-stamp')
    actions.move('last')
    actions.move('prev')
    expect(actions.select()).toBe(true)
    expect(STAMPED.getState(editor.view.state)).toBe('X')
    expect(document.activeElement).toBe(editor.view.dom)
  })

  it('M6-T13-5: an item id given twice is a configuration error', () => {
    const items = [{ id: 'delete', label: 'Remove', command: 'deleteBlock' }]
    expect(() => blockActionsFeature({ items })).toThrow(ConfigurationError)
  })
})

describe('M6 lot 2 judge: the menu follows block mode', () => {
  it('M6-T13-4: the menu closes when block mode ends, focus back in the editor, and acts on no other block', () => {
    const { editor, actions, said, pushed } = editorWith()
    actions.open(2)
    focusMenu(editor)
    said.length = 0
    select(editor, 'Alpha', 1) // the host moves the selection: block mode ends
    expect(marked(editor)).toEqual([])
    expect(actions.state().open).toBe(false)
    expect(pushed.at(-1)?.open).toBe(false)
    expect(document.activeElement).toBe(editor.view.dom)
    expect(said).toEqual([defaultStrings.blockReleased()])
    expect(actions.select('delete')).toBe(false)
    expect(actions.keydown(key('Enter'))).toBe(false)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })
})

describe('M6 lot 2 judge: read-only ends block mode', () => {
  it('M6-T12-2: setEditable(false) ends block mode, announced, and closes the menu', () => {
    const { editor, actions, said } = editorWith()
    actions.open(2)
    said.length = 0
    expect(editor.setEditable(false)).toBe('done')
    expect(marked(editor)).toEqual([])
    expect(actions.state().open).toBe(false)
    expect(said).toEqual([defaultStrings.blockReleased()])
    editor.setEditable(true)
    expect(marked(editor)).toEqual([])
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T13-1: setEditable(false) with the menu open pushes the closed state once', () => {
    const { editor, actions, pushed } = editorWith()
    actions.open(2)
    editor.setEditable(false)
    expect(pushed.map(({ open }) => open)).toEqual([true, false])
  })
})

describe('M6 lot 2 judge: the browser context menu', () => {
  const contextMenu = (target: EventTarget) => {
    const event = new testWindow.MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    target.dispatchEvent(event as unknown as Event)
    return event.defaultPrevented
  }

  it('M6-T13-1: while the menu is open, the browser menu is prevented on the whole document, only then', () => {
    const { editor, actions } = editorWith()
    const item = focusMenu(editor)
    expect(contextMenu(item)).toBe(false)
    actions.open(1)
    expect(contextMenu(item)).toBe(true)
    expect(contextMenu(editor.view.dom)).toBe(true)
    actions.close()
    expect(contextMenu(item)).toBe(false)
    expect(contextMenu(editor.view.dom)).toBe(false)
    actions.open(1)
    editor.destroy()
    expect(contextMenu(item)).toBe(false)
  })
})
