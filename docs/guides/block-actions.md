# Block actions and files

`@belisama/core` lets a writer select, move, duplicate and delete **blocks** (the top-level nodes of a document) from the keyboard, a handle beside each block, or an actions menu, and takes the files dropped or pasted on the editor. As everywhere in belisama, core holds the state and the commands and draws nothing of your interface: you render the handle and the menu from the states it gives you, and you answer for the files through a port. This guide shows a host; the reference is in [core's README](../../packages/core/README.md#block-actions-belisamacoreblock-actions) and the design in [ADR 0009](../decisions/0009-block-manipulation.md). The [demo](../../demo/) is a complete host in plain DOM.

## The handle and the actions menu

`blockActionsFeature({ onHandle, onMenu })` gives two states. `onHandle` receives the block the handle stands for (the one under the pointer near the editor's inline-start edge, else the block of the selection), its box in the viewport and the handle's attributes; `null` when there is none, in read-only for example. `onMenu` receives the menu's state while it is open, and once when it closes. `blockActions(editor)` returns the controller that your handle and menu call.

<!-- example-prelude
declare const mount: HTMLElement
declare const handle: HTMLElement
declare const menu: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import {
  type BlockMenuState,
  blockActions,
  blockActionsFeature,
  type HandleState,
} from '@belisama/core/block-actions'

let index: number | undefined

function renderHandle(state: HandleState | null): void {
  handle.hidden = state === null
  if (state === null) return
  index = state.index
  // id, aria-label, draggable, aria-haspopup, aria-expanded and aria-controls.
  for (const [name, value] of Object.entries(state.attributes)) handle.setAttribute(name, value)
  // In the gutter beside the block, in page coordinates.
  handle.style.left = `${state.rect.left - handle.offsetWidth - 4 + scrollX}px`
  handle.style.top = `${state.rect.top + scrollY}px`
}

function renderMenu(state: BlockMenuState): void {
  menu.hidden = !state.open
  if (!state.open) {
    menu.replaceChildren()
    return
  }
  // role="menu", its id, and its name (aria-labelledby the handle, aria-label as a fallback).
  for (const [name, value] of Object.entries(state.attributes)) menu.setAttribute(name, value)
  const items = state.items.map((item) => {
    const element = document.createElement('div')
    // role="menuitem", id, tabindex, aria-disabled and aria-keyshortcuts.
    for (const [name, value] of Object.entries(item.attributes)) element.setAttribute(name, value)
    element.textContent = item.label
    element.addEventListener('click', () => actions.select(item.id))
    return element
  })
  menu.replaceChildren(...items)
  // onMenu runs while the view updates: move the focus after it, to the active item.
  queueMicrotask(() => menu.querySelector<HTMLElement>('[tabindex="0"]')?.focus())
}

const editor = createEditor({
  mount,
  features: [blockActionsFeature({ onHandle: renderHandle, onMenu: renderMenu })],
})
const actions = blockActions(editor)

// A click or a tap opens the menu on the handle's block: the single-pointer path.
handle.addEventListener('click', () => {
  if (actions.state().open) actions.close()
  else actions.open(index)
})
// Dragging is an enhancement: core moves the block where it is dropped.
handle.addEventListener('dragstart', (event) => actions.startDrag(event))
handle.addEventListener('dragend', () => actions.endDrag())
// Hovering or focusing the handle outlines the block it moves (class belisama-block-targeted).
handle.addEventListener('pointerenter', () => actions.preview(true))
handle.addEventListener('focus', () => actions.preview(true))
handle.addEventListener('pointerleave', () => actions.preview(false))
handle.addEventListener('blur', () => actions.preview(false))
// The menu's keys: arrows, Home, End, Enter, Space, Escape and Tab.
menu.addEventListener('keydown', (event) => {
  if (actions.keydown(event)) event.preventDefault()
})
// A press outside the menu and the handle closes it.
document.addEventListener('pointerdown', (event) => {
  const target = event.target as Node
  if (actions.state().open && !menu.contains(target) && !handle.contains(target)) actions.close()
})
```

Points to keep:

- **Size and place.** Give the handle the target size, `var(--belisama-target-size)` (44 CSS pixels by default), and room beside the blocks, such as the editor's inline-start padding, so that it never covers text nor leaves the viewport on a narrow screen. Core follows the pointer within `gutter` pixels (48 by default) of the editor's inline-start edge.
- **Pointer, touch and keyboard.** A click or a tap on the handle opens the menu: on touch screens it is the only path, since dragging needs a mouse (WCAG 2.5.7). From the keyboard, Shift+F10 or the ContextMenu key opens the menu on the caret's block. You may also leave the handle in the tab order and open the menu on Enter, Space or ArrowDown, as a menu button does.
- **Firefox** starts no drag from a `<button>`: give the handle another element with `role="button"` and `tabindex="0"`, or rely on the click.
- **Focus.** Choosing an item, Escape, Tab and `close()` give the focus back to the editor, where block mode stays on the block. After a drop from the handle, the focus stays on the handle unless you move it: the demo focuses the editor on `dragend`.
- **Your own items.** `blockActionsFeature({ items })` adds items after the default ones: `{ id, label, command, args? }`, run as `editor.run(command, ...args)`; an item whose command cannot run is shown with `aria-disabled="true"` and does nothing.

## Block mode and the keys

Escape marks the caret's block without selecting it (**block mode**): the block gets the class `belisama-block-selected`, the position is announced, and the selection stays where it was, so typing or composing never replaces the block. In block mode, Mod-Shift-ArrowUp and Mod-Shift-ArrowDown move the block, Delete and Backspace delete it; Mod-Shift-d duplicates the block at any time. Typing, Enter, the arrows, Escape, a click, a paste, a composition, a selection change made elsewhere, the editor losing the focus (except to the open actions menu) or becoming read-only end block mode; the open actions menu closes with it. Each change is one undo step and is announced through the polite live region.

The keys are the feature's keymap: your `keymap` option rebinds or frees each of them, and `keys: false` binds none while the commands stay. A menu item stops advertising a key you free or rebind (`aria-keyshortcuts`).

Escape enters or ends block mode whenever the editor is editable, so it does not reach the elements around the editor. Inside a `<dialog>` or a modal that closes on Escape, free it, `keymap: { Escape: false }`, and bind block mode elsewhere if you want it, such as `'Mod-Alt-b': 'selectBlock'`. In read-only, Escape is left alone.

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { blockActionsFeature } from '@belisama/core/block-actions'

const editor = createEditor({
  mount,
  features: [blockActionsFeature()],
  // Frees Mod-Shift-d for the host, and duplicates with Mod-Alt-d instead.
  keymap: { 'Mod-Shift-d': false, 'Mod-Alt-d': 'duplicateBlock' },
})
editor.run('moveBlockTo', 0) // the commands also run by name, from your own controls
```

Which blocks may move is your policy: `blockActionsFeature({ movable: (node) => ... })` refuses moving, duplicating and deleting a block it rejects.

## Files dropped or pasted

`filesFeature(options)` takes every drop or paste that carries files, so that a file never falls through to the browser, and gives the accepted ones to your **port**. Core shows a placeholder where the blocks will go, then inserts the blocks your port answers, as one undo step, after any composition in progress. Core never reads, fetches or stores a file.

<!-- example-prelude
declare const mount: HTMLElement
declare function send(file: File, signal: AbortSignal): Promise<{ url: string; description: string }>
declare function showProgress(name: string, preview: string): void
declare function hideProgress(name: string): void
-->
```ts
import { createEditor } from '@belisama/core'
import { filesFeature } from '@belisama/core/files'

/** Uploads a file, with a preview in the host's own progress panel, never in the document. */
async function upload(file: File, signal: AbortSignal) {
  const preview = URL.createObjectURL(file)
  showProgress(file.name, preview)
  try {
    return await send(file, signal)
  } finally {
    URL.revokeObjectURL(preview) // the host's object URL: the host revokes it
    hideProgress(file.name)
  }
}

const editor = createEditor({
  mount,
  features: [
    filesFeature({
      accept: ['image/png', 'image/jpeg', 'image/webp'],
      maxSize: 10_000_000,
      async onFiles(files, { signal }) {
        const stored = await Promise.all(files.map((file) => upload(file, signal)))
        // A figure of @belisama/blocks; its alternative text is required.
        return stored.map(({ url, description }) => ({
          type: 'figure',
          attrs: { src: url, alt: description },
        }))
      },
    }),
  ],
})
```

## Security notes

- **A file's type is untrusted.** The browser derives it from the file's name, so `accept` and `maxSize` are conveniences, not checks: check the content where you store it (your server), and never serve an uploaded file from your own origin with a type it claims. The demo decodes each picture before it answers, and drops what does not decode.
- **The port's answer is untrusted too.** Core parses each block through the schema and the node validators: an image source must pass the image allow-list (`http`, `https`, relative URLs and raster `data:` images, plus the `imageProtocols` you add), so an SVG `data:` URL or a `javascript:` address is refused and counted.
- **`blob:` previews are yours.** Core never creates an object URL. If you put a `blob:` source in the document while an upload runs, add `'blob'` to `imageProtocols`, replace the source with the stored address when the upload ends, and revoke the object URL yourself (`URL.revokeObjectURL`); a `blob:` address saved in the JSON means nothing outside the page that made it.
- **Aborts.** The `signal` aborts when the editor is destroyed or its document replaced; stop the upload then, since core drops a late answer.
- **No request from core.** Uploads and storage are the host's; core, `blocks` and `vue` make no network call.

## The selection toolbar

`selectionInfo(editor)`, from the main entry, gives what a floating toolbar shows: the selection's box, its marks and its link. Call it from `onUpdate`, and hide the toolbar on your own `focusout`; see [core's README](../../packages/core/README.md#selection-toolbar).
