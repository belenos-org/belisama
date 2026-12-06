// SPDX-License-Identifier: CECILL-C
// The block handle and the block actions menu, documented by their tests (M6-T18: FR-VB1 to
// FR-VB4; ADR 0008, section 14; ADR 0009, sections 4 and 5). core keeps the handle's and the
// menu's state, their ARIA attributes and the block commands; the adapter renders them, forwards
// the keys and moves the focus. Each test states one rule, with its criterion at the end of its
// name. Any Vue warning or error fails it.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import {
  BelisamaBlockHandle,
  BelisamaBlockMenu,
  type BlockActionsHandle,
  useBlockActions,
} from '../src/block-actions.ts'
import { BelisamaEditor } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { paragraphs, select, track, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

/**
 * A page with an editor, its block handle and its actions menu, as a host writes it:
 *
 *   const actions = useBlockActions()
 *   h(BelisamaEditor, { ...actions.bind, options: { features: [actions.feature] } })
 *   h(BelisamaBlockHandle, { actions })   // placed by the host from actions.handle.value.rect
 *   h(BelisamaBlockMenu, { actions })
 *
 * The handle state is reported at once here (`schedule`), not at the next frame.
 */
function useActionsPage(options: { editable?: boolean } = {}) {
  let actions: BlockActionsHandle | undefined
  let editor: Editor | undefined
  const showEditor = ref(true)
  const Page = defineComponent({
    setup() {
      const held = useBlockActions({ schedule: (run) => run() })
      actions = held
      return () => [
        showEditor.value
          ? h(BelisamaEditor, {
              onReady: (ready: Editor) => {
                editor = ready
                held.bind.onReady(ready)
              },
              onDestroy: held.bind.onDestroy,
              modelValue: paragraphs('Alpha', 'Bravo', 'Charlie'),
              options: {
                idPrefix: 'page',
                features: [held.feature],
                editable: options.editable ?? true,
              },
            })
          : null,
        h(BelisamaBlockHandle, { actions: held }),
        h(BelisamaBlockMenu, { actions: held }),
      ]
    },
  })
  const mounted = track(mount(Page))
  if (!actions || !editor) throw new Error('setup did not run')
  const held = actions
  const ready = editor
  const handle = () => mounted.element.querySelector<HTMLElement>('[id="page-block-handle"]')
  const menu = () => mounted.element.querySelector<HTMLElement>('[role="menu"]')
  return { mounted, actions: held, editor: ready, showEditor, handle, menu }
}

/** The texts of the document's blocks, in order. */
const blocks = (editor: Editor) => {
  const texts: string[] = []
  editor.view.state.doc.forEach((node) => {
    texts.push(node.textContent)
  })
  return texts
}
/** Places the caret at the start of the block whose text is `text`. */
function caretIn(editor: Editor, text: string): void {
  let at = 0
  editor.view.state.doc.forEach((node, offset) => {
    if (node.textContent === text) at = offset + 1
  })
  select(editor, { type: 'text', anchor: at, head: at })
}
/** Dispatches a keydown of `key` on `target`; returns whether it was prevented. */
function keydown(target: Element, key: string, init: Record<string, boolean> = {}): boolean {
  const event = new testWindow.KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event as unknown as Event)
  return event.defaultPrevented
}
/** Dispatches an event of `type`, with `props` set on it. */
function fire(target: EventTarget, type: string, props: Record<string, unknown> = {}): Event {
  const event = new testWindow.Event(type, { bubbles: true, cancelable: true }) as unknown as Event
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(event, key, { value, configurable: true })
  }
  target.dispatchEvent(event)
  return event
}
/** A DataTransfer that records what is written to it, with the drop effect the browser reports. */
const transfer = (dropEffect = 'none') => ({
  data: {} as Record<string, string>,
  dropEffect,
  effectAllowed: 'uninitialized',
  setData(type: string, value: string) {
    this.data[type] = value
  },
  clearData() {},
  setDragImage() {},
})
const focused = () => document.activeElement
const itemLabels = (menu: HTMLElement | null) =>
  [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) => item.textContent)

describe('Following the block actions of an editor', () => {
  // const actions = useBlockActions()
  // <BelisamaEditor v-bind="actions.bind" :options="{ features: [actions.feature] }" />

  it("follows the handle of the caret's block, with core's state unchanged (FR-VB1)", async () => {
    const { actions, editor } = useActionsPage()
    caretIn(editor, 'Bravo')
    expect(actions.handle.value).toMatchObject({
      index: 1,
      count: 3,
      canMoveUp: true,
      canMoveDown: true,
      attributes: { id: 'page-block-handle', 'aria-label': 'Block 2 of 3: actions' },
    })
  })

  it('reads the closed menu once the editor is ready, then each state of the open menu (FR-VB1)', () => {
    const { actions, editor } = useActionsPage()
    expect(actions.menu.value?.open).toBe(false)
    caretIn(editor, 'Charlie')
    actions.actions.value?.open()
    expect(actions.menu.value).toMatchObject({ open: true, index: 2, count: 3, active: 0 })
    actions.actions.value?.move('next')
    expect(actions.menu.value?.active).toBe(1)
  })

  it('forgets the editor, its handle and its menu when the editor is destroyed (FR-VB1)', async () => {
    const { actions, editor, showEditor, handle } = useActionsPage()
    caretIn(editor, 'Alpha')
    showEditor.value = false
    await nextTick()
    expect(actions.editor.value).toBeUndefined()
    expect(actions.actions.value).toBeUndefined()
    expect(actions.handle.value).toBeNull()
    expect(actions.menu.value).toBeUndefined()
    expect(handle()).toBeNull()
  })

  it('has no handle in a read-only editor (FR-VB1)', () => {
    const { actions, editor, handle } = useActionsPage({ editable: false })
    caretIn(editor, 'Alpha')
    expect(actions.handle.value).toBeNull()
    expect(handle()).toBeNull()
  })

  it('says how to fix an editor created without its feature (FR-VB1)', () => {
    const actions = useBlockActions()
    const Page = defineComponent({
      setup: () => () => h(BelisamaEditor, { ...actions.bind, modelValue: paragraphs('Alpha') }),
    })
    track(mount(Page)) // ready is emitted while the page mounts: Vue reports the error
    expect(vueErrors.splice(0)).toEqual([
      expect.objectContaining({
        name: 'ConfigurationError',
        message: expect.stringMatching(/features: \[actions\.feature\]/),
      }),
    ])
    expect(actions.actions.value).toBeUndefined()
  })
})

describe('The block handle', () => {
  // <BelisamaBlockHandle :actions="actions"><GripIcon /></BelisamaBlockHandle>

  it("is a focusable button with core's name, popup and drag attributes, shown only with a handle state (FR-VB2)", async () => {
    const { editor, handle } = useActionsPage()
    caretIn(editor, 'Charlie')
    await nextTick()
    const element = handle()
    expect(element?.getAttribute('role')).toBe('button')
    expect(element?.getAttribute('tabindex')).toBe('0')
    expect(element?.getAttribute('aria-label')).toBe('Block 3 of 3: actions')
    expect(element?.getAttribute('aria-haspopup')).toBe('menu')
    expect(element?.getAttribute('aria-expanded')).toBe('false')
    expect(element?.getAttribute('aria-controls')).toBe('page-block-menu')
    expect(element?.getAttribute('draggable')).toBe('true')
  })

  it('opens the menu on its block at a click or a tap, and closes it at the next one (FR-VB2)', async () => {
    const { actions, editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    handle()?.click()
    expect(actions.menu.value).toMatchObject({ open: true, index: 1 })
    await nextTick()
    expect(handle()?.getAttribute('aria-expanded')).toBe('true')
    handle()?.click()
    expect(actions.menu.value?.open).toBe(false)
  })

  it('opens the menu on the block it stands for, which the pointer chooses over the caret (FR-VB2)', async () => {
    const { actions, editor, handle } = useActionsPage()
    caretIn(editor, 'Alpha')
    // In the test DOM every box is empty: a point at the editor's corner is in its last block.
    fire(document, 'pointermove', { clientX: 0, clientY: 0 })
    expect(actions.handle.value?.index).toBe(2)
    await nextTick()
    handle()?.click()
    expect(actions.menu.value).toMatchObject({ open: true, index: 2 })
  })

  it('opens the menu on its first item with Enter, Space or ArrowDown, on its last with ArrowUp (FR-VB2)', async () => {
    const { actions, editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    for (const key of ['Enter', ' ', 'ArrowDown']) {
      expect(keydown(handle() as HTMLElement, key)).toBe(true)
      expect(actions.menu.value).toMatchObject({ open: true, active: 0 })
      actions.actions.value?.close()
      await nextTick()
    }
    expect(keydown(handle() as HTMLElement, 'ArrowUp')).toBe(true)
    expect(actions.menu.value).toMatchObject({ open: true, active: 4 })
  })

  it('leaves other keys and modified keys to the page (FR-VB2)', async () => {
    const { actions, editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    expect(keydown(handle() as HTMLElement, 'Tab')).toBe(false)
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      expect(keydown(handle() as HTMLElement, 'Enter', { [modifier]: true })).toBe(false)
    }
    expect(actions.menu.value?.open).toBe(false)
  })

  it('drags its block, and gives the focus back to the editor after a drop (FR-VB2)', async () => {
    const { editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    const dataTransfer = transfer()
    fire(handle() as HTMLElement, 'dragstart', { dataTransfer })
    expect(editor.view.dragging?.slice.content.firstChild?.textContent).toBe('Bravo')
    expect(dataTransfer.data['text/plain']).toBe('Bravo')
    ;(handle() as HTMLElement).focus()
    fire(handle() as HTMLElement, 'dragend', { dataTransfer: transfer('move') })
    expect(focused()).toBe(editor.view.dom)
  })

  it('keeps the focus where it is when the drag is cancelled (FR-VB2)', async () => {
    const { editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    fire(handle() as HTMLElement, 'dragstart', { dataTransfer: transfer() })
    ;(handle() as HTMLElement).focus()
    fire(handle() as HTMLElement, 'dragend', { dataTransfer: transfer('none') })
    expect(focused()).toBe(handle())
  })

  it('outlines its block while it is hovered or focused (FR-VB2)', async () => {
    const { editor, handle } = useActionsPage()
    caretIn(editor, 'Bravo')
    await nextTick()
    const outlined = () =>
      [...editor.view.dom.children].flatMap((child, index) =>
        child.classList.contains('belisama-block-targeted') ? [index] : [],
      )
    fire(handle() as HTMLElement, 'pointerenter')
    expect(outlined()).toEqual([1])
    fire(handle() as HTMLElement, 'pointerleave')
    expect(outlined()).toEqual([])
    ;(handle() as HTMLElement).focus()
    expect(outlined()).toEqual([1])
    ;(handle() as HTMLElement).blur()
    expect(outlined()).toEqual([])
  })

  it('shows its slot as its content (FR-VB2)', async () => {
    const actions = useBlockActions({ schedule: (run) => run() })
    let editor: Editor | undefined
    const Page = defineComponent({
      setup: () => () => [
        h(BelisamaEditor, {
          ...actions.bind,
          onReady: (ready: Editor) => {
            editor = ready
            actions.bind.onReady(ready)
          },
          modelValue: paragraphs('Alpha'),
          options: { features: [actions.feature] },
        }),
        h(BelisamaBlockHandle, { actions }, () => h('svg', { 'aria-hidden': 'true' })),
      ],
    })
    const mounted = track(mount(Page))
    if (editor) caretIn(editor, 'Alpha')
    await nextTick()
    expect(mounted.element.querySelector('[role="button"] > svg')).not.toBeNull()
  })
})

describe('The block actions menu', () => {
  // <BelisamaBlockMenu :actions="actions" />   (placed by the host beside the handle)

  it("renders core's menu and items with their attributes unchanged, and nothing while closed (FR-VB3)", async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Bravo')
    expect(menu()).toBeNull()
    actions.actions.value?.open()
    await nextTick()
    expect(menu()?.getAttribute('id')).toBe('page-block-menu')
    expect(menu()?.getAttribute('aria-labelledby')).toBe('page-block-handle')
    expect(itemLabels(menu())).toEqual([
      'Move up',
      'Move down',
      'Duplicate',
      'Delete',
      'Select block',
    ])
    const first = menu()?.querySelector('[role="menuitem"]')
    expect(first?.id).toBe('page-block-menu-moveUp')
    expect(first?.getAttribute('tabindex')).toBe('0')
  })

  it('moves the focus to the active item when it opens and as the arrows move it (FR-VB4)', async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Bravo')
    actions.actions.value?.open()
    await nextTick()
    expect(focused()?.id).toBe('page-block-menu-moveUp')
    const before = menu()?.querySelector('[role="menuitem"]:nth-child(2)')
    expect(keydown(focused() as Element, 'ArrowDown')).toBe(true)
    await nextTick()
    expect(focused()?.id).toBe('page-block-menu-moveDown')
    expect(menu()?.querySelector('[role="menuitem"]:nth-child(2)')).toBe(before) // the same element
  })

  it('runs the active item with Enter and gives the focus back to the editor (FR-VB3, FR-VB4)', async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Bravo')
    actions.actions.value?.open()
    await nextTick()
    keydown(focused() as Element, 'ArrowDown')
    await nextTick()
    keydown(focused() as Element, 'Enter')
    await nextTick()
    expect(blocks(editor)).toEqual(['Alpha', 'Charlie', 'Bravo'])
    expect(menu()).toBeNull()
    expect(focused()).toBe(editor.view.dom)
  })

  it('closes with Escape, giving the focus back to the editor, and leaves keys it does not use to the page (FR-VB3, FR-VB4)', async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Bravo')
    actions.actions.value?.open()
    await nextTick()
    expect(keydown(focused() as Element, 'x')).toBe(false)
    expect(keydown(focused() as Element, 'Escape')).toBe(true)
    await nextTick()
    expect(menu()).toBeNull()
    expect(focused()).toBe(editor.view.dom)
  })

  it('runs an item at a click, and does nothing at a click on an unavailable one (FR-VB3)', async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Alpha')
    actions.actions.value?.open()
    await nextTick()
    const moveUp = menu()?.querySelector<HTMLElement>('[id$="-moveUp"]')
    expect(moveUp?.getAttribute('aria-disabled')).toBe('true')
    moveUp?.click()
    expect(actions.menu.value?.open).toBe(true)
    menu()?.querySelector<HTMLElement>('[id$="-duplicate"]')?.click()
    expect(blocks(editor)).toEqual(['Alpha', 'Alpha', 'Bravo', 'Charlie'])
    expect(focused()).toBe(editor.view.dom)
  })

  it('closes at a press outside it and its handle, not at a press on either (FR-VB4)', async () => {
    const { actions, editor, menu, handle, mounted } = useActionsPage()
    caretIn(editor, 'Bravo')
    actions.actions.value?.open()
    await nextTick()
    fire(menu() as HTMLElement, 'pointerdown')
    fire(handle() as HTMLElement, 'pointerdown')
    expect(actions.menu.value?.open).toBe(true)
    fire(document.body, 'pointerdown')
    expect(actions.menu.value?.open).toBe(false)
    expect(focused()).toBe(editor.view.dom)
    mounted.unmount()
  })

  it('keeps the focus in it at a press on it that is not on an available item (FR-VB4)', async () => {
    const { actions, editor, menu } = useActionsPage()
    caretIn(editor, 'Alpha')
    actions.actions.value?.open()
    await nextTick()
    const press = (target: Element) => {
      const event = new testWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true })
      target.dispatchEvent(event as unknown as Event)
      return event.defaultPrevented
    }
    expect(press(menu() as HTMLElement)).toBe(true) // its padding, between its items
    expect(press(menu()?.querySelector('[id$="-moveUp"]') as HTMLElement)).toBe(true) // unavailable
    expect(press(menu()?.querySelector('[id$="-duplicate"]') as HTMLElement)).toBe(false)
  })

  /** A page whose menu the host shows or removes, with `v-if`. */
  function useShownMenuPage() {
    const actions = useBlockActions({ schedule: (run) => run() })
    const showMenu = ref(true)
    let editor: Editor | undefined
    const Page = defineComponent({
      setup: () => () => [
        h(BelisamaEditor, {
          ...actions.bind,
          onReady: (ready: Editor) => {
            editor = ready
            actions.bind.onReady(ready)
          },
          modelValue: paragraphs('Alpha', 'Bravo'),
          options: { features: [actions.feature] },
        }),
        showMenu.value ? h(BelisamaBlockMenu, { actions }) : null,
      ],
    })
    track(mount(Page))
    if (!editor) throw new Error('setup did not run')
    caretIn(editor, 'Alpha')
    return { actions, showMenu, editor }
  }

  it('closes the menu and gives the focus back to the editor when it is removed while open (FR-VB4)', async () => {
    const { actions, showMenu, editor } = useShownMenuPage()
    actions.actions.value?.open()
    await nextTick()
    showMenu.value = false
    await nextTick()
    expect(actions.menu.value?.open).toBe(false)
    expect(focused()).toBe(editor.view.dom)
  })

  it('focuses the active item and listens for presses when it is added to the page while open (FR-VB4)', async () => {
    const { actions, showMenu } = useShownMenuPage()
    showMenu.value = false
    await nextTick()
    actions.actions.value?.open()
    showMenu.value = true
    await nextTick()
    expect(focused()?.id).toMatch(/-block-menu-moveUp$/)
    fire(document.body, 'pointerdown')
    expect(actions.menu.value?.open).toBe(false)
  })

  it("shows an item's content from its slot (FR-VB3)", async () => {
    const actions = useBlockActions({ schedule: (run) => run() })
    let editor: Editor | undefined
    const Page = defineComponent({
      setup: () => () => [
        h(BelisamaEditor, {
          ...actions.bind,
          onReady: (ready: Editor) => {
            editor = ready
            actions.bind.onReady(ready)
          },
          modelValue: paragraphs('Alpha'),
          options: { features: [actions.feature] },
        }),
        h(
          BelisamaBlockMenu,
          { actions },
          {
            item: ({ item }: { item: { label: string; shortcut: string | null } }) => [
              h('span', item.label),
              item.shortcut ? h('kbd', { 'aria-hidden': 'true' }, item.shortcut) : null,
            ],
          },
        ),
      ],
    })
    const mounted = track(mount(Page))
    if (editor) caretIn(editor, 'Alpha')
    actions.actions.value?.open()
    await nextTick()
    const duplicate = mounted.element.querySelector('[id$="-duplicate"]')
    expect(duplicate?.querySelector('span')?.textContent).toBe('Duplicate')
    expect(duplicate?.querySelector('kbd')?.textContent).toMatch(/^(Control|Meta)\+Shift\+D$/)
  })
})
