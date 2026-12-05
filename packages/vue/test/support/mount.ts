// SPDX-License-Identifier: CECILL-C
// Mounts a Vue component in the test DOM with Vue's own `createApp(component, props).mount()`
// (ADR 0008, section 3): `@vue/test-utils` is refused by the licence check. Agent tooling; the
// components under test are the maintainer's.
import './dom.ts' // first: the DOM globals exist before Vue is evaluated
import { type App, type Component, createApp } from 'vue'

export { nextTick } from 'vue'

/**
 * Every Vue warning given to an application made by `mount` or `watchWarnings`, in order. Vue
 * warnings fail the tests (ADR 0008, section 9, L14): a test file checks it is empty after each
 * test and empties it.
 */
export const vueWarnings: string[] = []

/**
 * Every error Vue caught in an application made by `mount` or `watchWarnings` (a throw in a
 * watcher, a hook or a listener), which Vue would otherwise only log. Checked like `vueWarnings`.
 */
export const vueErrors: unknown[] = []

/**
 * Sends `app`'s Vue warnings to `vueWarnings` and its caught errors to `vueErrors`, instead of
 * the console. A test that expects an error sets its own `app.config.errorHandler` after this.
 */
export function watchWarnings(app: App): App {
  app.config.warnHandler = (message) => {
    vueWarnings.push(message)
  }
  app.config.errorHandler = (error) => {
    vueErrors.push(error)
  }
  return app
}

export type Mounted = {
  /** The element the component is mounted in, attached to the test document's body. */
  element: HTMLElement
  app: App
  /** Unmounts the application and removes its element from the document. */
  unmount: () => void
}

/**
 * Mounts `component` with `props` in a new element appended to the document's body. Call
 * `unmount` at the end of the test; await `nextTick()` after a change to see its re-render.
 */
export function mount(component: Component, props: Record<string, unknown> = {}): Mounted {
  const element = document.createElement('div')
  document.body.append(element)
  const app = watchWarnings(createApp(component, props))
  app.mount(element)
  return {
    element,
    app,
    unmount: () => {
      app.unmount()
      element.remove()
    },
  }
}
