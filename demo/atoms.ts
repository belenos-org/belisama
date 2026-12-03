// SPDX-License-Identifier: CECILL-C
// Atoms of the demo (atomic design; maintainer's decision of 2026-11-30, 10:17): icon, button,
// toggle button, block handle, separator, keyboard hint, label and text input. Plain DOM; the styles are in
// demo.css. The icons are drawn here, on a 24-unit grid, as strokes of the current colour.

const SVG = 'http://www.w3.org/2000/svg'

/** Stroke paths of each icon. */
const ICONS: Readonly<Record<string, string>> = {
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5m5 5H9.5a5.5 5.5 0 0 0 0 11H13',
  paragraph: 'M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13',
  heading: 'M6 4v16M17 4v16M6 12h11',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zm0 7h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 4h8M6 20h8M14 4l-4 16',
  code: 'm9 8-4 4 4 4m6-8 4 4-4 4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  blockquote: 'M5 7h5v5c0 3-2 5-5 6m9-11h5v5c0 3-2 5-5 6',
  'bullet-list': 'M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01',
  'ordered-list': 'M11 6h9M11 12h9M11 18h9M4 4h2v5M4 14h3l-3 4h3',
  'horizontal-rule': 'M4 12h16M8 7h8M8 17h8',
  block: 'M4 5h16v14H4zM8 9h8M8 13h5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
}

/** A decorative icon: the control that holds it carries the accessible name. */
export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  svg.setAttribute('class', 'icon')
  const path = document.createElementNS(SVG, 'path')
  const key = name.startsWith('heading-') ? 'heading' : name
  path.setAttribute('d', ICONS[key] ?? ICONS.block ?? '')
  svg.append(path)
  return svg
}

/** `Mod` as the platform names it, for display and for `aria-keyshortcuts`. */
const platform =
  (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform ??
  navigator.userAgent
const MAC = /mac|iP(hone|ad|od)/i.test(platform)

/**
 * Escape hides the tooltips on show (WCAG 2.2, SC 1.4.13: dismissible) until the pointer leaves
 * the button or it loses focus. One listener for the page, installed with the first tooltip.
 */
let dismissing = false
function dismissibleTooltips(): void {
  if (dismissing) return
  dismissing = true
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    for (const shown of document.querySelectorAll('[data-tooltip]:is(:hover, :focus-visible)'))
      shown.classList.add('tooltip-dismissed')
  })
}
export const shortcut = (keys: string) => ({
  shown: keys.replace('Mod', MAC ? '⌘' : 'Ctrl').replace('Alt', MAC ? '⌥' : 'Alt'),
  aria: keys.replace('Mod', MAC ? 'Meta' : 'Control').replace(/-/g, '+'),
})

export type ButtonOptions = {
  readonly label: string
  readonly icon?: string
  /** A short visible text, such as `H1`; the label stays the accessible name. */
  readonly short?: string
  /** Shows the label next to the icon; otherwise it is the accessible name only. */
  readonly showLabel?: boolean
  readonly keys?: string
  readonly variant?: 'plain' | 'primary' | 'quiet'
}

/** A button of the target size; an icon-only button is named by its label. */
export function button(options: ButtonOptions): HTMLButtonElement {
  const created = document.createElement('button')
  created.type = 'button'
  created.className = `button button-${options.variant ?? 'plain'}`
  if (options.icon) created.append(icon(options.icon))
  if (options.short) {
    const text = document.createElement('span')
    text.className = 'button-short'
    text.textContent = options.short
    created.append(text)
    created.setAttribute('aria-label', options.label)
  } else if (options.showLabel || !options.icon) {
    const text = document.createElement('span')
    text.textContent = options.label
    created.append(text)
  } else {
    created.setAttribute('aria-label', options.label)
  }
  if (options.keys) {
    const keys = shortcut(options.keys)
    created.setAttribute('aria-keyshortcuts', keys.aria)
    created.dataset.tooltip = `${options.label} (${keys.shown})`
  } else if ((options.icon || options.short) && !options.showLabel) {
    created.dataset.tooltip = options.label
  }
  if (created.dataset.tooltip) {
    dismissibleTooltips()
    const reset = () => created.classList.remove('tooltip-dismissed')
    created.addEventListener('pointerleave', reset)
    created.addEventListener('blur', reset)
  }
  return created
}

/** A button with an on/off state (`aria-pressed`). */
export function toggleButton(options: ButtonOptions): HTMLButtonElement {
  const created = button(options)
  created.classList.add('toggle')
  created.setAttribute('aria-pressed', 'false')
  return created
}

/**
 * The block handle (ADR 0009, section 5): an element with the button role and the target size, not
 * a `<button>`, since Firefox starts no drag from a `<button>`. Its name, `draggable` and menu-button
 * attributes come from core's handle state.
 */
export function gripHandle(): HTMLElement {
  const created = document.createElement('div')
  created.className = 'button button-quiet block-handle'
  created.setAttribute('role', 'button')
  created.tabIndex = 0
  created.hidden = true
  created.append(icon('grip'))
  return created
}

/** A key in `aria-keyshortcuts` notation, as a person reads it: `Control+Shift+ArrowUp` → `Ctrl+Shift+↑`. */
export const shownKeys = (keys: string): string =>
  keys
    .replace('Control', 'Ctrl')
    .replace('Meta', '⌘')
    .replace('ArrowUp', '↑')
    .replace('ArrowDown', '↓')

export function separator(): HTMLElement {
  const created = document.createElement('div')
  created.className = 'separator'
  created.setAttribute('role', 'separator')
  created.setAttribute('aria-orientation', 'vertical')
  return created
}

/** A keyboard hint, such as `Enter`. */
export function kbd(text: string): HTMLElement {
  const created = document.createElement('kbd')
  created.className = 'kbd'
  created.textContent = text
  return created
}

export function label(text: string, target: string): HTMLLabelElement {
  const created = document.createElement('label')
  created.className = 'label'
  created.htmlFor = target
  created.textContent = text
  return created
}

export function textInput(id: string, placeholder = ''): HTMLInputElement {
  const created = document.createElement('input')
  created.id = id
  created.type = 'text'
  created.className = 'input'
  created.autocomplete = 'off'
  created.spellcheck = false
  created.placeholder = placeholder
  return created
}

/** A native select: accessible and fit for touch screens as it is. */
export function select(id: string, options: ReadonlyArray<[value: string, text: string]>) {
  const created = document.createElement('select')
  created.id = id
  created.className = 'input'
  for (const [value, text] of options) {
    const option = document.createElement('option')
    option.value = value
    option.textContent = text
    created.append(option)
  }
  return created
}
