// SPDX-License-Identifier: CECILL-C
// Test-only DOM for the M0 spikes: a happy-dom window registered on the global object before any
// ProseMirror or Tiptap module is evaluated. Import it first, for its side effect, in every spike
// test file. JavaScript evaluation, file loading and navigation are disabled: pasted scripts and
// event handlers can never run, and nothing is fetched (the test stages also run without network).
import { Window } from 'happy-dom'

export const testWindow = new Window({
  url: 'https://belisama.invalid/',
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
    disableIframePageLoading: true,
    navigation: { disableMainFrameNavigation: true, disableChildFrameNavigation: true },
  },
})

// The globals that ProseMirror, Tiptap and the tests read. `navigator` is left to the runtime.
const GLOBALS = [
  'window',
  'document',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLImageElement',
  'Text',
  'DocumentFragment',
  'MutationObserver',
  'Event',
  'KeyboardEvent',
  'CompositionEvent',
  'ClipboardEvent',
  'InputEvent',
  'DOMParser',
  'CSSStyleRule',
  'Range',
  'Selection',
  'getSelection',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const

const source = testWindow as unknown as Record<string, unknown>
for (const name of GLOBALS) {
  const value = name === 'window' ? testWindow : source[name]
  Object.defineProperty(globalThis, name, {
    value: typeof value === 'function' && /^[a-z]/.test(name) ? value.bind(testWindow) : value,
    configurable: true,
    writable: true,
  })
}

// ProseMirror's clipboard parser reads `CSSStyleSheet.rules`, the legacy alias of `cssRules` that
// every browser keeps and happy-dom lacks.
const sheet = (source.CSSStyleSheet as { prototype: object } | undefined)?.prototype
if (sheet && !('rules' in sheet)) {
  Object.defineProperty(sheet, 'rules', {
    get(this: { cssRules: unknown }) {
      return this.cssRules
    },
  })
}
