// SPDX-License-Identifier: CECILL-C
// FR-G1 probe, run in a child process by entries.test.ts: registers a fresh happy-dom, records
// the global object, the window, the prototypes, the DOM, timers and listeners, imports one
// module, and prints what the import changed as JSON. Runs under Bun and under Node (type
// stripping). entries.test.ts plants each kind of side effect to prove that the probe sees it.
import { Window } from 'happy-dom'

type Bag = Record<PropertyKey, unknown>
const specifier = process.argv[2] ?? ''
const window = new Window({ url: 'https://belisama.invalid/' })
const scope = window as unknown as Bag
const globals = globalThis as unknown as Bag
for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Document']) {
  globals[name] = name === 'window' ? window : scope[name]
}

// The probe's own wait, captured before the spies so that it is never counted.
const wait = globalThis.setTimeout.bind(globalThis)
const calls: string[] = []
const spy = (target: Bag, name: string, label: string) => {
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
  spy(scope, name, name)
}
// Wrap addEventListener where it is really defined, on the prototype chains of the window, the
// document and an element: happy-dom does not route them all through one EventTarget prototype.
const owners = new Set<Bag>()
for (const start of [window, window.document, window.document.body] as unknown as Bag[]) {
  for (let object: Bag | null = start; object; object = Object.getPrototypeOf(object)) {
    if (Object.hasOwn(object, 'addEventListener')) owners.add(object)
  }
}
for (const owner of owners) spy(owner, 'addEventListener', 'addEventListener')

const keysOf = (object: object) => new Set(Reflect.ownKeys(object))
const added = (object: object, before: Set<PropertyKey>) =>
  Reflect.ownKeys(object)
    .filter((key) => !before.has(key))
    .map(String)
const PROTOTYPES = ['EventTarget', 'Node', 'Element', 'HTMLElement', 'Document', 'Text']
const BUILT_INS = { Object, Array, Function, String, Number, Promise, Map, Set }
const prototypes: Record<string, object> = {
  ...Object.fromEntries(
    PROTOTYPES.map((name) => [name, (scope[name] as { prototype: object }).prototype]),
  ),
  ...Object.fromEntries(Object.entries(BUILT_INS).map(([name, value]) => [name, value.prototype])),
}
const prototypeKeys = Object.fromEntries(
  Object.entries(prototypes).map(([name, prototype]) => [name, keysOf(prototype)]),
)
const globalKeys = keysOf(globalThis)
const windowKeys = keysOf(window)
const html = window.document.documentElement.outerHTML

await import(specifier)
await new Promise((resolve) => wait(resolve, 0)) // let a microtask or a timer run

console.log(
  JSON.stringify({
    addedGlobals: added(globalThis, globalKeys),
    addedWindowProperties: added(window, windowKeys),
    patchedPrototypes: Object.entries(prototypes)
      .filter(([name, prototype]) => added(prototype, prototypeKeys[name] ?? new Set()).length > 0)
      .map(([name]) => name),
    calls,
    domChanged: window.document.documentElement.outerHTML !== html,
  }),
)
await window.happyDOM.close()
