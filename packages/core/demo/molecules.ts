// SPDX-License-Identifier: CECILL-C
// Molecules of the demo: a group of toolbar buttons, a form field with its error, and the row of a
// slash-menu option. Each is made of the atoms in atoms.ts.
import type { MenuItem } from '../src/index.ts'
import { icon, label, select, textInput } from './atoms.ts'

/** Buttons that belong together in the toolbar (`role="group"`, named). */
export function toolbarGroup(name: string, buttons: readonly HTMLButtonElement[]): HTMLElement {
  const group = document.createElement('div')
  group.className = 'toolbar-group'
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', name)
  group.append(...buttons)
  return group
}

export type FormField = {
  readonly element: HTMLElement
  readonly input: HTMLInputElement
  /** Shows an error tied to the input, or clears it with `null`. */
  error(message: string | null): void
}

/** A label, a text input and an error message bound by `aria-describedby`. */
export function formField(id: string, text: string, placeholder = ''): FormField {
  const element = document.createElement('div')
  element.className = 'field'
  const input = textInput(id, placeholder)
  const message = document.createElement('p')
  message.id = `${id}-error`
  message.className = 'field-error'
  // Always in the page, so that the alert role announces each message as it appears.
  message.setAttribute('role', 'alert')
  element.append(label(text, id), input, message)
  return {
    element,
    input,
    error(value) {
      message.textContent = value ?? ''
      if (value === null) {
        input.removeAttribute('aria-invalid')
        input.removeAttribute('aria-describedby')
      } else {
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-describedby', message.id)
      }
    },
  }
}

/** One option of the slash menu: the attributes of the menu state, an icon and the label. */
export function menuOption(item: MenuItem): HTMLElement {
  const option = document.createElement('li')
  for (const [name, value] of Object.entries(item.attributes)) option.setAttribute(name, value)
  const text = document.createElement('span')
  text.textContent = item.label
  option.append(icon(item.icon ?? 'block'), text)
  return option
}

/** A label and a native select. */
export function selectField(
  id: string,
  text: string,
  options: ReadonlyArray<[value: string, text: string]>,
): { element: HTMLElement; select: HTMLSelectElement } {
  const element = document.createElement('div')
  element.className = 'field'
  const control = select(id, options)
  element.append(label(text, id), control)
  return { element, select: control }
}
