# @belisama/core

> **Status: pre-alpha, not published.** Milestone M1 is in progress ([plan](../../docs/context/plan.md#m1--specification-approved), [ADR 0003](../../docs/decisions/0003-core-design.md)): the editor mounts, loads and saves canonical JSON, but its schema still holds only paragraphs of text. The API below changes with each M1 task.

## Purpose

`@belisama/core` will hold the base schema, commands, plugins (history, input rules, paste cleaning, headless slash menu), JSON and Markdown serialisation, HTML output and the extension API for custom blocks. It uses only the DOM, ProseMirror and its own code.

## Install

Not published yet. Once it is published:

```sh
bun add @belisama/core
```

## Minimal example

```ts
import { createEditor, DocumentError } from '@belisama/core'

const editor = createEditor({
  mount: document.querySelector<HTMLElement>('#article')!, // its id prefixes every id the editor creates
  content: savedJSON, // canonical JSON, or undefined for one empty paragraph
  strings: { editorLabel: "Corps de l'article" },
  onChange: (editor) => saveDraft(editor.getJSON()),
})

try {
  editor.setJSON(otherJSON) // replaces the document; not an undoable step
} catch (error) {
  if (error instanceof DocumentError) showError(error.message) // the editor is unchanged
}

editor.destroy() // removes what the editor added to the mount element
```

## API surface

| Export | Kind | Description |
|---|---|---|
| `createEditor(options)` | function | Mounts an editor in `options.mount` and returns an `Editor`. Throws a `DocumentError` for invalid `content` and a `ConfigurationError` when neither `idPrefix` nor the mount element's `id` is given; in both cases the DOM is untouched. |
| `EditorOptions` | type | `mount`, `content?`, `strings?`, `idPrefix?`, `onChange?` (called after each transaction that changes the document, not after `setJSON`), `onSettled?` (called with the final outcome of each change that was queued during a composition). |
| `Editor` | type | `view` (the ProseMirror view, for advanced hosts), `idPrefix`, `getJSON()` (a deep copy), `setJSON(json)` (returns an `Outcome`), `destroy()`. |
| `Outcome` | type | `'done' \| 'queued' \| 'refused'`: what a programmatic change did. `queued` means that an input-method composition is in progress: the change runs, in request order, after `compositionend`. |
| `Settled` | type | `{ name, outcome }`, given to `onSettled` when a queued change has run (`done`) or no longer applies (`refused`). |
| `NodeJSON` | type | The JSON form of a node, as `getJSON` returns it. |
| `DocumentError` | class | A document that the schema refuses, or a non-document. |
| `ConfigurationError` | class | Invalid options given to `createEditor`. |
| `Strings`, `defaultStrings` | type, constant | Every user-facing text (`editorLabel`: the editable area's accessible name), with English defaults. |
| `packageName` | constant | `'@belisama/core'`. |

belisama never changes the document during an input-method composition: invalid input is still refused at once (it throws), and valid changes wait for the composition to end.

The editable area has `role="textbox"`, `aria-multiline="true"` and the label of `strings.editorLabel` as its accessible name. Importing the package has no side effect: no global, no timer, no listener, no DOM change.

## Non-goals

- No framework: no Vue, no React. Framework code belongs in adapter packages.
- No `node:*` imports and no runtime-specific globals (`process`, `Buffer`, `Bun`).
- No network call, no telemetry, no AI client.
- No business rules: belisama provides mechanisms, and applications decide policies.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
