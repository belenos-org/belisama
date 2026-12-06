# @belisama/vue

> **Status: pre-alpha, private.** Not published yet. Milestone M3 ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m3--specification), [ADR 0008](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md)): the editor component (M3-T4), the toolbar state (M3-T5), the slash menu (M3-T6), Vue node views and the Vue demo page (M3-T7) are written and tested end to end in Chromium (M3-T9); the suggestion and dictation controls (M5-T7) follow ADR 0008, section 13, and the block handle, actions menu and selection toolbar (M6-T18) section 14. Its first release is a later decision of the maintainer.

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

## Toolbar state and commands

`useEditorState(read)` follows the editor for Vue code outside the component: `read` runs when the editor is ready and after each of its states, and `state` holds its result. `toolbarState` is a reader for a toolbar: which of its commands can run, the marks and the link on the selection, the blocks around it, the node selected as a whole (a rule, an image) and the slash menu's state.

<!-- example-prelude
declare const article: NodeJSON
-->
```ts
import type { NodeJSON } from '@belisama/core'
import { BelisamaEditor, toolbarState, useEditorState } from '@belisama/vue'
import { defineComponent, h, ref } from 'vue'

const Page = defineComponent({
  setup() {
    const doc = ref<NodeJSON>(article)
    const toolbar = useEditorState((editor) =>
      toolbarState(editor, { bold: ['toggleStrong'], h1: ['setHeading', 1], undo: ['undo'] }),
    )
    return () => [
      h('div', { role: 'toolbar', 'aria-label': 'Formatting' }, [
        h(
          'button',
          {
            type: 'button',
            disabled: !toolbar.state.value?.can.bold,
            'aria-pressed': String(toolbar.state.value?.marks.includes('strong') ?? false),
            onClick: () => toolbar.run('toggleStrong'),
          },
          'Bold',
        ),
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(toolbar.state.value?.blocks[0]?.name === 'heading'),
            onClick: () => toolbar.run('setHeading', 1),
          },
          'Heading 1',
        ),
      ]),
      h(BelisamaEditor, {
        ...toolbar.bind,
        modelValue: doc.value,
        'onUpdate:modelValue': (value: NodeJSON) => (doc.value = value),
      }),
    ]
  },
})
```

- `state` is replaced only when the new value differs (JSON equality), so a toolbar re-renders at most once per state of the editor, and not at all when what it shows did not change.
- `read` must only read. `run` goes through `editor.run`: during an input-method composition it answers `'queued'` and the command runs when the composition ends; a button must not assume `'done'`.
- `state` holds plain values (copies), never ProseMirror objects.
- When the component unmounts, `state` and `editor` go back to `undefined` (the `destroy` event, in `bind`).
- Destroy the editor by unmounting the component, not with `editor.destroy()`: the handle learns of the end through the component's `destroy` event, so after a direct call `state` and `editor` keep the destroyed editor's values until the component unmounts (its commands then answer `'refused'`).
- One handle follows one editor: bind it to a single `BelisamaEditor`. Two editors bound to one handle would overwrite each other's state; call `useEditorState` once per editor. The same holds for `useSlashMenu`, `useSuggestions` and `useDictation`.
- `state` is compared as JSON: `read` should return JSON values. Any other object, such as a `Date`, counts as changed unless it is the same object, so a new one on each read re-renders on each state.
- `bind` holds listeners: in a render function, a listener of your own for the same event placed after `...toolbar.bind` replaces the bound one; call both, as in `onUpdate: (editor) => { toolbar.bind.onUpdate(editor); mine(editor) }`. In a template, `v-bind="toolbar.bind"` and `@update="mine"` both run.

## Slash menu

`core` keeps the slash menu's state, its keys and the editable area's ARIA attributes; the adapter renders it. `useSlashMenu()` is the menu's logic, `BelisamaSlashMenu` its default renderer, without styles: place and style it yourself, at `anchor`, the position of the `/`.

<!-- example-prelude
declare const article: NodeJSON
-->
```ts
import type { NodeJSON } from '@belisama/core'
import { BelisamaEditor, BelisamaSlashMenu, useSlashMenu } from '@belisama/vue'
import { defineComponent, h, ref, Teleport } from 'vue'

const Page = defineComponent({
  setup() {
    const doc = ref<NodeJSON>(article)
    const menu = useSlashMenu()
    return () => [
      h(BelisamaEditor, {
        ...menu.bind,
        modelValue: doc.value,
        'onUpdate:modelValue': (value: NodeJSON) => (doc.value = value),
      }),
      h(Teleport, { to: 'body' }, [
        menu.anchor.value
          ? h(
              'div',
              {
                class: 'my-menu',
                style: { position: 'fixed', left: `${menu.anchor.value.left}px`, top: `${menu.anchor.value.bottom + 4}px` },
              },
              [h(BelisamaSlashMenu, { menu }, { empty: () => h('p', 'No result') })],
            )
          : null,
      ]),
    ]
  },
})
```

- `BelisamaSlashMenu` renders, while the menu is open, a `ul` with `MenuState.attributes` and one `li` per entry with its `MenuItem.attributes`, unchanged: the editable area's `aria-controls` and `aria-activedescendant` name them, wherever they are in the page. It adds no class and no style; `core`'s stylesheet styles the classes those attributes carry.
- The arrow keys, `Enter` and `Escape` stay in the editable area, which keeps the focus; the menu follows. A click or a tap on an option chooses it through `editor.menu.select`, and its `mousedown` is prevented so that the focus does not leave the editor. The selected option is scrolled into view.
- While the menu stays open, the listbox and the options of the entries that stay listed are the same elements, so a screen reader announces the next option, not a new list.
- Slots: `option` (`{ item }`) replaces an option's content (an icon beside the label, for example), `empty` follows the empty listbox when nothing matches.
- `anchor` is measured when the editor's state changes. If the page scrolls or resizes while the menu is open, a host that places it with `position: fixed` measures again itself (or closes the menu).
- **Your own markup.** Render `menu.state` yourself, with `v-bind="menu.listProps()"` on the listbox and `v-bind="menu.optionProps(item)"` on each option, keyed by `item.id`: the attributes and the choosing stay `core`'s.
- **With a toolbar.** Both bindings are needed on one component: `h(BelisamaEditor, mergeProps(toolbar.bind, menu.bind, { … }))`, or `v-bind="mergeProps(toolbar.bind, menu.bind)"` in a template. Vue's `mergeProps` keeps both listeners of an event, where a spread keeps the last one.

## Node views

A block of your own (defined with `@belisama/core`'s `defineNode`) can be shown by a Vue component: register it with `vueNodeView` in `options.nodeViews`, by node name. The component is rendered inside the editor component, so it sees what you `provide` above it, your application's components and Vue's error handling.

<!-- example-prelude
declare const article: NodeJSON
-->
```ts
import { defineNode, type NodeJSON } from '@belisama/core'
import { BelisamaEditor, NodeViewContent, type NodeViewProps, vueNodeView } from '@belisama/vue'
import { defineComponent, h, type PropType } from 'vue'

const callout = defineNode({
  name: 'callout',
  spec: {
    group: 'block',
    content: 'inline*',
    attrs: { tone: { default: 'info' } },
    toDOM: (node) => ['div', { class: 'callout', 'data-tone': String(node.attrs.tone) }, 0],
  },
  markdown: 'fenced',
})

const Callout = defineComponent({
  props: {
    node: { type: Object as PropType<NodeViewProps['node']>, required: true },
    selected: { type: Boolean, required: true },
    setAttrs: { type: Function as PropType<NodeViewProps['setAttrs']>, required: true },
  },
  setup: (props) => () =>
    h('div', { class: ['callout', { 'is-selected': props.selected }] }, [
      h('select', {
        'aria-label': 'Tone',
        value: String(props.node.attrs.tone),
        onChange: (event: Event) => props.setAttrs({ tone: (event.target as HTMLSelectElement).value }),
      }, [h('option', { value: 'info' }, 'Info'), h('option', { value: 'warning' }, 'Warning')]),
      h(NodeViewContent, { class: 'callout-text' }), // the editable text goes here
    ]),
})

const Page = defineComponent({
  setup: () => () =>
    h(BelisamaEditor, {
      modelValue: article,
      options: { extensions: [callout], nodeViews: { callout: vueNodeView(Callout) } },
    }),
})
```

- **Props** (`NodeViewProps`): `node` (the ProseMirror node: read it, never change it), `selected` (the node is selected as a whole), `getPos()`, `run(name, command)` (a ProseMirror command, through `core`'s composition guard) and `setAttrs(attrs)` (merges attributes into the node, as one change: `'done'`, `'queued'` during a composition, `'refused'` once the node is gone or when the node's validator refuses the result, as `insertNode` does). Declare the ones you use: the component receives only those, so the others never become attributes of its element; a component that declares none receives none. A functional component without declared props receives them all, as Vue gives it every attribute. An async component (`defineAsyncComponent`) receives those its loaded component declares. Props inherited through `extends` and `mixins` count only with Vue's Options API, which is on by default: a build with `__VUE_OPTIONS_API__: false` ignores them, so declare the node view's props on the component itself there. Props from a global `app.mixin` are not seen: declare them on the component too.
- **Updates.** When the node changes, the component re-renders with the new `node`. During an input-method composition the new node waits for the composition to end (however it ends), so nothing around the text being composed changes. A re-render sets your fields' values from the node: keep a field's draft in your own state while it has the focus if the node may change meanwhile.
- **Content.** For a node with content, put `NodeViewContent` where the text goes, once and unconditionally (not behind `v-if`: hidden, it would take the text out of the editor). It is the same element for the node view's life: a re-render of your component never touches it, nor the selection. Without it, the content comes first in the node view's element.
- **Your fields.** Events in your component's `input`, `textarea`, `select`, `button` and `contenteditable` elements (outside the content) are theirs, not the editor's: Enter in a field does not split a block. Save a field's value with `setAttrs`.
- **Lifecycle.** The component mounts on the render after ProseMirror creates the node view, and unmounts on the render after ProseMirror destroys it (the node deleted, or replaced by a node of another type), or with the editor component.
- `vueNodeView(component, { as, contentAs })`: `as` is the node view's element (`div`, `span` for an inline node), `contentAs` the content's (`div`, or `span`). A node view selected as a whole has ProseMirror's `ProseMirror-selectednode` class. Plain `core` node-view factories can sit beside Vue ones in `nodeViews`.

## Suggestion and dictation controls

Two entries of their own, which the main entry never loads: `@belisama/vue/suggestions` over `core`'s `./suggestions`, and `@belisama/vue/dictation` over `core`'s `./dictation` ([ADR 0008, section 13](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md)). Give the editor `core`'s features, and spread each composable's `bind` on it:

<!-- example-prelude
import type { NodeJSON } from '@belisama/core'
declare const article: NodeJSON
declare const recogniser: { onWords(words: string): void; onPhrase(phrase: string): void }
-->
```ts
import { dictationFeature } from '@belisama/core/dictation'
import { suggestions } from '@belisama/core/suggestions'
import { BelisamaEditor } from '@belisama/vue'
import { useDictation } from '@belisama/vue/dictation'
import { useSuggestions } from '@belisama/vue/suggestions'
import { defineComponent, h, mergeProps } from 'vue'

export const ReviewPage = defineComponent({
  setup() {
    const review = useSuggestions()
    const voice = useDictation()
    // The host recognises speech; the editor only receives its text.
    recogniser.onWords = (words) => voice.interim(words)
    recogniser.onPhrase = (phrase) => voice.commit(phrase)
    const options = { features: [suggestions(), dictationFeature()] }
    return () => [
      h('div', { role: 'toolbar', 'aria-label': 'Review' }, [
        h('button', review.buttonProps('previous'), 'Previous'),
        h('button', review.buttonProps('next'), 'Next'),
        h('button', review.buttonProps('apply'), 'Apply'),
        h('button', review.buttonProps('ignore'), 'Ignore'),
        h('button', { type: 'button', onClick: () => voice.start() }, 'Dictate'),
      ]),
      h('ul', (review.state.value?.suggestions ?? []).map((row) =>
        h('li', { key: row.id }, [
          `${row.deletes} → ${row.inserts}`,
          h('button', review.buttonProps('apply', row.id), `Apply: ${row.label ?? row.deletes}`),
        ]),
      )),
      h(BelisamaEditor, mergeProps(review.bind, voice.bind, { modelValue: article, options })),
    ]
  },
})
```

**Suggestions.** `useSuggestions(options?)` returns `{ state, editor, bind, run, buttonProps }`.
- **`state`**: a read-only `shallowRef` of the review: `suggestions` (`core`'s `suggestionsOf`, in document order, each with `applicable`, whether it can be applied now), `current` (the id the actions take when given no id, else `null`) and `can` (for each action given no id, whether it would run). It is `undefined` before ready and after `destroy`, and is replaced only when it changes.
- **Compositions.** While an input method composes, the review is not read, so nothing re-renders under the input method. It is read again when the composition ends.
- **`run(action, id?)`**: `'next'`, `'previous'`, `'apply'`, `'ignore'`, `'applyAll'` or `'ignoreAll'`, through `editor.run` with `core`'s command. It returns `core`'s `Outcome`. An apply is one undo step; during a composition it is `'queued'` and runs when the composition ends.
- **`buttonProps(action, id?)`**: the props of a native `button`.
  - `aria-disabled` while the action cannot run, so that the button stays reachable by Tab and is announced as unavailable; a click then does nothing.
  - A press keeps the editor's selection.
  - After its action the focus goes back to the editor; `useSuggestions({ focusEditor: false })` keeps it on the button. A row's own button goes with its suggestion once applied or ignored: with `focusEditor: false`, put the focus somewhere yourself then.
  - Enter and Space are the button's own.
  - What is applied, ignored or reached is announced by `core`'s polite live region.
- **No keys are bound**: see `core`'s README for an opt-in keymap.
- **Who may apply a suggestion is your policy**: show the buttons, or not.

**Dictation.** `useDictation()` returns `{ active, editor, bind, start, interim, commit, cancel, stop }`.
- **`start()`** begins a dictation at the selection of that moment. A later `start` replaces it. It is `'refused'` in a read-only editor and `'queued'` during a composition, when the dictation starts once the composition ends. Without `core`'s `dictationFeature()` in the editor's features, it throws `core`'s `ConfigurationError`.
- **`interim(text)`** shows words that are not final yet, without changing the document.
- **`commit(text)`** inserts a phrase as one undo step. During a composition it is `'queued'` and inserted when the composition ends.
- **`cancel()`** hides the interim words; **`stop()`** ends the dictation.
- **`active`** says whether a dictation started by `start()` is held. It stays `true` when `core` ends the dictation by itself (see below), so keep `start()` available: it works at any time.
- **Refusals and ending.** Every call returns `core`'s `Outcome`, and is `'refused'` before ready or with no dictation. The dictation stops when the editor is destroyed, and when the component that called `useDictation` unmounts.
- **A new document.** A new `modelValue` from the host, like `setJSON`, ends `core`'s dictation, and so does another dictation started on the same editor: later calls are then `'refused'` until the next `start()`, while `active` stays `true`.
- **Speech is yours.** Audio capture and speech recognition are the host's: this package captures and sends nothing.

## Block handle, actions menu and selection toolbar

The block handle and its actions menu come from their own entry, `@belisama/vue/block-actions`, over `core`'s `./block-actions`; the selection toolbar is in the main entry, over `core`'s `selectionInfo` ([ADR 0008, section 14](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md); [ADR 0009](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0009-block-manipulation.md), sections 4 to 6). `core` keeps their state, their ARIA attributes and the block commands; the adapter renders them unchanged, forwards the menu's keys and moves the focus. The look and the placement are yours: place each from the rectangle its state gives.

<!-- example-prelude
import type { NodeJSON } from '@belisama/core'
declare const article: NodeJSON
-->
```ts
import {
  BelisamaEditor,
  BelisamaSelectionToolbar,
  type SelectionToolbarState,
  useSelectionToolbar,
} from '@belisama/vue'
import { BelisamaBlockHandle, BelisamaBlockMenu, useBlockActions } from '@belisama/vue/block-actions'
import { defineComponent, h, mergeProps } from 'vue'

export const ArticlePage = defineComponent({
  setup() {
    const actions = useBlockActions()
    const floating = useSelectionToolbar({ bold: ['toggleStrong'], italic: ['toggleEm'] })
    const options = { features: [actions.feature] }
    return () => [
      h(BelisamaEditor, mergeProps(actions.bind, floating.bind, { modelValue: article, options })),
      // Place the handle in the editor's inline-start gutter, from actions.handle.value.rect.
      h(BelisamaBlockHandle, { actions, class: 'handle' }, () => '⠿'),
      h(BelisamaBlockMenu, { actions, class: 'block-menu' }),
      // Place the toolbar over the selection, from its state's rect.
      h(BelisamaSelectionToolbar, { toolbar: floating, label: 'Selection' }, {
        default: ({ state }: { state: SelectionToolbarState<string> }) => [
          h('button', { ...floating.buttonProps('bold'),
            'aria-pressed': String(state.marks.includes('strong')) }, 'Bold'),
          h('button', { ...floating.buttonProps('italic'),
            'aria-pressed': String(state.marks.includes('em')) }, 'Italic'),
        ],
      }),
    ]
  },
})
```

**Block actions.** `useBlockActions(options?)` takes `core`'s `BlockActionsOptions` without `onHandle` and `onMenu`, and returns `{ feature, handle, menu, actions, editor, bind, handleProps, menuProps, itemProps }`.
- **`feature`** is `core`'s `blockActionsFeature`: put it in the `features` of one editor. Without it, `ready` throws `core`'s `ConfigurationError`, which says so.
- **`handle`**: a read-only `shallowRef` of `core`'s `HandleState` (the block a handle stands for: the one under the pointer, else the selection's), or `null` when there is none (read-only, no editor). It follows at the next frame.
- **`menu`**: a read-only `shallowRef` of the `BlockMenuState`, `undefined` before ready and after `destroy`. **`actions`** is `core`'s controller (`open`, `move`, `select`, `close`…), for a toolbar button that opens the menu, say.
- **`handleProps()`**: `core`'s attributes (id, name, `draggable`, `aria-haspopup`, `aria-expanded`, `aria-controls`), `role="button"` and `tabindex="0"`, for an element that is **not** a `<button>`, since Firefox starts no drag from one. A click or a tap opens the menu on its block, or closes it; Enter, Space and ArrowDown open it on its first item, ArrowUp on its last; with Ctrl, Alt or Meta they are left to the page. A drag moves the block (Ctrl, or Alt on macOS, copies it), and after a drop the focus goes back to the editor. Hovering or focusing it outlines its block.
- **`menuProps()`** and **`itemProps(item)`**: `core`'s attributes unchanged; the menu's keys go to `core` (arrows, Home, End, Enter, Space, Escape, Tab), and a click runs an item. An unavailable item stays focusable and does nothing.
- **`BelisamaBlockHandle`** renders `handleProps()` on a `div` while there is a handle, with its default slot (an icon) as content. **`BelisamaBlockMenu`** renders the open menu as a `div` of `div` items keyed by id (slot `item`, `{ item }`, for an item's content), focuses the active item after each state (also when it is rendered once the menu is open), keeps the focus in it at a press between its items, and closes at a pointer press outside it and its handle, and when it is removed from the page. Closing gives the focus back to the editor, with block mode kept on the block.
- Give each component a `class` (it goes to its root); style the items with `[role="menuitem"]`, and the targets with `core`'s `--belisama-target-size`.

**Selection toolbar.** `useSelectionToolbar(commands)` returns `{ state, editor, bind, run, buttonProps }`.
- **`state`**: a read-only `shallowRef` of `core`'s `selectionInfo` (`empty`, `from`, `to`, `rect`, `marks`, `link`) with `can`, for each key of `commands`, whether its call would run. It is `null` while the editor does not have the focus or the selection is empty, and is replaced only when it changes.
- **`buttonProps(key)`**: a native `button`'s props that run the command: `tabindex="-1"` and a press that keeps the editor's focus and selection, since the toolbar is for the pointer and touch, and the formatting toolbar and the shortcuts are the keyboard's path; `aria-disabled` while the command cannot run. `aria-pressed` is yours, from `state.marks`.
- **`BelisamaSelectionToolbar`** renders a `div` with the role `toolbar` and the name `label` while `state` is not `null`, with its buttons from the default slot (`{ state }`).

## How the component behaves

Its behaviour at each moment of its life is fixed by [ADR 0008, section 9](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0008-vue-adapter.md#9-amendment-of-2026-12-05-the-editor-components-lifecycle-contract), and each rule has a test in `test/editor.test.ts`.

- **The document.** A change made in the editor emits `update:modelValue` once, with the new JSON. A value set by the host replaces the document, without being emitted back. During an input-method composition it waits for the composition to end, then replaces what was composed meanwhile, which is not emitted; if the document then differs from the host's value (core's canonical JSON form, or a command queued after it), the component emits the document, so the host always ends with the document the writer sees. Giving back the value the component emitted, or a JSON-equal copy of the document, replaces nothing, so the undo history and the selection are kept. A document set with `editor.setJSON` directly is not emitted: prefer `v-model`.
- **Options read once.** `idPrefix`, `strings`, `extensions`, `features`, `nodeViews`, `keymap`, `headingLevels`, `linkProtocols`, `imageProtocols`, and whether `onAnnounce` is given, are read when the editor is created. To change one, give the component a new `key`: Vue then makes a new instance, which keeps the document through `v-model` but not the undo history nor the selection. `editable` follows its changes (options without it mean editable); the callbacks (`onChange`, `onUpdate`, `onSettled`, `onMenu`, `onAnnounce`) are read each time they are called.
- **`ready`.** Emitted once, with the `Editor`, when it is mounted in the browser; never on a server.
- **`update`.** Emitted with the `Editor` once for each state its view takes (`core`'s `onUpdate`), after `options.onUpdate`.
- **`menu`.** Emitted with the slash menu's `MenuState` each time it changes (`core`'s `onMenu`), after `options.onMenu`.
- **`destroy`.** Emitted once, just before the component destroys its editor, when it unmounts.
- **Errors.** An invalid `modelValue` makes `createEditor` throw a `DocumentError`, which reaches Vue's error handling (`onErrorCaptured`, `app.config.errorHandler`); `ready` is then not emitted.
- **`KeepAlive`.** The editor is kept while the component is deactivated, and its slash menu is closed.
- **Server rendering.** On a server the component renders its element with an id and no editor; the browser's hydration mounts the editor in that element, with that id as its id prefix.
- **Several Vue applications on one page.** Vue's ids are unique within one application only: give each application its own `app.config.idPrefix`, or pass `options.idPrefix`.

## API surface

| Export | Kind | Description |
|---|---|---|
| `BelisamaEditor` | component | Props: `modelValue?: NodeJSON` (the document; an empty one without it), `options?: BelisamaEditorOptions`. Events: `update:modelValue` (the new `NodeJSON`, once per change made in the editor), `ready` (the `Editor`, once mounted), `update` (the `Editor`, once per state), `menu` (the `MenuState`, at each change), `destroy` (once, before the editor is destroyed). Renders one `div` with an id (the host's `id` if given, else one from `useId`) and the host's other attributes, and no Vue children: the editor owns its content (Vue node views are rendered into their own elements). |
| `BelisamaEditorOptions` | type | `createEditor`'s `EditorOptions` without `mount` and `content`, whose `nodeViews` also take `VueNodeView`s. The component gives `core` the objects themselves, also when the host keeps them in a reactive object. |
| `useEditorState(read)` | composable | Returns `{ state, editor, bind, run }`: `state` is a read-only `shallowRef` of `read(editor)` (`undefined` until ready and after `destroy`), `editor` a read-only `shallowRef` of the `Editor`, `bind` the `onReady`, `onUpdate` and `onDestroy` listeners to spread on `BelisamaEditor`, `run(name, ...args)` runs a command (`'refused'` before ready). |
| `toolbarState(editor, commands)` | function | `{ can, marks, link, blocks, selected, menu }` for the calls named by `commands` (`Record<string, CommandCall>`). |
| `useSlashMenu()` | composable | Returns `{ state, anchor, editor, bind, select, listProps, optionProps }`: `state` a read-only `shallowRef` of the `MenuState` (`undefined` until ready and after `destroy`), `anchor` one of `{ left, right, top, bottom }` (the `/` in viewport coordinates, `null` while closed), `bind` the `onReady`, `onMenu`, `onUpdate` and `onDestroy` listeners, `select(id)` (`editor.menu.select`, `'refused'` before ready), `listProps()` and `optionProps(item)` for markup of your own. |
| `BelisamaSlashMenu` | component | Prop: `menu` (a `useSlashMenu` handle). Slots: `option` (`{ item }`), `empty`. Renders nothing while the menu is closed. |
| `vueNodeView(component, options?)` | function | A `VueNodeView` for `options.nodeViews`: the component receives `NodeViewProps`. |
| `NodeViewContent` | component | Where a node view's component puts the node's content. |
| `useSelectionToolbar(commands)` | composable | Returns `{ state, editor, bind, run, buttonProps }` (section above). |
| `BelisamaSelectionToolbar` | component | Props: `toolbar` (a `useSelectionToolbar` handle), `label`. Default slot: `{ state }`. Renders nothing without a selection to act on. |
| `useBlockActions(options?)` | composable, `@belisama/vue/block-actions` | Returns `{ feature, handle, menu, actions, editor, bind, handleProps, menuProps, itemProps }` (section above). |
| `BelisamaBlockHandle`, `BelisamaBlockMenu` | components, `@belisama/vue/block-actions` | Prop: `actions` (a `useBlockActions` handle). Slots: `default` for the handle, `item` (`{ item }`) for the menu. Render nothing without a handle or while the menu is closed. |
| `useSuggestions(options?)` | composable, `@belisama/vue/suggestions` | Returns `{ state, editor, bind, run, buttonProps }` (section above). |
| `useDictation()` | composable, `@belisama/vue/dictation` | Returns `{ active, editor, bind, start, interim, commit, cancel, stop }` (section above). |
| `SuggestionAction`, `SuggestionReview`, `SuggestionRow`, `SuggestionsOptions`, `SuggestionButtonProps`, `SuggestionsHandle`; `DictationHandle`, `DictationBinding`; `BlockActionsHandle`, `BlockActionsBinding`, `UseBlockActionsOptions` | type | The types of the three entries. |
| `CommandCall`, `ToolbarState`, `BlockState`, `EditorBinding`, `EditorStateHandle`, `SelectionToolbarHandle`, `SelectionToolbarState`, `SlashMenuHandle`, `SlashMenuBinding`, `MenuAnchor`, `NodeViewProps`, `VueNodeView`, `VueNodeViewOptions` | type | The types above. |

The `Editor` given by `ready` is `@belisama/core`'s: run commands with `editor.run`, read the state with `editor.can` and `editor.view.state`. Changes go through `run`, `setJSON` and the menu, never through `view.dispatch`.

## Non-goals

- No styles and no component library: the toolbar, the menu's look and the theme belong to the host (decision of 2026-11-30, 10:17).
- No editing behaviour of its own: schema, commands, paste, Markdown and the composition guard are `@belisama/core`'s.
- No network, no telemetry, no side effect on import (the network check covers this package).
- No other framework: React or Svelte adapters would need their own ADR.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
