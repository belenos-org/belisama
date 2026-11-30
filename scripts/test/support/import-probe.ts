// SPDX-License-Identifier: CECILL-C
// FR-G1 probe, run in a child process by entries.test.ts: registers a fresh happy-dom, records
// the global object, the DOM, timers and listeners, imports one entry by package name, and prints
// what the import changed as JSON. Runs under Bun and under Node (type stripping).
import { Window } from 'happy-dom'

const specifier = process.argv[2] ?? ''
const window = new Window({ url: 'https://belisama.invalid/' })
const globals = globalThis as unknown as Record<string, unknown>
for (const name of ['window', 'document', 'navigator', 'Node', 'HTMLElement', 'Element']) {
  if (name === 'navigator' && name in globalThis) continue
  globals[name] = name === 'window' ? window : (window as unknown as Record<string, unknown>)[name]
}

const calls: string[] = []
const spy = (target: Record<string, unknown>, name: string, label: string) => {
  const original = target[name]
  if (typeof original !== 'function') return
  target[name] = function (this: unknown, ...args: unknown[]) {
    calls.push(label)
    return original.apply(this, args)
  }
}
for (const name of ['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask']) {
  spy(globals, name, name)
}
for (const name of ['setTimeout', 'setInterval', 'requestAnimationFrame']) {
  spy(window as unknown as Record<string, unknown>, name, `window.${name}`)
}
const eventTarget = (window as unknown as { EventTarget: { prototype: Record<string, unknown> } })
  .EventTarget.prototype
spy(eventTarget, 'addEventListener', 'addEventListener')

const keys = new Set(Object.getOwnPropertyNames(globalThis))
const html = window.document.documentElement.outerHTML
await import(specifier)
await new Promise((resolve) => setTimeout(resolve, 0)) // let a microtask or timer run
calls.pop() // the probe's own setTimeout above

console.log(
  JSON.stringify({
    addedGlobals: Object.getOwnPropertyNames(globalThis).filter((key) => !keys.has(key)),
    calls,
    domChanged: window.document.documentElement.outerHTML !== html,
  }),
)
await window.happyDOM.close()
