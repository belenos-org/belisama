// SPDX-License-Identifier: CECILL-C
// The test renderer of the headless slash menu (M1-T10): a plain-DOM listbox that applies the
// attributes the menu exposes, as a host or an adapter would. It lives in the tests only (D-6).
import type { Editor, MenuState } from '../../src/index.ts'

export type TestRenderer = {
  /** The element that holds the listbox while the menu is open. */
  readonly host: HTMLElement
  /** Every state received, in order. */
  readonly states: MenuState[]
  /** Pass as the `onMenu` option. */
  readonly onMenu: (state: MenuState) => void
  /** Connects the renderer to the editor, so that a click selects an option. */
  attach(editor: Editor): void
  /** The rendered option of an entry. */
  option(id: string): HTMLElement | null
}

export function testRenderer(): TestRenderer {
  const host = document.createElement('div')
  document.body.append(host)
  const states: MenuState[] = []
  let editor: Editor | undefined
  const onMenu = (state: MenuState) => {
    states.push(state)
    host.replaceChildren()
    if (!state.open) return
    const listbox = document.createElement('ul')
    for (const [name, value] of Object.entries(state.attributes)) listbox.setAttribute(name, value)
    for (const item of state.items) {
      const option = document.createElement('li')
      for (const [name, value] of Object.entries(item.attributes)) option.setAttribute(name, value)
      option.dataset.entry = item.id
      option.textContent = item.label
      // Keeps the focus in the editable area: the option is never focused.
      option.addEventListener('mousedown', (event) => event.preventDefault())
      option.addEventListener('click', () => editor?.menu.select(item.id))
      listbox.append(option)
    }
    host.append(listbox)
  }
  return {
    host,
    states,
    onMenu,
    attach: (attached) => {
      editor = attached
    },
    option: (id) => host.querySelector(`[data-entry="${id}"]`),
  }
}
