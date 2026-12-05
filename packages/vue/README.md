# @belisama/vue

> **Status: pre-alpha, private.** Not published yet. Milestone M3 ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m3--specification), [ADR 0008](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md)): the editor component (M3-T4) is written; the toolbar state, the slash menu and Vue node views follow. Its first release is a later decision of the maintainer.

## Purpose

The Vue 3 adapter of the belisama editor: a component that mounts an editor of `@belisama/core` in its own element, with the document as `v-model`. It adds no editing behaviour and no styles: every change still goes through `core`, its schema and its composition guard, and the look belongs to the host.

## Install

```sh
npm install @belisama/core @belisama/vue vue
```

Not on npm yet (see the status above). `@belisama/core` and `vue` (`^3.5.0`) are peer dependencies.

## Minimal example

<!-- example-prelude
declare const article: NodeJSON
declare function saveDraft(json: NodeJSON): void
-->
```ts
import type { NodeJSON } from '@belisama/core'
import { BelisamaEditor } from '@belisama/vue'
import { createApp, defineComponent, h, ref } from 'vue'

const Page = defineComponent({
  setup() {
    const doc = ref<NodeJSON>(article)
    return () =>
      h(BelisamaEditor, {
        modelValue: doc.value,
        'onUpdate:modelValue': (value: NodeJSON) => {
          doc.value = value
          saveDraft(value)
        },
        options: { strings: { editorLabel: 'Article body' } },
      })
  },
})

createApp(Page).mount('#app')
```

In a single-file component the same reads `<BelisamaEditor v-model="doc" :options="{ strings: { editorLabel: 'Article body' } }" />`.

## How the component behaves

Its behaviour at each moment of its life is fixed by [ADR 0008, section 9](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md#9-amendment-of-2026-12-05-the-editor-components-lifecycle-contract), and each rule has a test in `test/editor.test.ts`.

- **The document.** A change made in the editor emits `update:modelValue` once, with the new JSON. A value set by the host replaces the document, without being emitted back. During an input-method composition it waits for the composition to end, then replaces what was composed meanwhile, which is not emitted; if the document then differs from the host's value (core's canonical JSON form, or a command queued after it), the component emits the document, so the host always ends with the document the writer sees. Giving back the value the component emitted, or a JSON-equal copy of the document, replaces nothing, so the undo history and the selection are kept. A document set with `editor.setJSON` directly is not emitted: prefer `v-model`.
- **Options read once.** `idPrefix`, `strings`, `extensions`, `features`, `nodeViews`, `keymap`, `headingLevels`, `linkProtocols`, `imageProtocols`, and whether `onAnnounce` is given, are read when the editor is created. To change one, give the component a new `key`: Vue then makes a new instance, which keeps the document through `v-model` but not the undo history nor the selection. `editable` follows its changes (options without it mean editable); the callbacks (`onChange`, `onUpdate`, `onSettled`, `onMenu`, `onAnnounce`) are read each time they are called.
- **`ready`.** Emitted once, with the `Editor`, when it is mounted in the browser; never on a server.
- **Errors.** An invalid `modelValue` makes `createEditor` throw a `DocumentError`, which reaches Vue's error handling (`onErrorCaptured`, `app.config.errorHandler`); `ready` is then not emitted.
- **`KeepAlive`.** The editor is kept while the component is deactivated, and its slash menu is closed.
- **Server rendering.** On a server the component renders its element with an id and no editor; the browser's hydration mounts the editor in that element, with that id as its id prefix.
- **Several Vue applications on one page.** Vue's ids are unique within one application only: give each application its own `app.config.idPrefix`, or pass `options.idPrefix`.

## API surface

| Export | Kind | Description |
|---|---|---|
| `BelisamaEditor` | component | Props: `modelValue?: NodeJSON` (the document; an empty one without it), `options?: BelisamaEditorOptions`. Events: `update:modelValue` (the new `NodeJSON`, once per change made in the editor), `ready` (the `Editor`, once mounted). Renders one `div` with an id and no Vue children: the editor owns its content. |
| `BelisamaEditorOptions` | type | `createEditor`'s `EditorOptions` without `mount` and `content`. The component gives `core` the objects themselves, also when the host keeps them in a reactive object. |

The `Editor` given by `ready` is `@belisama/core`'s: run commands with `editor.run`, read the state with `editor.can` and `editor.view.state`. Changes go through `run`, `setJSON` and the menu, never through `view.dispatch`.

## Non-goals

- No styles and no component library: the toolbar, the menu's look and the theme belong to the host (decision of 2026-11-30, 10:17).
- No editing behaviour of its own: schema, commands, paste, Markdown and the composition guard are `@belisama/core`'s.
- No network, no telemetry, no side effect on import (the network check covers this package).
- No other framework: React or Svelte adapters would need their own ADR.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
