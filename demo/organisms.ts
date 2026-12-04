// SPDX-License-Identifier: CECILL-C
// Organisms of the demo: the formatting toolbar (WAI-ARIA APG toolbar pattern: one tab stop,
// arrow keys between buttons), the link panel (a disclosure), the slash-menu renderer, and since
// M6-T16 the block handle with its actions menu (APG menu button) and the selection toolbar
// (ADR 0009, sections 4 to 6), and since M6-T28 the code block's language field (ADR 0010,
// section 3: the language is the host's UI). They drive the editor through its public API only.
import { type Editor, type MenuState, selectionInfo } from '@belisama/core'
import type {
  BlockActionsController,
  BlockMenuState,
  HandleState,
} from '@belisama/core/block-actions'

type EditorState = Editor['view']['state']

import { button, gripHandle, kbd, toggleButton } from './atoms.ts'
import {
  blockMenuItem,
  formField,
  menuOption,
  toolbarGroup,
  updateMenuOption,
} from './molecules.ts'

type Control = {
  readonly element: HTMLButtonElement
  /** Runs the control; returns whether the editor should take the focus back. */
  readonly run: () => boolean
  readonly pressed?: (state: EditorState) => boolean
  readonly enabled?: (state: EditorState) => boolean
}

function markActive(state: EditorState, name: string): boolean {
  const type = state.schema.marks[name]
  if (!type) return false
  const { from, to, empty, $from } = state.selection
  return empty
    ? Boolean(type.isInSet(state.storedMarks ?? $from.marks()))
    : state.doc.rangeHasMark(from, to, type)
}

/** Whether the selection is inside a node of this type (with these attributes). */
function within(state: EditorState, name: string, level?: number, parentOnly = false): boolean {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > (parentOnly ? $from.depth - 1 : 0); depth--) {
    const node = $from.node(depth)
    if (node.type.name === name && (level === undefined || node.attrs.level === level)) return true
  }
  return false
}

export type Toolbar = { readonly element: HTMLElement; update(): void }

export function editorToolbar(editor: Editor, link: LinkPanel): Toolbar {
  const run =
    (command: string, ...args: unknown[]) =>
    () => {
      editor.run(command, ...args)
      return true
    }
  const control = (element: HTMLButtonElement, rest: Omit<Control, 'element'>): Control => ({
    element,
    ...rest,
  })
  const heading = (level: number) =>
    control(
      toggleButton({ label: `Heading ${level}`, short: `H${level}`, keys: `Mod-Alt-${level}` }),
      { run: run('setHeading', level), pressed: (s) => within(s, 'heading', level, true) },
    )
  const groups: Array<[string, Control[]]> = [
    [
      'History',
      [
        control(button({ label: 'Undo', icon: 'undo', keys: 'Mod-z' }), {
          run: run('undo'),
          enabled: () => editor.can('undo'),
        }),
        control(button({ label: 'Redo', icon: 'redo', keys: 'Shift-Mod-z' }), {
          run: run('redo'),
          enabled: () => editor.can('redo'),
        }),
      ],
    ],
    [
      'Text style',
      [
        control(toggleButton({ label: 'Paragraph', icon: 'paragraph', keys: 'Mod-Alt-0' }), {
          run: run('setParagraph'),
          pressed: (s) => within(s, 'paragraph', undefined, true),
        }),
        heading(1),
        heading(2),
        heading(3),
      ],
    ],
    [
      'Formatting',
      [
        control(toggleButton({ label: 'Bold', icon: 'bold', keys: 'Mod-b' }), {
          run: run('toggleStrong'),
          pressed: (s) => markActive(s, 'strong'),
        }),
        control(toggleButton({ label: 'Italic', icon: 'italic', keys: 'Mod-i' }), {
          run: run('toggleEm'),
          pressed: (s) => markActive(s, 'em'),
        }),
        control(toggleButton({ label: 'Inline code', icon: 'code', keys: 'Mod-e' }), {
          run: run('toggleCode'),
          pressed: (s) => markActive(s, 'code'),
        }),
        control(link.trigger, {
          run: () => {
            link.toggle()
            return false
          },
        }),
      ],
    ],
    [
      'Blocks',
      [
        control(toggleButton({ label: 'Quote', icon: 'blockquote', keys: 'Mod-Shift-b' }), {
          run: run('toggleBlockquote'),
          pressed: (s) => within(s, 'blockquote'),
        }),
        control(
          toggleButton({ label: 'Bulleted list', icon: 'bullet-list', keys: 'Mod-Shift-8' }),
          {
            run: run('toggleBulletList'),
            pressed: (s) => within(s, 'bullet_list'),
          },
        ),
        control(
          toggleButton({ label: 'Numbered list', icon: 'ordered-list', keys: 'Mod-Shift-7' }),
          { run: run('toggleOrderedList'), pressed: (s) => within(s, 'ordered_list') },
        ),
        control(button({ label: 'Divider', icon: 'horizontal-rule' }), {
          run: run('insertHorizontalRule'),
        }),
      ],
    ],
  ]

  const element = document.createElement('div')
  element.className = 'toolbar'
  element.setAttribute('role', 'toolbar')
  element.setAttribute('aria-label', 'Formatting')
  // Groups are spaced rather than separated: a separator would dangle where the toolbar wraps.
  groups.forEach(([name, controls]) => {
    element.append(
      toolbarGroup(
        name,
        controls.map((c) => c.element),
      ),
    )
  })
  const controls = groups.flatMap(([, list]) => list)
  const buttons = controls.map((c) => c.element)

  // One tab stop: the last focused button; the arrows move between buttons (APG toolbar).
  let current = 0
  const focusAt = (index: number) => {
    current = (index + buttons.length) % buttons.length
    buttons.forEach((b, i) => {
      b.tabIndex = i === current ? 0 : -1
    })
    buttons[current]?.focus()
  }
  buttons.forEach((b, i) => {
    b.tabIndex = i === 0 ? 0 : -1
    b.addEventListener('focus', () => {
      current = i
      buttons.forEach((other, j) => {
        other.tabIndex = j === i ? 0 : -1
      })
    })
  })
  element.addEventListener('keydown', (event) => {
    const moves: Record<string, number> = {
      ArrowRight: current + 1,
      ArrowLeft: current - 1,
      Home: 0,
      End: buttons.length - 1,
    }
    const target = moves[event.key]
    if (target === undefined) return
    event.preventDefault()
    focusAt(target)
  })
  for (const c of controls) {
    // The editor keeps its selection while a button is pressed with the pointer.
    c.element.addEventListener('mousedown', (event) => event.preventDefault())
    c.element.addEventListener('click', () => {
      if (c.element.getAttribute('aria-disabled') === 'true') return
      if (c.run()) editor.view.focus()
      update()
    })
  }

  function update(): void {
    const { state } = editor.view
    for (const c of controls) {
      if (c.pressed) c.element.setAttribute('aria-pressed', String(c.pressed(state)))
      // aria-disabled, not disabled: the button stays reachable in the toolbar (APG).
      if (c.enabled) c.element.setAttribute('aria-disabled', String(!c.enabled(state)))
    }
    // A disclosure button has no pressed state: "in a link" is shown, not announced as a state.
    link.trigger.dataset.current = String(markActive(state, 'link'))
  }
  return { element, update }
}

export type LinkPanel = {
  readonly element: HTMLElement
  readonly trigger: HTMLButtonElement
  toggle(): void
}

/** A disclosure under the toolbar: address field, apply, remove, cancel. */
export function linkPanel(getEditor: () => Editor | undefined): LinkPanel {
  const element = document.createElement('form')
  element.id = 'link-panel'
  element.className = 'panel'
  element.setAttribute('aria-label', 'Link')
  element.hidden = true
  const field = formField('link-address', 'Address', 'https://example.org/')
  const apply = button({ label: 'Apply', variant: 'primary' })
  apply.type = 'submit'
  const remove = button({ label: 'Remove link', variant: 'quiet' })
  const cancel = button({ label: 'Cancel', variant: 'quiet' })
  const actions = document.createElement('div')
  actions.className = 'panel-actions'
  actions.append(apply, remove, cancel)
  element.append(field.element, actions)

  const trigger = button({ label: 'Link', icon: 'link' })
  trigger.setAttribute('aria-expanded', 'false')
  trigger.setAttribute('aria-controls', element.id)

  const close = () => {
    element.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    field.error(null)
    getEditor()?.view.focus()
  }
  const open = () => {
    const editor = getEditor()
    if (!editor) return
    const { state } = editor.view
    const type = state.schema.marks.link
    const mark = type?.isInSet(state.selection.$from.marks())
    field.input.value = mark ? String(mark.attrs.href) : ''
    field.error(null)
    element.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    field.input.focus()
  }
  element.addEventListener('submit', (event) => {
    event.preventDefault()
    const outcome = getEditor()?.run('setLink', field.input.value.trim())
    if (outcome === 'refused') {
      field.error('Select some text first, and give an http, https, mailto or relative address.')
      field.input.focus()
    } else close()
  })
  remove.addEventListener('click', () => {
    getEditor()?.run('unsetLink')
    close()
  })
  cancel.addEventListener('click', close)
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  })
  return { element, trigger, toggle: () => (element.hidden ? open() : close()) }
}

export type CodeLanguageField = { readonly element: HTMLElement; update(): void }

/**
 * The language of the code block holding the caret, shown only there: a host's field for
 * `setCodeLanguage` (`@belisama/blocks`). Enter sets it and gives the focus back; Escape gives it
 * back unchanged. An invalid language becomes none, as the command reads foreign text.
 */
export function codeLanguageField(getEditor: () => Editor | undefined): CodeLanguageField {
  const element = document.createElement('form')
  element.id = 'code-language'
  element.className = 'panel code-language'
  element.setAttribute('aria-label', 'Code block')
  element.hidden = true
  const field = formField('code-language-input', 'Code language', 'ts')
  element.append(field.element)
  const back = () => getEditor()?.view.focus()
  element.addEventListener('submit', (event) => {
    event.preventDefault()
    const outcome = getEditor()?.run('setCodeLanguage', field.input.value.trim())
    if (outcome === 'refused') field.error('Put the caret in a code block first.')
    else {
      field.error(null)
      back()
    }
  })
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    field.error(null)
    back()
  })
  return {
    element,
    update() {
      const editor = getEditor()
      const parent = editor?.view.state.selection.$from.parent
      const code = parent?.type.name === 'code_block' && editor?.view.editable === true
      element.hidden = !code
      if (code && document.activeElement !== field.input) {
        field.input.value = String(parent.attrs.language ?? '')
      }
    },
  }
}

/**
 * Renders the headless slash menu under the `/`, or above it, inside the viewport. The panel, the
 * listbox and the options stay the same elements while the menu stays open: a key updates them in
 * place (options keyed by item id; only those that enter or leave the list are added or removed),
 * and only opening the menu makes new ones. A screen reader that follows `aria-activedescendant`
 * then hears the next option alone, not the list's name and size again as for a new list
 * (docs/reports/manual-checks.md, "MC-2 by ear: the menu's speech").
 */
export function slashMenu(layer: HTMLElement, getEditor: () => Editor | undefined) {
  let panel: HTMLElement | null = null
  let listbox = document.createElement('ul')
  const options = new Map<string, HTMLElement>()
  const empty = document.createElement('p')
  empty.className = 'menu-empty'
  empty.textContent = 'No result'

  /** A new panel and listbox, on each opening. */
  const build = (): HTMLElement => {
    options.clear()
    listbox = document.createElement('ul')
    const hint = document.createElement('p')
    hint.className = 'menu-hint'
    hint.append(kbd('↑'), kbd('↓'), ' move ', kbd('Enter'), ' insert ', kbd('Esc'), ' close')
    const element = document.createElement('div')
    element.className = 'menu-panel'
    // The listbox is always rendered, even empty, since the editable area references it.
    element.append(listbox, hint)
    layer.replaceChildren(element)
    return element
  }

  return (state: MenuState): void => {
    const editor = getEditor()
    if (!state.open || !editor || state.from === null) {
      if (panel) layer.replaceChildren()
      panel = null
      return
    }
    panel ??= build()
    for (const [name, value] of Object.entries(state.attributes)) {
      if (listbox.getAttribute(name) !== value) listbox.setAttribute(name, value)
    }
    const ids = new Set(state.items.map((item) => item.id))
    for (const [id, option] of options) {
      if (ids.has(id)) continue
      option.remove()
      options.delete(id)
    }
    let previous: Element | null = null
    for (const item of state.items) {
      let option = options.get(item.id)
      if (option) updateMenuOption(option, item)
      else {
        option = menuOption(item)
        option.addEventListener('mousedown', (event) => event.preventDefault()) // focus stays
        option.addEventListener('click', () => getEditor()?.menu.select(item.id))
        options.set(item.id, option)
      }
      const next: Element | null = previous
        ? previous.nextElementSibling
        : listbox.firstElementChild
      if (next !== option) listbox.insertBefore(option, next)
      previous = option
    }
    if (state.items.length === 0) {
      if (!empty.isConnected) listbox.after(empty)
    } else empty.remove()

    const caret = editor.view.coordsAtPos(state.from)
    const { offsetWidth: width, offsetHeight: height } = layer
    const below = caret.bottom + 4 + height <= window.innerHeight || caret.top - 4 - height < 0
    const top = below ? caret.bottom + 4 : caret.top - 4 - height
    layer.style.top = `${top + window.scrollY}px`
    layer.style.left = `${Math.max(8, Math.min(caret.left, window.innerWidth - width - 8)) + window.scrollX}px`
    listbox.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }
}

/** Places a floating element at a point of the viewport, in page coordinates. */
function place(element: HTMLElement, left: number, top: number): void {
  element.style.left = `${left + window.scrollX}px`
  element.style.top = `${top + window.scrollY}px`
}

export type BlockControls = {
  readonly handle: HTMLElement
  readonly menu: HTMLElement
  /** For `blockActionsFeature({ onHandle })`. */
  onHandle(state: HandleState | null): void
  /** For `blockActionsFeature({ onMenu })`. */
  onMenu(state: BlockMenuState): void
}

/**
 * The block handle, in the editor's inline-start padding beside its block, and the block actions
 * menu it opens. A click or a tap on the handle, or Enter, Space or ArrowDown on it, opens the
 * menu on its block (the single-pointer path, WCAG 2.5.7); a drag from it moves the block (Ctrl, or
 * Alt on macOS, copies it). The menu is rendered from core's state, focuses its active item, and
 * forwards its keys to the controller; a pointer press outside it closes it.
 */
export function blockControls(
  getEditor: () => Editor | undefined,
  getActions: () => BlockActionsController | undefined,
): BlockControls {
  const handle = gripHandle()
  const menu = document.createElement('div')
  menu.className = 'block-menu'
  menu.hidden = true
  let current: HandleState | null = null

  const toggle = (last = false) => {
    const actions = getActions()
    if (!actions) return
    if (actions.state().open) actions.close()
    else if (actions.open(current?.index) && last) actions.move('last')
  }
  handle.addEventListener('click', () => toggle())
  handle.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    toggle(event.key === 'ArrowUp')
  })
  handle.addEventListener('dragstart', (event) => getActions()?.startDrag(event))
  handle.addEventListener('dragend', (event) => {
    getActions()?.endDrag()
    // After a drop, the writer's place is the text, where the moved block stays marked, as after
    // ProseMirror's own drops; the handle would keep the focus otherwise.
    if (event.dataTransfer?.dropEffect !== 'none') getEditor()?.view.focus()
  })
  // Hovering or focusing the handle outlines the block it moves (M6-T19).
  handle.addEventListener('pointerenter', () => getActions()?.preview(true))
  handle.addEventListener('focus', () => getActions()?.preview(true))
  handle.addEventListener('pointerleave', () => getActions()?.preview(false))
  handle.addEventListener('blur', () => getActions()?.preview(false))
  menu.addEventListener('keydown', (event) => {
    if (getActions()?.keydown(event)) event.preventDefault()
  })
  document.addEventListener('pointerdown', (event) => {
    const target = event.target as Node | null
    if (menu.hidden || menu.contains(target) || handle.contains(target)) return
    getActions()?.close()
  })

  const onHandle = (state: HandleState | null): void => {
    current = state
    handle.hidden = state === null
    if (state === null) return
    for (const [name, value] of Object.entries(state.attributes)) handle.setAttribute(name, value)
    // Beside the block's first line, in the editor's padding (demo.css).
    const size = handle.offsetHeight
    const line = Math.min(state.rect.height, size)
    place(handle, state.rect.left - size - 4, state.rect.top + line / 2 - size / 2)
  }

  const onMenu = (state: BlockMenuState): void => {
    if (!state.open) {
      menu.hidden = true
      menu.replaceChildren()
      return
    }
    for (const [name, value] of Object.entries(state.attributes)) menu.setAttribute(name, value)
    menu.replaceChildren(
      ...state.items.map((item) => {
        const element = blockMenuItem(item)
        element.addEventListener('click', () => getActions()?.select(item.id))
        return element
      }),
    )
    menu.hidden = false
    // After the view's update (onMenu runs inside it), as a framework's next tick would.
    queueMicrotask(() => {
      const anchor = handle.hidden ? current?.rect : handle.getBoundingClientRect()
      if (anchor) {
        const { offsetWidth: width, offsetHeight: height } = menu
        const below =
          anchor.bottom + 4 + height <= window.innerHeight || anchor.top - 4 - height < 0
        const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))
        place(menu, left, below ? anchor.bottom + 4 : anchor.top - 4 - height)
      }
      menu.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
    })
  }
  return { handle, menu, onHandle, onMenu }
}

export type SelectionToolbar = { readonly element: HTMLElement; update(): void }

/**
 * The floating selection toolbar (ADR 0009, section 6): shown above a selection, or under it when
 * the page's sticky bar is in the way, with the state of its marks from `selectionInfo`. It is
 * for the pointer and touch: its buttons keep the focus in the editor and are not tab stops, since
 * the formatting toolbar and the shortcuts are the keyboard's path. Hidden when the focus leaves
 * the editor.
 */
export function selectionToolbar(
  getEditor: () => Editor | undefined,
  mount: HTMLElement,
  avoid: HTMLElement,
): SelectionToolbar {
  const element = document.createElement('div')
  element.className = 'selection-toolbar'
  element.setAttribute('role', 'toolbar')
  element.setAttribute('aria-label', 'Selection')
  element.hidden = true
  const controls = (
    [
      ['strong', 'Bold', 'bold', 'toggleStrong'],
      ['em', 'Italic', 'italic', 'toggleEm'],
      ['code', 'Inline code', 'code', 'toggleCode'],
    ] as const
  ).map(([mark, label, name, command]) => {
    const control = toggleButton({ label, icon: name })
    control.tabIndex = -1
    control.addEventListener('mousedown', (event) => event.preventDefault()) // focus stays
    control.addEventListener('click', () => getEditor()?.run(command))
    element.append(control)
    return { mark, control }
  })

  const update = (): void => {
    const editor = getEditor()
    if (!editor?.view.hasFocus()) {
      element.hidden = true
      return
    }
    const { rect, marks } = selectionInfo(editor)
    element.hidden = rect === null
    if (rect === null) return
    for (const { mark, control } of controls) {
      control.setAttribute('aria-pressed', String(marks.includes(mark)))
    }
    const { offsetWidth: width, offsetHeight: height } = element
    const above = rect.top - 8 - height >= avoid.getBoundingClientRect().bottom
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    place(element, left, above ? rect.top - 8 - height : rect.bottom + 8)
  }
  // onUpdate does not fire on blur: hide when the focus leaves the editor and the toolbar.
  mount.addEventListener('focusout', (event) => {
    const next = event.relatedTarget
    if (!(next instanceof Node && (mount.contains(next) || element.contains(next))))
      element.hidden = true
  })
  mount.addEventListener('focusin', update)
  return { element, update }
}
