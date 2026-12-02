# Composition safety for a host's own changes

Writers of French, German, Japanese, Chinese or Korean, and anyone on a phone keyboard with prediction, type through an **input method**: between `compositionstart` and `compositionend` the browser owns the text being composed. Changing the document in that window — inserting a block, replacing the document, even toggling a mark — can duplicate or lose what the writer is typing. belisama never does it, and gives your application the same guarantee as long as its changes go through the editor.

## The three outcomes

Every change that goes through belisama returns an `Outcome`:

- `'done'`: applied now, as its own undo step (except `setJSON`, which replaces the document and its history);
- `'queued'`: a composition is in progress, or the changes queued during one are being replayed (a change asked from a callback meanwhile); the change runs when the composition ends, in the order it was asked, after those queued before it, and may still be refused then: `onSettled` gives the result;
- `'refused'`: it does not apply here, or its input is invalid. Nothing changed.

Invalid input is refused at once even during a composition (`setJSON` throws a `DocumentError`); only valid changes wait. `onSettled` tells you the final outcome of each queued change.

## Which path to use

<!-- example-prelude
import type { NodeJSON } from '@belisama/core'
declare const mount: HTMLElement
declare const draft: NodeJSON
declare function report(text: string): void
-->
```ts
import { createEditor, insertNode, runCommand } from '@belisama/core'

const editor = createEditor({
  mount,
  onSettled: ({ name, outcome }) => report(`${name}: ${outcome}`), // a queued change has run
})

// 1. A command of a definition, by name: the usual path, from a toolbar or a shortcut of yours.
const outcome = editor.run('setLink', 'https://example.org/')
if (outcome === 'refused') report('Select some text first.') // setLink needs a selection

// 2. Replacing the whole document (a draft restored, a version loaded).
editor.setJSON(draft) // 'done' or 'queued'; throws for an invalid document

// 3. A ProseMirror command of your own, for example after a dialog of yours closes.
runCommand(editor.view, 'insertRule', insertNode('horizontal_rule'))
```

- **Prefer `editor.run`** for anything a definition already offers. `editor.can(name, ...args)` tells a toolbar whether a button applies, without changing anything.
- **Use `runCommand(view, name, command)`** for a command that is not registered, and for every answer that arrives later — a dialog, a picker, a server response. A composition may have started while the user waited; `runCommand` queues the change, `view.dispatch` would not.
- **Node views** change the document with `context.run(name, command)`, which is the same guard.
- **Never call `editor.view.dispatch` yourself** to change the document. The view is exposed for reading (coordinates for a popup, the selection) and for advanced cases that the guard cannot know about; a dispatch bypasses the guard, the validators and the undo grouping.

## Keys and menus during a composition

While a composition is in progress, keys belong to the input method: belisama's keymap, input rules and slash menu ignore them, so Enter confirms a candidate instead of splitting a paragraph, and typing `/` in a composed word does not open the menu. Your own shortcuts should do the same: ignore a `keydown` whose `isComposing` is true, or whose `keyCode` is 229.

## Testing it

The repository tests every path above with simulated compositions (happy-dom) under Bun and Node. For your own commands, the cheapest test is the same: dispatch `compositionstart` on the editable area, run your change, check that it returned `'queued'` and that the document did not change, then dispatch `compositionend` and check the result. Real input methods remain worth a manual check (French dead keys, or a desktop IME), as belisama's own milestones do.
