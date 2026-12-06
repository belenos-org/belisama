// SPDX-License-Identifier: CECILL-C
// The slash menu, documented by its tests (M3-T6: FR-VU6; ADR 0008, section 11). Each `describe`
// opens with the code a developer writes; each test states one rule, with its criterion at the end
// of its name. Any Vue warning or error fails the test.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor, MenuItem } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, isProxy, mergeProps, reactive, ref, Teleport, type VNode } from 'vue'
import {
  BelisamaEditor,
  BelisamaSlashMenu,
  type SlashMenuHandle,
  toolbarState,
  useEditorState,
  useSlashMenu,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { compose, emptyDocument, press, track, typeText, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

type Slots = {
  option?: (props: { item: MenuItem }) => Array<VNode | string>
  empty?: () => VNode[]
}

/**
 * A page with an editor and the default menu, as a host writes it:
 *
 *   const menu = useSlashMenu()
 *   h(BelisamaEditor, { ...menu.bind, modelValue: doc })
 *   h(BelisamaSlashMenu, { menu })
 */
function useMenuPage(options: { teleport?: boolean; slots?: Slots } = {}) {
  let handle: SlashMenuHandle | undefined
  const Page = defineComponent({
    setup() {
      const menu = useSlashMenu()
      handle = menu
      return () => {
        const list = h(BelisamaSlashMenu, { menu }, options.slots ?? {})
        return [
          h(BelisamaEditor, { ...menu.bind, modelValue: emptyDocument }),
          options.teleport
            ? h(Teleport, { to: 'body' }, [list])
            : h('div', { class: 'host-layer' }, [list]),
        ]
      }
    },
  })
  const mounted = track(mount(Page))
  if (!handle) throw new Error('setup did not run')
  const menu = handle
  return {
    mounted,
    menu,
    get editor(): Editor {
      const editor = menu.editor.value
      if (!editor) throw new Error('ready was not emitted')
      return editor
    },
    listbox: () => document.querySelector<HTMLElement>('[role="listbox"]'),
    options: () => [...document.querySelectorAll<HTMLElement>('[role="option"]')],
  }
}

/** The attributes of `element` as a plain record. */
const attributesOf = (element: Element): Record<string, string> =>
  Object.fromEntries([...element.attributes].map((attribute) => [attribute.name, attribute.value]))

/** Dispatches a cancelable mouse event of `type` on `element`; returns whether it was prevented. */
function pointer(element: Element, type: 'mousedown' | 'click'): boolean {
  const event = new testWindow.MouseEvent(type, { bubbles: true, cancelable: true })
  element.dispatchEvent(event as unknown as Event)
  return event.defaultPrevented
}

describe('Showing the slash menu', () => {
  // const menu = useSlashMenu()
  // <BelisamaEditor v-bind="menu.bind" v-model="doc" />
  // <BelisamaSlashMenu :menu="menu" />

  it('renders nothing while the menu is closed (FR-VU6)', () => {
    const page = useMenuPage()

    expect(page.menu.state.value?.open).toBe(false)
    expect(page.listbox()).toBeNull()
  })

  it("renders core's listbox and options with their attributes unchanged (FR-VU6)", async () => {
    const page = useMenuPage()

    typeText(page.editor, '/')
    await nextTick()

    const state = page.editor.menu.state()
    const listbox = page.listbox()
    expect(listbox && attributesOf(listbox)).toEqual(state.attributes)
    expect(page.options().map(attributesOf)).toEqual(state.items.map((item) => item.attributes))
    expect(page.options().map((option) => option.textContent)).toEqual(
      state.items.map((item) => item.label),
    )
  })

  it("is what the editable area's aria-controls and aria-activedescendant name (FR-VU6)", async () => {
    const page = useMenuPage()

    typeText(page.editor, '/')
    await nextTick()

    const area = page.editor.view.dom
    expect(document.getElementById(area.getAttribute('aria-controls') ?? '')).toBe(page.listbox())
    expect(document.getElementById(area.getAttribute('aria-activedescendant') ?? '')).toBe(
      page.options()[0],
    )
  })

  it('keeps that mapping when the host teleports it elsewhere in the page (FR-VU6)', async () => {
    const page = useMenuPage({ teleport: true })

    typeText(page.editor, '/')
    await nextTick()

    const listbox = page.listbox()
    expect(listbox?.parentElement).toBe(document.body)
    expect(document.getElementById(page.editor.view.dom.getAttribute('aria-controls') ?? '')).toBe(
      listbox,
    )
  })

  it("adds no class and no style of its own: the look is the host's (FR-VU6)", async () => {
    const page = useMenuPage()

    typeText(page.editor, '/')
    await nextTick()

    const layer = page.mounted.element.querySelector('.host-layer')
    const rendered = [...(layer?.querySelectorAll('*') ?? [])]
    expect(rendered.length).toBeGreaterThan(0)
    for (const element of rendered) {
      expect(element.getAttribute('style')).toBeNull()
      const own = element.getAttribute('class') ?? ''
      const given = page.editor.menu.state().attributes.class
      const item = page.editor.menu
        .state()
        .items.find((entry) => entry.attributes.id === element.id)
      expect(own).toBe(
        element.getAttribute('role') === 'listbox' ? given : (item?.attributes.class ?? ''),
      )
    }
  })

  it('keeps an empty listbox while open with no result, and shows the empty slot (FR-VU6)', async () => {
    const page = useMenuPage({ slots: { empty: () => [h('p', 'No result')] } })

    typeText(page.editor, '/zzz')
    await nextTick()

    expect(page.menu.state.value?.items).toEqual([])
    expect(page.listbox()).not.toBeNull()
    expect(page.options()).toEqual([])
    expect(page.listbox()?.nextElementSibling?.textContent).toBe('No result')
  })

  it('shows the empty slot only when nothing matches, in the same listbox (FR-VU6)', async () => {
    const page = useMenuPage({ slots: { empty: () => [h('p', 'No result')] } })
    typeText(page.editor, '/')
    await nextTick()
    const listbox = page.listbox()
    expect(listbox?.nextElementSibling).toBeNull()

    typeText(page.editor, 'zzz')
    await nextTick()
    expect(page.listbox()).toBe(listbox)

    page.editor.view.dispatch(page.editor.view.state.tr.delete(2, 5)) // back to "/": all listed
    await nextTick()
    expect(page.options().length).toBeGreaterThan(0)
    expect(page.listbox()).toBe(listbox)
    expect(listbox?.nextElementSibling).toBeNull()
  })

  it("closes with core's menu: Escape removes the listbox (FR-VU6)", async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()

    press(page.editor, 'Escape')
    await nextTick()

    expect(page.listbox()).toBeNull()
  })
})

describe('Following the keys', () => {
  it('moves the selected option with the arrow keys (FR-VU6)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()

    press(page.editor, 'ArrowDown')
    await nextTick()

    const selected = page.options().map((option) => option.getAttribute('aria-selected'))
    expect(selected.slice(0, 2)).toEqual(['false', 'true'])
    expect(page.editor.view.dom.getAttribute('aria-activedescendant')).toBe(page.options()[1]?.id)
  })

  it('keeps the same elements while open, so a screen reader hears one option, not a new list (FR-VU6)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()
    const listbox = page.listbox()
    const heading = document.getElementById(`${page.editor.idPrefix}-option-heading-1`)

    press(page.editor, 'ArrowDown')
    typeText(page.editor, 'head')
    await nextTick()

    expect(page.listbox()).toBe(listbox)
    expect(page.options()[0]).toBe(heading)
  })

  it('brings the selected option into view when the menu opens (FR-VU6)', async () => {
    const page = useMenuPage()
    const scrolled: string[] = []
    const prototype = testWindow.HTMLElement.prototype as unknown as {
      scrollIntoView: (this: HTMLElement, options?: unknown) => void
    }
    const original = prototype.scrollIntoView
    prototype.scrollIntoView = function () {
      scrolled.push(this.id)
    }
    try {
      typeText(page.editor, '/')
      await nextTick()
    } finally {
      prototype.scrollIntoView = original
    }

    expect(scrolled).toEqual([page.options()[0]?.id])
  })

  it('brings the selected option into view (FR-VU6)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()
    const scrolled: Array<{ id: string; options: unknown }> = []
    const prototype = testWindow.HTMLElement.prototype as unknown as {
      scrollIntoView: (this: HTMLElement, options?: unknown) => void
    }
    const original = prototype.scrollIntoView
    prototype.scrollIntoView = function (options) {
      scrolled.push({ id: this.id, options })
    }
    try {
      press(page.editor, 'ArrowDown')
      await nextTick()
    } finally {
      prototype.scrollIntoView = original
    }

    expect(scrolled).toEqual([{ id: page.options()[1]?.id, options: { block: 'nearest' } }])
  })
})

describe('Choosing an option', () => {
  it('runs the entry on a click or a tap, through editor.menu.select (FR-VU6)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()
    const option = document.getElementById(`${page.editor.idPrefix}-option-heading-1`)
    if (!option) throw new Error('no heading option')

    pointer(option, 'click')
    await nextTick()

    expect(page.editor.getJSON().content?.[0]).toEqual({ type: 'heading', attrs: { level: 1 } })
    expect(page.listbox()).toBeNull()
  })

  it('keeps the focus in the editable area: mousedown on an option is prevented (FR-VU6)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()

    expect(page.options().map((option) => pointer(option, 'mousedown'))).not.toContain(false)
  })

  it('answers queued during a composition, and runs the entry when it ends (FR-VU6, FR-VU5)', async () => {
    const page = useMenuPage()
    typeText(page.editor, '/')
    await nextTick()
    compose(page.editor, 'compositionstart')

    expect(page.menu.select('heading-1')).toBe('queued')

    compose(page.editor, 'compositionend')
    await Promise.resolve()
    expect(page.editor.getJSON().content?.[0]?.type).toBe('heading')
  })
})

describe('Placing the menu', () => {
  // <div v-if="menu.anchor.value" :style="{ left: `${menu.anchor.value.left}px`, top: … }">

  it('gives the coordinates of the slash while open, and null when closed (FR-VU6)', async () => {
    const page = useMenuPage()
    // A test DOM lays nothing out: each position gets coordinates of its own here.
    const at = (pos: number) => ({
      left: 10 * pos,
      right: 10 * pos + 8,
      top: pos,
      bottom: pos + 20,
    })
    page.editor.view.coordsAtPos = (pos: number) => at(pos)
    expect(page.menu.anchor.value).toBeNull()

    typeText(page.editor, '/')
    await nextTick()
    expect(page.menu.state.value?.from).toBe(1)
    expect(page.menu.anchor.value).toEqual(at(1))

    press(page.editor, 'Escape')
    await nextTick()
    expect(page.menu.anchor.value).toBeNull()

    typeText(page.editor, ' /') // a new menu, two characters further
    await nextTick()
    expect(page.menu.anchor.value).toEqual(at(3))
  })

  it('follows the slash when text is added before it while the menu stays open (FR-VU6)', async () => {
    const page = useMenuPage()
    page.editor.view.coordsAtPos = (pos: number) => ({
      left: 10 * pos,
      right: 10 * pos,
      top: 0,
      bottom: 20,
    })
    typeText(page.editor, '/')
    await nextTick()
    expect(page.menu.anchor.value?.left).toBe(10)

    // Another source of changes (a collaborator, the host) adds text before the slash.
    const { view } = page.editor
    view.dispatch(view.state.tr.insertText('ab', 1))
    await nextTick()

    expect(page.menu.state.value).toMatchObject({ open: true, from: 3 })
    expect(page.menu.anchor.value?.left).toBe(30)
  })
})

describe("Using the menu's logic with markup of your own", () => {
  // <ul v-if="menu.state.value?.open" v-bind="menu.listProps()">
  //   <li v-for="item in menu.state.value.items" :key="item.id" v-bind="menu.optionProps(item)">

  it('keeps the ARIA mapping and the choosing with listProps and optionProps (FR-VU6)', async () => {
    let handle: SlashMenuHandle | undefined
    const Page = defineComponent({
      setup() {
        const menu = useSlashMenu()
        handle = menu
        return () => [
          h(BelisamaEditor, { ...menu.bind, modelValue: emptyDocument }),
          menu.state.value?.open
            ? h(
                'div',
                menu.listProps(),
                menu.state.value.items.map((item) =>
                  h('div', { key: item.id, ...menu.optionProps(item) }, [h('b', item.label)]),
                ),
              )
            : null,
        ]
      },
    })
    track(mount(Page))
    const editor = handle?.editor.value
    if (!editor) throw new Error('ready was not emitted')
    typeText(editor, '/')
    await nextTick()

    const listbox = document.getElementById(editor.view.dom.getAttribute('aria-controls') ?? '')
    expect(listbox && attributesOf(listbox)).toEqual(editor.menu.state().attributes)
    const option = document.getElementById(`${editor.idPrefix}-option-bullet-list`)
    if (!option) throw new Error('no list option')
    expect(pointer(option, 'mousedown')).toBe(true)
    pointer(option, 'click')
    expect(editor.getJSON().content?.[0]?.type).toBe('bullet_list')
  })

  it('replaces only the content of an option with the option slot (FR-VU6)', async () => {
    const page = useMenuPage({
      slots: { option: ({ item }) => [h('span', { 'data-icon': item.icon ?? '' }), item.label] },
    })

    typeText(page.editor, '/')
    await nextTick()

    const [first] = page.options()
    const item = page.editor.menu.state().items[0]
    expect(first && attributesOf(first)).toEqual(item?.attributes)
    expect(first?.querySelector('span')?.getAttribute('data-icon')).toBe(item?.icon ?? '')
    expect(first?.textContent).toBe(item?.label)
  })

  it('answers refused before the editor is ready (FR-VU6)', () => {
    let outcome: string | undefined
    const Page = defineComponent({
      setup() {
        const menu = useSlashMenu()
        outcome = menu.select('paragraph')
        return () => h(BelisamaEditor, menu.bind)
      },
    })
    track(mount(Page))

    expect(outcome).toBe('refused')
  })
})

describe('With a toolbar beside it', () => {
  // h(BelisamaEditor, mergeProps(toolbar.bind, menu.bind, { modelValue: doc }))
  // or, in a template: <BelisamaEditor v-bind="toolbar.bind" v-bind="menu.bind" … /> is not
  // allowed twice; write v-bind="mergeProps(toolbar.bind, menu.bind)".

  it('follows the editor together with a toolbar when the bindings are merged (FR-VU6, FR-VU4)', async () => {
    let menu: SlashMenuHandle | undefined
    let toolbar: ReturnType<typeof useEditorState<ReturnType<typeof toolbarState>>> | undefined
    const Page = defineComponent({
      setup() {
        const slash = useSlashMenu()
        const bar = useEditorState((editor) => toolbarState(editor, {}))
        menu = slash
        toolbar = bar
        return () =>
          h(BelisamaEditor, mergeProps(bar.bind, slash.bind, { modelValue: emptyDocument }))
      },
    })
    track(mount(Page))
    const editor = menu?.editor.value
    if (!editor) throw new Error('ready was not emitted')

    typeText(editor, '/')
    await nextTick()

    expect(toolbar?.editor.value).toBe(editor)
    expect(menu?.state.value?.open).toBe(true)
    expect(toolbar?.state.value?.menu.open).toBe(true)
  })
})

describe('The menu event', () => {
  // <BelisamaEditor :options="{ onMenu }" @menu="render" />

  it("is emitted after the host's own options.onMenu, at each change of the menu (FR-VU6)", async () => {
    const calls: string[] = []
    const Page = defineComponent({
      setup: () => () =>
        h(BelisamaEditor, {
          modelValue: emptyDocument,
          options: { onMenu: (state: { open: boolean }) => calls.push(`options ${state.open}`) },
          onMenu: (state: { open: boolean }) => calls.push(`event ${state.open}`),
          onReady: (editor: Editor) => {
            typeText(editor, '/')
            press(editor, 'Escape')
          },
        }),
    })
    track(mount(Page))
    await nextTick()

    expect(calls).toEqual(['options true', 'event true', 'options false', 'event false'])
  })
})

describe("The menu's editor", () => {
  it('stays out of Vue reactivity, even put in a reactive object (L1)', () => {
    const page = useMenuPage()

    const holder = reactive({ editor: page.menu.editor.value })

    expect(isProxy(holder.editor)).toBe(false)
  })
})

describe('When the editor goes away', () => {
  it('clears the state and renders nothing once the editor is unmounted (FR-VU6)', async () => {
    const editing = ref(true)
    let handle: SlashMenuHandle | undefined
    const Page = defineComponent({
      setup() {
        const menu = useSlashMenu()
        handle = menu
        return () => [
          editing.value ? h(BelisamaEditor, { ...menu.bind, modelValue: emptyDocument }) : null,
          h(BelisamaSlashMenu, { menu }),
        ]
      },
    })
    track(mount(Page))
    const editor = handle?.editor.value
    if (!editor) throw new Error('ready was not emitted')
    typeText(editor, '/')
    await nextTick()

    editing.value = false
    await nextTick()

    expect(handle?.state.value).toBeUndefined()
    expect(handle?.anchor.value).toBeNull()
    expect(document.querySelector('[role="listbox"]')).toBeNull()
  })
})
