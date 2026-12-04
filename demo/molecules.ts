// SPDX-License-Identifier: CECILL-C
// Molecules of the demo: a group of toolbar buttons, a form field with its error, and the row of a
// slash-menu option, and an item of the block actions menu. Each is made of the atoms in atoms.ts.
import type { MenuItem } from '@belisama/core'
import type { BlockMenuItemState } from '@belisama/core/block-actions'
import { icon, kbd, label, select, shownKeys, textInput } from './atoms.ts'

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
  const text = document.createElement('span')
  option.append(icon(item.icon ?? 'block'), text)
  updateMenuOption(option, item)
  return option
}

/**
 * Brings an option made by `menuOption` for the same item id up to date, in place: its attributes
 * (`aria-selected` above all) and its label. Only what changed is written, so that a screen reader
 * keeps following the same element.
 */
export function updateMenuOption(option: HTMLElement, item: MenuItem): void {
  for (const [name, value] of Object.entries(item.attributes)) {
    if (option.getAttribute(name) !== value) option.setAttribute(name, value)
  }
  const text = option.lastElementChild as HTMLElement
  if (text.textContent !== item.label) text.textContent = item.label
}

/**
 * One item of the block actions menu: core's attributes (role, id, tabindex, aria-disabled,
 * aria-keyshortcuts), its label and its default key, shown but left out of its name.
 */
export function blockMenuItem(item: BlockMenuItemState): HTMLElement {
  const element = document.createElement('div')
  element.className = 'block-menu-item'
  for (const [name, value] of Object.entries(item.attributes)) element.setAttribute(name, value)
  const text = document.createElement('span')
  text.textContent = item.label
  element.append(text)
  if (item.shortcut) {
    const hint = kbd(shownKeys(item.shortcut))
    hint.setAttribute('aria-hidden', 'true')
    element.append(hint)
  }
  return element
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

/** A titled section of controls (`aria-labelledby` its heading), with an intro and a status line. */
export function reviewPanel(
  id: string,
  title: string,
  intro: string,
): { element: HTMLElement; status: HTMLElement } {
  const element = document.createElement('section')
  element.className = 'review-panel'
  element.setAttribute('aria-labelledby', `${id}-title`)
  const heading = document.createElement('h2')
  heading.id = `${id}-title`
  heading.textContent = title
  const text = document.createElement('p')
  text.className = 'review-intro'
  text.textContent = intro
  // Not a live region: the editor's polite live region announces; this repeats it for the eyes.
  const status = document.createElement('p')
  status.className = 'review-status'
  element.append(heading, text, status)
  return { element, status }
}

/** What a held suggestion shows in the list: its label, state, and what it deletes and inserts. */
export type SuggestionRow = {
  readonly label?: string | undefined
  readonly state: 'pending' | 'stale'
  readonly current: boolean
  readonly deletes: string
  readonly inserts: string
}

/**
 * One item of the suggestion list, with Apply and Ignore buttons named by their text and the
 * item's label (`aria-labelledby`), so that the label, untrusted, is never put in an attribute.
 */
export function suggestionItem(
  row: SuggestionRow,
  index: number,
): { element: HTMLLIElement; apply: HTMLButtonElement; ignore: HTMLButtonElement } {
  const element = document.createElement('li')
  element.className = 'suggestion-item'
  element.dataset.state = row.state
  if (row.current) element.setAttribute('aria-current', 'true')
  const head = document.createElement('p')
  head.className = 'suggestion-head'
  const name = document.createElement('span')
  name.id = `suggestion-${index}-label`
  name.className = 'suggestion-label'
  name.textContent = row.label || 'Suggestion'
  const state = document.createElement('span')
  state.className = 'suggestion-state'
  state.textContent = [row.state === 'stale' ? 'out of date' : 'pending', row.current && 'current']
    .filter(Boolean)
    .join(', ')
  head.append(name, ' ', state)
  const change = document.createElement('p')
  change.className = 'suggestion-change'
  const deleted = document.createElement('del')
  deleted.textContent = row.deletes
  const inserted = document.createElement('ins')
  inserted.textContent = row.inserts
  if (row.deletes) change.append('Deletes ', deleted)
  if (row.deletes && row.inserts) change.append(', inserts ')
  else if (row.inserts) change.append('Inserts ')
  if (row.inserts) change.append(inserted)
  const actions = document.createElement('div')
  actions.className = 'panel-actions'
  const named = (text: string, suffix: string) => {
    const created = document.createElement('button')
    created.type = 'button'
    created.className = 'button button-plain'
    created.id = `suggestion-${index}-${suffix}`
    created.textContent = text
    created.setAttribute('aria-labelledby', `${created.id} ${name.id}`)
    return created
  }
  const apply = named('Apply', 'apply')
  const ignore = named('Ignore', 'ignore')
  actions.append(apply, ignore)
  element.append(head, change, actions)
  return { element, apply, ignore }
}
