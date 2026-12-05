# M3 — a learning path through Vue 3 for `@belisama/vue`

Written by the agent on 2026-12-02 at 17:15 CET for the maintainer, who writes `@belisama/vue` to learn Vue 3 (AGENTS.md, *Authorship rule*). It explains Vue concepts and the traps of putting ProseMirror inside Vue, step by step along the [M3 specification](plan.md#m3--specification). The design and the names are his: the snippets below are generic Vue, not the adapter. Every fact about Vue was read in `vue` 3.5.46's declarations in this repository's `node_modules`, or is cited.

Components are written as **render functions** (ADR 0008, section 2, option A): `defineComponent` and `h()` in `.ts` files. Vue's guide has a toggle at the top of each page between the Options and Composition API: choose **Composition**; and read [Render Functions & JSX](https://vuejs.org/guide/extras/render-function.html) once before starting, since most examples elsewhere use templates.

## 0. Working on the branch

- `git switch m3-vue`, then **`scripts/ci-local.sh install`** after every switch of branch: `node_modules` follows the lockfile of the branch, and a stale one makes later stages fail (at 17:05, `main`'s `e2e` stage failed with `EROFS: read-only file system, rmdir '/app/node_modules/.vitest-cache'` after runs on `m3-vue`, and passed after `install`; switching also leaves an ignored `packages/vue/node_modules` on `main`, which makes the API check report `vue: has no emitted declarations` until it is removed).
- `scripts/ci-local.sh check`, `test-bun` and `test-node` as usual. Test files import `../test/support/mount.ts` (Vue's `createApp().mount()` on the test DOM, with `nextTick` and `unmount`).

## 1. The editor component (M3-T4: FR-VU1 to FR-VU3)

Concepts: [`defineComponent` with `setup`](https://vuejs.org/api/general.html#definecomponent), [props](https://vuejs.org/guide/components/props.html) and [emits](https://vuejs.org/guide/components/events.html), [lifecycle hooks](https://vuejs.org/guide/essentials/lifecycle.html), [template refs](https://vuejs.org/guide/essentials/template-refs.html).

```ts indicative
import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue'

export const Clock = defineComponent({
  props: { label: { type: String, required: true } },
  emits: { tick: (count: number) => count >= 0 },
  setup(props, { emit }) {
    const element = ref<HTMLElement>()           // set by `ref: element` below
    let timer: ReturnType<typeof setInterval> | undefined
    let count = 0
    onMounted(() => {                              // the element exists only from here
      timer = setInterval(() => emit('tick', ++count), 1000)
    })
    onBeforeUnmount(() => clearInterval(timer))    // release what onMounted took
    return () => h('div', { ref: element, 'aria-label': props.label })
  },
})
```

Traps with ProseMirror:

- **Never let Vue make the editor reactive.** A `ref(editor)` or a `reactive` object holding it wraps the `EditorView` in a proxy; ProseMirror compares objects by identity and breaks. Keep it in a plain `let`, or in [`shallowRef`](https://vuejs.org/api/reactivity-advanced.html#shallowref) / behind [`markRaw`](https://vuejs.org/api/reactivity-advanced.html#markraw).
- **The DOM exists only from `onMounted`**, and never on a server (Nuxt): `createEditor` goes there, `destroy` in `onBeforeUnmount`.
- **`createEditor` needs an id** (`mount.id` or `idPrefix`). Vue 3.5's [`useId()`](https://vuejs.org/api/composition-api-helpers.html#useid) gives ids that are the same on the server and in the browser (FR-VU8).
- **`v-model` on a component** is a `modelValue` prop plus an `update:modelValue` event ([component v-model](https://vuejs.org/guide/components/v-model.html)). When the host gives back the value the component just emitted, the component must recognise it and not call `setJSON`, which would reset the undo history and the selection (FR-VU2). [`watch`](https://vuejs.org/guide/essentials/watchers.html) on the prop is where that decision is taken.
- **The whole contract.** [ADR 0008, section 9](../decisions/0008-vue-adapter.md#9-amendment-of-2026-12-05-the-editor-components-lifecycle-contract) says what the component does at each moment (prop changes, `KeepAlive`, hot reload, errors at mount…), each case with its test: read it before writing the component.
- **Options read once.** Some `createEditor` options cannot change after creation; say so in the README (FR-VU3).

## 2. Reactive state (M3-T5: FR-VU4, FR-VU5)

Concepts: [`ref`, `computed`](https://vuejs.org/guide/essentials/reactivity-fundamentals.html), [`shallowRef` and `triggerRef`](https://vuejs.org/api/reactivity-advanced.html), [composables](https://vuejs.org/guide/reusability/composables.html) (a `useSomething()` function that owns some reactive state).

- `core`'s **`onUpdate`** (added for this, ADR 0008, section 4) is called once for each state the view takes. Copy **plain values** out of it — booleans from `editor.can(...)`, the active marks, `editor.menu.state()` — into refs; never the ProseMirror state itself.
- Every change goes through **`editor.run`** or `editor.menu`, never `view.dispatch` (a test will spy on it). During a composition `run` answers `queued`: the button must not assume `done`.
- `onUpdate` and `onMenu` are for reading. `onMenu` must not change the editor at all.

## 3. The slash menu (M3-T6: FR-VU6)

Concepts: [slots and scoped slots](https://vuejs.org/guide/components/slots.html) (in render functions: `slots.default?.(data)`), [renderless components](https://vuejs.org/guide/components/slots.html#renderless-components), [`Teleport`](https://vuejs.org/guide/built-ins/teleport.html).

- `onMenu` gives a `MenuState`; a replaceable menu is a component whose default rendering a host can replace through a slot, or a composable that returns the state and `select`.
- **Spread `MenuState.attributes` on the list and each `MenuItem.attributes` on its option, unchanged**: `core` points the editable area's `aria-controls` and `aria-activedescendant` at those ids. A menu moved elsewhere with `Teleport` keeps working as long as the ids are kept.
- Placing the menu near the caret uses `editor.view.coordsAtPos(state.from)` (reading the view is allowed, ADR 0008, section 5).
- The demo's DOM menu (`demo/organisms.ts`, `slashMenu`) and `core`'s README, *Slash menu*, show what a renderer must do.

## 4. Vue node views (M3-T7: FR-VU7)

Concepts: [`render(vnode, container)`](https://vuejs.org/api/render-function.html) (mounting a vnode into an element without a new application), [provide / inject](https://vuejs.org/guide/components/provide-inject.html), [`Teleport`](https://vuejs.org/guide/built-ins/teleport.html).

A `NodeViewFactory` returns `{ dom, contentDOM?, update?, destroy?, selectNode?, deselectNode?, stopEvent?, ignoreMutation? }` (ProseMirror's [NodeView](https://prosemirror.net/docs/ref/#view.NodeView)). Questions to settle, each one of the criteria:

1. **How the component is mounted into `dom`.** `createApp` per node view is simplest but starts a separate application: it does not see what the host provided (`inject` fails, and Nuxt plugins are missing). Mounting with `render()` while keeping the editor component's application context, or teleporting from the editor component into each node view's element, keep it. Try each in a test before choosing.
2. **`contentDOM` belongs to ProseMirror.** Vue must never render into it nor re-create it; with content, render it once and leave it alone, and render nothing around it during a composition.
3. **Re-renders are not edits.** Without `ignoreMutation`, ProseMirror reads Vue's own DOM changes as typing and redraws the node. ADR 0004's rule for the blocks' fields: `stopEvent` claims the events of the node view's own inputs, `ignoreMutation` ignores changes outside `contentDOM`.
4. **Updates and the end.** `update(node)` receives the new node (give it to the component as a prop); `destroy` must unmount it.

`@belisama/blocks`' figure node view (`packages/blocks/src/figure.ts`) is a working DOM example of points 2 and 3.

## 5. The demo page (M3-T7: FR-VU9)

The page mounts the editor through the adapter with the generic blocks and one host-defined block shown by a Vue node view. An agent sets up its HTML, its Content-Security-Policy (`script-src 'self'`, so no template compiled in the browser) and Vue's three build flags (`__VUE_OPTIONS_API__`, `__VUE_PROD_DEVTOOLS__`, `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__`) once its entry file exists.

## Asking for help

Ask an agent, at any step, to review a file, explain a Vue concept, write tests against what exists (they may fail first, to show what is missing), or measure the size. It writes nothing in `packages/vue/src/` unless you ask for it explicitly.
