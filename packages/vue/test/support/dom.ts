// SPDX-License-Identifier: CECILL-C
// Test-only DOM for vue (copied from core's): a happy-dom window registered on the global
// object before Vue or any ProseMirror module is evaluated (ADR 0008, section 3). Import it first,
// for its side effect, in every DOM test file. Under `bun test` that is not enough: Bun resolves
// `vue` to its CommonJS build, evaluated before the test file's body, so bunfig.toml preloads this
// file as well. JavaScript evaluation, file loading and navigation are disabled: pasted scripts and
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

// The globals that Vue, ProseMirror and the tests read. `navigator` is left to the runtime. Vue's
// renderer reads `SVGElement` (and `MathMLElement`, below) to choose a mount point's namespace.
const GLOBALS = [
  'window',
  'document',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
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

// happy-dom 21 has no `MathMLElement`. Vue checks `typeof MathMLElement === 'function'` before its
// `instanceof`, so a stub class, of which no element is an instance, gives the global a browser's
// shape; a mount point is then never taken for MathML, which the tests do not use. happy-dom's own
// class is used if a later release has one.
const HappyElement = source.Element as new () => object
Object.defineProperty(globalThis, 'MathMLElement', {
  value:
    typeof source.MathMLElement === 'function'
      ? source.MathMLElement
      : class extends HappyElement {},
  configurable: true,
  writable: true,
})
