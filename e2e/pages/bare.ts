// SPDX-License-Identifier: CECILL-C
// The smoke page of e2e/cdp.e2e.ts: a bare editable element that records the input and clipboard
// events it receives, so that each CDP method the tests use can be checked on its own.

const field = document.getElementById('bare') as HTMLElement
const log: string[] = []
const TYPES = ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']
for (const type of [...TYPES, 'keydown', 'paste']) {
  field.addEventListener(type, (event) => {
    const detail =
      event instanceof CompositionEvent || event instanceof InputEvent
        ? (event.data ?? (event instanceof InputEvent ? event.inputType : ''))
        : event instanceof KeyboardEvent
          ? `${event.key}/${event.keyCode}`
          : ''
    const composing = event instanceof InputEvent && event.isComposing ? '*' : ''
    log.push(`${type}:${detail}${composing}`)
  })
}

/** Puts the caret at the end of the field's text. */
function caretAtEnd(): void {
  field.focus()
  const text = field.lastChild
  if (text !== null) getSelection()?.collapse(text, text.textContent?.length ?? 0)
}

/** Starts a worker whose request to another origin the origin guard must refuse. */
function startWorker(kind: 'dedicated' | 'shared'): void {
  if (kind === 'shared') new SharedWorker('./worker.js', { name: kind })
  else new Worker('./worker.js', { name: kind })
}

Object.assign(window, { e2e: { log, field, caretAtEnd, startWorker } })
