# @belisama/core

> **Status: pre-alpha, not published.** Milestone M1 is in progress ([plan](../../docs/context/plan.md#m1--specification-approved), [ADR 0003](../../docs/decisions/0003-core-design.md)): the editor mounts, loads and saves canonical JSON and accepts node and mark definitions, but its built-in schema still holds only paragraphs of text. The API below changes with each M1 task.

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

A block of your own, defined with the public API only:

```ts
import { createEditor, defineNode, insertNode } from '@belisama/core'

const note = defineNode({
  name: 'note',
  spec: {
    group: 'block',
    atom: true,
    attrs: { text: { default: '' } },
    parseDOM: [{ tag: 'aside.note', getAttrs: (dom) => ({ text: dom.textContent ?? '' }) }],
    toDOM: (node) => ['aside', { class: 'note' }, node.attrs.text], // array form only
  },
  markdown: 'fenced', // written as a ```belisama:note fence holding the node's JSON
  validate: ({ text }) => (typeof text === 'string' && text !== '' ? null : 'text is empty'),
  commands: { insertNote: (text: string) => insertNode('note', { text }) },
})

const editor = createEditor({ mount, extensions: [note] })
editor.run('insertNote', 'Remember') // 'done', 'queued' or 'refused'
```

## API surface

| Export | Kind | Description |
|---|---|---|
| `createEditor(options)` | function | Mounts an editor in `options.mount` and returns an `Editor`. Throws a `DocumentError` for invalid `content` and a `ConfigurationError` when neither `idPrefix` nor the mount element's `id` is given; in both cases the DOM is untouched. |
| `EditorOptions` | type | `mount`, `content?`, `strings?`, `idPrefix?`, `extensions?` (node and mark definitions added after the built-ins, in order), `nodeViews?` (node views that replace the definitions' own, by node name), `onChange?` (called after each transaction that changes the document, not after `setJSON`), `onSettled?` (called with the final outcome of each change that was queued during a composition). |
| `Editor` | type | `view` (the ProseMirror view, for advanced hosts), `idPrefix`, `getJSON()` (a deep copy), `setJSON(json)` (returns an `Outcome`), `run(name, ...args)` (runs a definition's command: `refused` at once when it does not apply, `queued` during a composition; throws a `ConfigurationError` for an unknown name), `destroy()`. |
| `Outcome` | type | `'done' \| 'queued' \| 'refused'`: what a programmatic change did. `queued` means that an input-method composition is in progress: the change runs, in request order, after `compositionend`. |
| `Settled` | type | `{ name, outcome }`, given to `onSettled` when a queued change has run (`done`) or no longer applies (`refused`). |
| `NodeJSON` | type | The JSON form of a node, as `getJSON` returns it. |
| `defineNode(definition)`, `defineMark(definition)` | function | Return a frozen `NodeDefinition` or `MarkDefinition`: `name`, `spec` (a ProseMirror `NodeSpec` or `MarkSpec`), `markdown` (mandatory), `validate?`, `commands?`, and for nodes `nodeView?`. |
| `NodeDefinition`, `MarkDefinition`, `Definition` | type | What `defineNode` and `defineMark` return. `spec.toDOM` must return the array form (`['tag', attributes?, ...children]`), with no DOM node, no `style`, no `on*` handler and no namespaced tag or attribute, so that the same definition can render on a server. |
| `MarkdownMapping`, `CustomMarkdown` | type | `'fenced'` (block nodes only), `{ loss: 'text' }` (marks and inline nodes only: export keeps the text) or a custom mapping (`parse`, `serialize`; exact types come with the Markdown entry). |
| `Validator`, `Attrs` | type | `(attrs) => string \| null`: `null` when valid, else a short reason. A document that fails a validator is refused whole; a command that would create such a node is refused. |
| `CommandFactory` | type | `(...args) => Command`: makes a ProseMirror command from the arguments of `editor.run`. |
| `insertNode(name, attrs?)` | function | A command that inserts a node at the selection; refused when the attributes fail the node's validator or a required attribute is missing. |
| `NodeViewFactory`, `NodeViewContext` | type | A node view in plain DOM. The context holds `node`, `getPos()`, `view`, `strings` and `idPrefix`. |
| `DocumentError` | class | A document that the schema or a validator refuses, or a non-document. The message names the node or mark. |
| `ConfigurationError` | class | Invalid options or definitions given to `createEditor`, named in the message: an invalid or duplicate name, the name of a built-in (`doc`, `paragraph`, `text`), a missing or unfitting Markdown mapping, a command declared twice, a node view for an unknown node, a specification ProseMirror refuses, or a `toDOM` result outside the array form. It is thrown before the DOM is touched. A definition whose attributes do not all have defaults has its `toDOM` checked on the first node loaded or inserted instead. |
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
