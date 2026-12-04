# @belisama/core

> **Status: pre-alpha, `0.x`.** Every minor version may break the API until `1.0`; see [CHANGELOG.md](https://github.com/belenos-org/belisama/blob/main/packages/core/CHANGELOG.md). Milestone M1: automated part done ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m1--specification-approved), [ADR 0003](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0003-core-design.md), [M1 report](https://github.com/belenos-org/belisama/blob/main/docs/reports/m1-report.md)); its exit waits for the maintainer's manual checks and acceptance (M1-T13). Milestone M5 ([ADR 0005](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0005-suggestions-dictation-ai.md), [M5 report](https://github.com/belenos-org/belisama/blob/main/docs/reports/m5-report.md)): the entries `./suggestions` and `./dictation` are written and tested, after the `0.1.0` tag, so they come with the next minor version; the agent's part is done, and M5's exit waits for an independent judge, the maintainer's manual check MC-4 and his acceptance. Milestone M6 ([ADR 0009](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0009-block-manipulation.md), [guide](https://github.com/belenos-org/belisama/blob/main/docs/guides/block-actions.md)): lot 1 (read-only mode, placeholder, `countText`, `outline`, `parseHTML`, the host keymap) is closed; lot 2's entries `./block-actions` and `./files` and the main entry's `selectionInfo` are written, tested and shown in the demo, and come with the next minor version; the lot waits for an independent judge and the maintainer's manual check MC-7. Lot 3 ([ADR 0010](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0010-new-blocks.md), [guide](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md)): the task state on list items, the entries `./tasks` and `./tables` (schema, Markdown, HTML, paste and editing), and the main entry's mechanisms (`isBlockMode`, `SlashEntry.when`, a definition's `check`, `CustomMarkdown.enable`, code textblocks) are written, tested and shown in the demo with the code block of `@belisama/blocks`, and come with the next minor version; the lot waits for an independent judge and the maintainer's manual check MC-8. The editor mounts, loads and saves canonical JSON and accepts node and mark definitions; its base schema has headings, quotes, lists, rules, hard breaks, strong, emphasis, inline code and links, with commands, a keymap, input rules, history, cleaned paste, a headless slash menu, a stylesheet, and separate Markdown and HTML entries.

## Purpose

`@belisama/core` holds the base schema, commands, plugins (history, input rules, paste cleaning, headless slash menu), JSON and Markdown serialisation, HTML output and the extension API for custom blocks, with task items on its lists; separate entries add suggestions, dictation, block actions, files, task editing (`./tasks`) and GFM tables (`./tables`). It uses only the DOM, ProseMirror and its own code.

## Install

```sh
npm install @belisama/core
```

Its ProseMirror modules are declared as caret ranges, so a host that also imports `prosemirror-*` shares one copy of each with the editor.

## Minimal example

<!-- example-prelude
import type { NodeJSON } from '@belisama/core'
declare const savedJSON: NodeJSON
declare const otherJSON: NodeJSON
declare const mount: HTMLElement
declare function saveDraft(document: NodeJSON): void
declare function showError(message: string): void
-->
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
| `EditorOptions` | type | `mount`, `content?`, `editable?` (whether the writer may change the document, `true` by default; see [Read-only](#read-only)), `strings?`, `idPrefix?`, `headingLevels?` (allowed heading levels, strictly increasing from 1 to 6; default `[1, 2, 3]`), `linkProtocols?` (schemes links may use besides `http`, `https` and `mailto`, such as `['tel']`; `javascript`, `vbscript`, `data` and `file` are refused with a `ConfigurationError`), `imageProtocols?` (schemes images may use besides `http`, `https`, relative URLs and raster `data:` images, such as `['blob']`; the same four are refused), see [Images](#images), `extensions?` (node and mark definitions added after the built-ins, in order), `nodeViews?` (node views that replace the definitions' own, by node name), `onChange?` (called after each transaction that changes the document, not after `setJSON`), `onUpdate?` (called once for each state the view takes: after each dispatched transaction, selection moves and plugin state included, after `onChange`, and after `setJSON` sets its document, an open slash menu's closing being reported first; not for the initial state nor after `destroy`; for reading the state, as an adapter's toolbar does; a change requested from it is guarded like any other and reported by a nested call), `onSettled?` (called with the final outcome of each change that was queued), `onMenu?` (called with the slash menu's `MenuState` each time it changes, for the renderer; it runs while the view updates and must not change the editor), `onAnnounce?` (announces a text politely; without it, the editor creates its own visually hidden live region after the editable area and removes it on `destroy`), `keymap?` (the host's keys, see [Host keymap](#host-keymap)), `features?` (the `Feature`s of entry points such as [`suggestions()`](#suggestions-belisamacoresuggestions) and [`dictationFeature()`](#dictation-belisamacoredictation) and [`blockActionsFeature()`](#block-actions-belisamacoreblock-actions) and [`filesFeature()`](#files-dropped-or-pasted-belisamacorefiles), in order). |
| `Editor` | type | `view` (the ProseMirror view, for advanced hosts), `idPrefix`, `getJSON()` (a deep copy), `setJSON(json)` (returns an `Outcome`), `setEditable(editable)` (makes the document editable or read-only, see [Read-only](#read-only); returns an `Outcome`, `queued` during a composition; throws a `ConfigurationError` for a value that is not a boolean), `focusHeading(pos)` (moves the caret to the start of the heading at `pos`, focuses the editor and announces it, see [Outline](#outline)), `run(name, ...args)` (runs a definition's command: `refused` at once when it does not apply, `queued` during a composition; throws a `ConfigurationError` for an unknown name), `can(name, ...args)` (whether `run` would apply now, without changing anything: the enabled state of a toolbar button), `menu` (the [slash menu](#slash-menu): `state()`, `select(id)`, `close()`), `destroy()` (afterwards `run`, `setJSON`, `setEditable` and `menu.select` return `refused`, `can` returns `false`, a transaction dispatched to the view is ignored, and `onChange` and `onUpdate` are no longer called; an unknown command name still throws a `ConfigurationError`). |
| `KeyBinding` | type | What the `keymap` option binds a key to: a command name (`'toggleEm'`), a name with its arguments (`['setHeading', 2]`), or `false`. |
| `Outcome` | type | `'done' \| 'queued' \| 'refused'`: what a programmatic change did. `queued` means that an input-method composition is in progress, or that changes queued during one are being replayed (a change the host asks for from a callback meanwhile): the change runs, in request order, after `compositionend` and after the changes queued before it. |
| `Settled` | type | `{ name, outcome }`, given to `onSettled` when a queued change has run (`done`) or no longer applies (`refused`). A queued change that throws is settled `refused` and the queue goes on; the first error (of a change or of `onSettled`) is then thrown on its own, in a microtask, never into an unrelated call. |
| `NodeJSON` | type | The JSON form of a node, as `getJSON` returns it: ProseMirror's JSON form, except that a plain list item's `checked: null` is omitted (with `attrs` when it becomes empty), so that documents without tasks keep the JSON they had; readers fill the default. It is the only attribute omitted. |
| `parseHTML(editor, html)` | function | The document that `html` gives in the editor's schema, as canonical JSON for `setJSON`, through the [paste](#paste) cleaning; never throws for markup; throws a `DocumentError` for a value that is not a string. See [HTML import](#html-import). |
| `outline(state)`, `OutlineEntry` | function, type | The headings of a ProseMirror state, such as `editor.view.state`, in document order, nested ones included: `{ level, text, pos }`; see [Outline](#outline). |
| `countText(doc)`, `TextCount` | function, type | The words and characters of a ProseMirror document, such as `editor.view.state.doc`: `{ words, characters }`, the same in every runtime; see [Counts](#counts). |
| `isBlockMode(state)` | function | Whether [block mode](#block-mode-and-keys) of `./block-actions` is on in a ProseMirror state, such as `editor.view.state`; always `false` without `blockActionsFeature()`. For a feature's keys that leave Tab to the browser in block mode, as core's do. |
| `selectionInfo(editor)`, `SelectionInfo`, `SelectionRect` | function, type | The state of a selection toolbar, read without dispatching (also during a composition): `{ empty, from, to, rect, marks, link }`; see [Selection toolbar](#selection-toolbar). |
| `defineNode(definition)`, `defineMark(definition)` | function | Return a frozen `NodeDefinition` or `MarkDefinition`: `name`, `spec` (a ProseMirror `NodeSpec` or `MarkSpec`), `markdown` (mandatory), `validate?`, `commands?`, `keymap?` (when several definitions bind a key, their commands are tried in registration order), `inputRules?` (made from the editor's node or mark type), and for nodes `nodeView?`, `slash?` (slash-menu entries, see `SlashEntry`), `resources?` (node attributes that hold a URL: `'image'` or `'link'`, see [Images](#images)) and `check?(node)` (checks the whole node, content included, wherever attributes are validated: `false` or a throw refuses it as a failed validator does, on load, `setJSON`, insertion, `nodeRefusal` and suggestion payloads; paste, HTML and Markdown import keep its text; a check that is not a function, or a check on a mark, is a `ConfigurationError`). |
| `SlashEntry` | type | `id` (letters, digits, `-` and `_`, unique in the editor), `label` (a literal, or a function of the `Strings`), `keywords?` (also matched by the query), `icon?` (an id the renderer interprets), `command` (a ProseMirror command, run once `/query` is removed), `when?(state)` (whether the entry is listed, on the state where the menu opens; see [Slash menu](#slash-menu)). |
| `MenuState`, `MenuItem` | type | The slash menu's state: `open`, `query`, `from` (the position of `/`, to place the listbox), `items` (each with `id`, `label`, `icon`, `active` and the option's `attributes`: `id`, `class`, `role`, `aria-selected`) and the listbox's `attributes` (`id`, `class`, `role`, `aria-label`). |
| `baseDefinitions(options?)`, `SchemaOptions` | function, type | The built-in definitions for the schema options (`headingLevels`, `linkProtocols`, `imageProtocols`), as `createEditor` registers them before the extensions. Throws a `ConfigurationError` for invalid options. |
| `NodeDefinition`, `MarkDefinition`, `Definition` | type | What `defineNode` and `defineMark` return, frozen deeply. `spec.toDOM` must return the array form (`['tag', attributes?, ...children]`), with no DOM node, no `style` attribute, no `on*` handler, no namespaced tag or attribute, no element that runs code, styles or loads resources (`script`, `style`, `iframe`, `frame`, `frameset`, `object`, `embed`, `applet`, `link`, `meta`, `base`), no element whose content a browser reads as raw text (`textarea`, `title`, `noscript`, `xmp`, `noembed`, `noframes`, `plaintext`, `template`), where an attribute value could close it, no foreign content (`svg`, `math`, `animate`, `set`) and no resource attribute (`src`, `srcset`, `srcdoc`, `poster`, `action`, `formaction`, `background`, `data`, `ping`), so that the same definition can render on a server. Every render is checked. |
| `MarkdownMapping`, `CustomMarkdown` | type | `'fenced'` (block nodes only), `{ loss: 'text' }` (marks and inline nodes only: export keeps the text), `{ commonmark: name }` (one of prosemirror-markdown's default CommonMark mappings: `paragraph`, `heading`, `blockquote`, `bullet_list`, `ordered_list`, `list_item`, `horizontal_rule`, `hard_break` for nodes; `em`, `strong`, `link`, `code` for marks) or a custom mapping (`parse`: prosemirror-markdown parse specifications by token name; `serialize`: its node or mark writer; typed loosely so that the main entry needs no Markdown type). A custom mapping may add `rewrite(tokens, { schema })`, which rewrites markdown-it's block tokens before they are parsed (plain token objects are fine); rewrites run in registration order, before core turns the remaining images into their description. It may add `enable`, a list of the GFM rules `'table'` and `'strikethrough'` that markdown-it should run for the editor's codec; any other value is a `ConfigurationError`. |
| `MarkdownWriterState` | type | What a custom node writer may use of prosemirror-markdown's serializer state, for an entry that may not import prosemirror-markdown: `out` (the Markdown written so far, which the writer may read back and shorten), `write(text?)`, `ensureNewLine()`, `closeBlock(node)` and `renderInline(node, fromBlockStart?)`. A node writer is called as `serialize(state, node, parent, index)`. |
| `Validator`, `Attrs` | type | `(attrs) => string \| null`: `null` when valid, else a short reason. A document that fails a validator is refused whole; a command that would create such a node is refused. |
| `CommandFactory` | type | `(...args) => Command`: makes a ProseMirror command from the arguments of `editor.run`. |
| `insertNode(name, attrs?)` | function | A command that inserts a node at the selection; refused when a required attribute is missing or when the node, or the content it is filled with, fails a validator. From inside an isolating textblock (a caption), the node goes after it, or after the nearest ancestor that can be followed by it. |
| `insertBlock(build, caret?)` | function | A command that inserts the node `build(schema)` makes at the selection, as `insertNode` does; refused when `build` returns `null` or `nodeRefusal` refuses the node. `caret` is `'after'` (the default) or `'inside'`, for the first text position of the new node. A selected node is never replaced: the new one goes after it; a text range or the whole document selected is replaced, as typing would replace it. Inside an isolating node that cannot hold the new one (a caption, a quote's body), the node goes after the outermost isolating node it would split, which stays whole. For blocks whose nodes need more than attributes, such as a caption. |
| `nodeRefusal(node)` | function | Why `setJSON` would refuse a ProseMirror node: its content breaks the schema, or it or a node inside it fails a resource check, a validator or its definition's `check` (`'name: reason'`); `null` when valid. For blocks and hosts that build nodes themselves. |
| `Feature`, `FeatureContext` | type | What an entry point adds to an editor: `name`, `plugins?(context)` (ProseMirror plugins, made once at creation and kept by `setJSON`; the context holds `schema`, `strings`, `idPrefix`, `announce(text)`, the editor's `run(name, ...args)` and `can(name, ...args)`, for a feature that runs commands by name, and `hostKey(key)`, whether the host's `keymap` binds or frees a key, so that a feature does not advertise a key it no longer has), `commands?` (run by `editor.run` and `editor.can`; a name already taken is a `ConfigurationError` naming the feature), `keymap?` (keys bound to ProseMirror `Command`s, which the host's `keymap` rebinds or frees, see [Host keymap](#host-keymap)) and `onQueued?(name, args, state)` (called when `editor.run` queues one of these commands during a composition, so that the feature can report that it waits). |
| `NodeViewFactory`, `NodeViewContext` | type | A node view in plain DOM. The context holds `node`, `getPos()`, `view`, `strings`, `idPrefix` and `run(name, command)`, which changes the document as `runCommand` does. |
| `runCommand(view, name, command)` | function | Runs a ProseMirror command through the composition guard of the editor that owns `view`, for ports that answer later (an image picker) and node views: `done` as its own undo step, `queued` during a composition (then `onSettled` with `name`), `refused` when it does not apply or when no live belisama editor owns the view. |
| `ImageChoice`, `ImagePicker`, `EmbedChoice`, `EmbedPicker`, `EmbedPolicy` | type | The ports that `@belisama/blocks` takes from the host (types only): an image (`src`, `alt`, and optional `caption`, `credit`, `width`, `height`), a picker of one or several images (an empty list when cancelled), a page to embed (`url`, `title?`), its picker (`null` when cancelled), and a policy that gives, for a checked address, an element the host created, with an optional `destroy`. |
| `DocumentError` | class | A document that the schema or a validator refuses, or a non-document. The message names the node or mark. |
| `ConfigurationError` | class | Invalid options or definitions given to `createEditor`, named in the message: an invalid or duplicate name, a reserved name (`doc`, `text` and every built-in definition's name), a definition not made by `defineNode` or `defineMark`, a missing or unfitting Markdown mapping, a command declared twice, a `keymap` entry with an unknown command name, key name or kind of binding, a feature's `keymap` entry with a key name prosemirror-keymap refuses or a value that is not a command, an `editable` option that is not a boolean, a malformed or duplicate slash entry, a slash entry on a mark, a label that fails or gives no text, a string of the wrong kind (a text where a function is expected, or the reverse), a node view for an unknown node, a specification ProseMirror refuses, or a `toDOM` result outside the restriction above, checked on a sample with default attributes. It is thrown before the DOM is touched. Every later render is checked too: loading or inserting such a node is refused before any change, and any other path throws the error when the node is rendered. |
| `Strings`, `defaultStrings` | type, constant | Every user-facing text, with English defaults: `editorLabel` (the editable area's accessible name), `placeholder` (see [Placeholder](#placeholder); empty by default), `headingFocused(level, text)` (announced by `focusHeading`), `menuLabel` (the listbox's name), `menuOpened(count)`, `menuResults(count)`, `menuClosed` (announcements; texts with a number are functions, for plural forms), the labels of the built-in slash entries: `slashParagraph`, `slashHeading(level)`, `slashBlockquote`, `slashBulletList`, `slashOrderedList`, `slashHorizontalRule`, and the announcements of [suggestions](#suggestions-belisamacoresuggestions): `suggestionEntered(suggestion)` (a `SuggestionText`), `suggestionsApplied(count)`, `suggestionsIgnored(count)`, `suggestionsStale(count)`, and those of the [block commands](#block-actions-belisamacoreblock-actions): `blockMoved(position, count)`, `blockNotMoved(direction)`, `blockProtected()` ("This block cannot be changed", for a block key on a block `movable` rejects), `blockDuplicated(position, count)`, `blockDeleted(count)`, `blockSelected(position, count)`, `blockReleased()`, the name of a [block handle](#block-handle-drag-and-drop): `blockHandle(position, count)`, the [block actions menu](#actions-menu)'s name `blockActionsLabel(position, count)` and item labels `blockMoveUp`, `blockMoveDown`, `blockDuplicate`, `blockDelete`, `blockSelect`, and the texts of [files](#files-dropped-or-pasted-belisamacorefiles): `filesPending(count)` (the placeholder, also announced), `filesInserted(count)` (blocks inserted) and `filesRefused(count)` (files or blocks refused). |
| `SuggestionText` | type | What `strings.suggestionEntered` receives: `label` (or `''`), `deletes` and `inserts` (texts cut to 80 characters, either possibly `''`) and `stale`. |
| `packageName` | constant | `'@belisama/core'`. |

## Base schema

Nodes: `doc`, `paragraph`, `heading` (attribute `level`, from `headingLevels`), `blockquote`, `bullet_list`, `ordered_list` (attribute `order`, a whole number from 0), `list_item` (a paragraph, then blocks; attribute `checked`: `null` for a plain item, `true` or `false` for a task, see [Task items](#task-items)), `horizontal_rule`, `hard_break`, `text`. Marks, from outermost to innermost: `link` (attributes `href`, `title`), `em`, `strong`, `code`. A gap cursor lets the caret stand next to atomic blocks.

A link's `href` must be `http:`, `https:`, `mailto:` or a relative URL, without control characters or surrounding white space; JSON that breaks this is refused, and so is an address containing U+FFFD or whose percent-decoded scheme would be refused (markdown-it encodes a tab inside `java\tscript:` as `%09`); the rest of the address may hold encoded spaces or line breaks, such as `mailto:a@example.org?body=one%0Atwo`. Protocol-relative addresses (`//host/path`) count as relative: they open in the page's own scheme. The same check applies to `setLink`, paste and JSON load, with the schemes of `linkProtocols` added. A pasted heading level outside `headingLevels` becomes the nearest allowed level that is not shallower, else the deepest.

### Task items

A list item whose `checked` is a boolean is a task. It renders `<li data-checked="true|false">` holding a native, disabled checkbox (`<span contenteditable="false" class="belisama-task"><input type="checkbox" disabled checked?></span>`) and its content in a `<div>`, in the editor and in [`./html`](#html-for-the-server-belisamacorehtml) output, so that screen readers get the state, and a name taken from the item's first paragraph; a plain item renders `<li>` as before. Pasted or imported HTML gives a task from `li[data-checked]` or from an `li` whose first element is a checkbox, as GitHub writes it (`<li class="task-list-item"><input type="checkbox" checked> done</li>`); the checkbox itself never enters the document. Any value of `checked` other than `null`, `true` or `false` is refused in JSON. Enter splits a task into an unchecked task and a plain item into a plain item; nesting and lifting keep the state. In mixed lists, plain items and tasks sit side by side. A plain item's `checked: null` is omitted from canonical JSON (see `NodeJSON`). The main entry does not toggle tasks: [`@belisama/core/tasks`](#tasks-belisamacoretasks) does. In Markdown a task is `* [ ] a` or `1. [x] b` (see [Markdown](#markdown-belisamacoremarkdown)).

### Commands

Run with `editor.run(name, ...args)`. Each returns `done`, `queued` or `refused` (it does not apply here, or its argument is invalid), and is one undo step.

| Command | Effect |
|---|---|
| `toggleStrong`, `toggleEm`, `toggleCode` | Toggle the mark on the selection. |
| `setParagraph` | Turn the selected blocks into paragraphs. |
| `setHeading(level)` | Turn the selected blocks into headings of an allowed `level`. |
| `toggleBlockquote` | Wrap the selection in a quote, or lift it out of its closest quote. |
| `toggleBulletList`, `toggleOrderedList` | Wrap in that list, lift out of it, or turn the other kind of list into it. |
| `sinkListItem`, `liftListItem` | Nest the list item under the previous one, or lift it one level. |
| `insertHorizontalRule` | Insert a rule at the selection. |
| `insertHardBreak` | Insert a line break inside the text block. |
| `setLink(href, title?)` | Link the selected text, replacing any link it had. Refused without a selection, for a disallowed address or a title that is not a string. |
| `unsetLink` | Remove the links from the selected text; refused when it holds none. |
| `undo`, `redo` | Walk the history. Loading a document with `setJSON` is not a step: it starts a new history. |

### Keymap

`Mod` is `Cmd` on macOS and `Ctrl` elsewhere.

| Keys | Command |
|---|---|
| `Mod-b` | `toggleStrong` |
| `Mod-i` | `toggleEm` |
| `Mod-e` | `toggleCode` |
| `Mod-Alt-0` | `setParagraph` |
| `Mod-Alt-1` to `Mod-Alt-6` | `setHeading(level)`, for the allowed levels only |
| `Mod-Shift-8` | `toggleBulletList` |
| `Mod-Shift-7` | `toggleOrderedList` |
| `Mod-Shift-b` | `toggleBlockquote` |
| `Shift-Enter`, `Mod-Enter` | `insertHardBreak`, except in a code textblock (see below); with [`./tasks`](#tasks-belisamacoretasks), `Mod-Enter` in a task toggles it |
| `Enter` | In a list item: split it. Elsewhere: ProseMirror's base behaviour (split the block). In an isolating textblock, such as a figure's caption, neither runs: the block's own keys do. |
| `Tab`, `Shift-Tab` | In a list item: `sinkListItem`, `liftListItem`. Elsewhere, and in an isolating textblock, they are left to the browser, so focus can leave the editor or reach a block's fields. In [block mode](#block-mode-and-keys) they are always left to the browser, unless the host's keymap binds them. |
| `Mod-z` | `undo` |
| `Shift-Mod-z`, `Mod-y` | `redo` |
| `Backspace` | Right after an input rule: undo the rule and keep the typed text. |

Keys that belong to an input-method composition (`isComposing`, or key code 229) are left to the input method: no binding runs.

**Code textblocks and isolating nodes** (ADR 0010, section 2). In a textblock whose spec has `code: true`, such as a code block a host or `@belisama/blocks` defines, `insertHardBreak` is refused (`Shift-Enter` and `Mod-Enter` never split it; `Mod-Enter` then runs ProseMirror's `exitCode`), and the list keys and commands (`Enter`'s split, `Tab`, `Shift-Tab`, `sinkListItem`, `liftListItem`, `toggleBulletList`, `toggleOrderedList` and their keys) are refused, so that `Enter` inserts a newline in code inside a list item. The list keys and commands are also refused when an isolating node, such as a table cell, lies between the caret and the nearest list: they never act on the list outside it.

### Host keymap

The `keymap` option changes these keys for a host's own conventions, in prosemirror-keymap's notation:

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'

const editor = createEditor({
  mount,
  keymap: {
    'Mod-u': 'toggleEm', // a free key, bound to a command by name
    'Mod-Shift-h': ['setHeading', 2], // a command with its arguments
    'Mod-i': false, // core's binding removed: the key goes on to the browser and the host
  },
})
```

- A name is any command `editor.run` knows: the built-in commands above, the definitions' and the features' commands. The host's keys run before core's own and replace them: when the host's command does not apply, core's binding of that key does not run either, and the key goes on to the browser. An open slash menu's keys (arrows, Enter, Tab, Escape), and the `handleKeyDown` of a feature's plugins, still come first.
- The arguments are given to the command's factory once, when the editor is created; a command whose arguments are invalid does not apply. A key name is checked as prosemirror-keymap reads it: an unknown modifier is refused, an unknown base key is a key that never comes.
- `false` removes core's binding of that key, frame keys (undo, redo) and ProseMirror's base keys included; the event is not handled, so the browser and the host's own listeners receive it.
- A feature's `keymap` (ProseMirror commands by key) comes after the host's keys and before core's frame, definitions and base keys. The host's `keymap` therefore rebinds a feature's key (the feature's command no longer runs, even when the host's does not apply) or frees it with `false` (neither runs, the browser gets the key). When several features bind a key, their commands are tried in `features` order until one applies; when none applies, core's binding of the key runs. A key name prosemirror-keymap refuses, or a value that is not a function, is a `ConfigurationError` naming the feature and the key.
- Like core's keys, they do nothing during a composition and in read-only mode; so do the features' keys.
- An unknown command name, a binding of another kind, or a key name prosemirror-keymap refuses (an unknown modifier) is a `ConfigurationError` that names the key, before the DOM is touched.

### Input rules

Typed at the start of a paragraph: `# ` to `###### ` (allowed levels only) for a heading, `- `, `* ` or `+ ` for a bullet list, `1. ` (any number) for an ordered list, `> ` for a quote, and `---` alone in the paragraph for a horizontal rule. In text: `**text**` or `__text__` for strong, `*text*` or `_text_` for emphasis, and `` `text` `` for inline code; the delimiters are removed and what they enclose keeps its own marks and inline nodes. During a composition, no rule applies.

`setParagraph` and `setHeading` are refused when the selection touches an isolating textblock, and the slash menu does not open in one: a block such as a figure keeps its caption (ADR 0004, section 5).

### Images

`core` has no image node; `@belisama/blocks` and hosts define them. A node definition that shows an image declares its URL attributes with `resources: { src: 'image' }`. Only such a definition may write `src`, and only on an element whose tag is exactly `img`; `srcset`, `srcdoc`, `poster`, `action`, `formaction`, `background`, `data` and `ping` are refused everywhere.

Each declared attribute passes the **image check** before the definition's validator, on every path: JSON load and commands (refused), paste and Markdown import (the node is dropped, its text kept), and the HTML renderer, which checks the `src` it writes once more. Allowed: `http:`, `https:` and relative URLs, `data:` URLs of the types `image/png`, `image/jpeg`, `image/gif` and `image/webp` (in any case, with parameters), and the schemes of `imageProtocols`. Refused: every other scheme and `data:` type (`image/svg+xml` included), control characters, U+FFFD, surrounding white space, and an address whose percent-decoded form would be refused. Showing a document's images loads them from their servers; a host that wants only its own sources adds a validator.

A node that holds a link target of its own — an embed's address, a quote's source — declares it with `resources: { url: 'link' }`. The attribute is `null` (no target) or passes the **link check**, with the editor's `linkProtocols`, on the same paths; the HTML renderer checks the `href` or `cite` it writes once more. A link attribute gives no right to write `src`.

### Paste

Pasted HTML is parsed through the schema only: elements and attributes that no rule reads (scripts, styles, frames, images while `core` has no image node, event handlers) disappear, and their text stays. Then each node or mark that fails its validator, or whose render the `toDOM` restriction refuses, is dropped and its text kept: a text block becomes a paragraph, an inline node becomes text, another block a paragraph of its text, its blocks joined by spaces. Links with a disallowed address keep their text without the link. Word headings, strong and emphasis are kept; the `<b style="font-weight: normal">` wrapper of Google Docs does not make everything strong.

Isolating nodes stay whole. A paste over a selection that crosses into or out of an isolating node replaces only the part outside it. Blocks pasted into an isolating textblock, such as a caption, become its inline content, one block after another with a space between, keeping the marks it allows. Blocks pasted into the one textblock that an isolating node holds, such as a [table](#tables-belisamacoretables) cell's paragraph, become its inline content too, joined with hard breaks; a slice that holds isolating nodes of its own, such as cells, is left whole. A paste that would split an isolating block, such as a quote whose body cannot hold the pasted blocks, gives their text in place instead.

### HTML import

`parseHTML(editor, html)` reads markup from a host — a draft, a former content system, another editor — as a document of the editor's schema:

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare const draftHTML: string
-->
```ts
import { parseHTML } from '@belisama/core'

editor.setJSON(parseHTML(editor, draftHTML))
```

- The markup goes through the same steps as pasted HTML: the schema's parse rules, then the cleaning above (validators, the `toDOM` restriction, the link and image checks), so scripts, styles, frames, event handlers and unsafe addresses never reach the document; what is refused keeps its text. A heading level outside `headingLevels` is mapped as on paste.
- It is parsed in an inert document of `DOMParser`, which has no browsing context: no script runs, nothing is fetched (measured in Chromium: the same markup parsed in the page's own document requests its images), and the page is not touched. Chromium still reports a Content-Security-Policy violation for each inline handler or style it parses, even inertly, as it does on paste; nothing runs.
- Under a Trusted Types policy, the page's default policy applies to the string.
- It returns canonical JSON and changes nothing: the host decides whether to load it (`setJSON`) or to keep it.

## Markdown: `@belisama/core/markdown`

A separate entry, so that the main one carries no Markdown code: it loads `prosemirror-markdown` and `markdown-it` (CommonMark, raw HTML off).

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare const schema: Parameters<typeof markdownCodec>[0]
-->
```ts
import { getMarkdown, markdownCodec, setMarkdown } from '@belisama/core/markdown'

const text = getMarkdown(editor) // the document as CommonMark
setMarkdown(editor, text) // like setJSON: 'done' or 'queued', not an undoable step
const codec = markdownCodec(schema) // parse and serialize without an editor
```

| Export | Kind | Description |
|---|---|---|
| `getMarkdown(editor)` | function | The editor's document as CommonMark, with tight lists. |
| `setMarkdown(editor, markdown)` | function | Replaces the document through `setJSON`: validated, queued during a composition, not an undoable step. Returns an `Outcome`. |
| `markdownCodec(schema)`, `MarkdownCodec` | function, type | `parse(markdown)` gives a checked document and never throws for Markdown input; `serialize(doc)` gives CommonMark. |

Loading Markdown on demand: this entry is the heaviest one, about 47 KiB gzipped (`markdown-it`, its HTML entity table and `prosemirror-markdown`), which measured about +230 ms of LCP on a slow-4G mobile profile when it is in the first bundle ([performance report](https://github.com/belenos-org/belisama/blob/main/docs/reports/performance.md#2-markdown-where-the-47-kib-and-the-268-ms-go)). A host that needs Markdown only on a user's action can load it then, with a dynamic `import()` that its bundler splits into a chunk served from the host's own origin. The cost moves to the first use: about 230 ms to download and 25 ms to parse on that profile. This is host code: core itself performs no network request and never imports anything remotely.

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare const exportButton: HTMLButtonElement
declare const output: HTMLTextAreaElement
-->
```ts
// The bundler puts ./markdown in its own chunk, fetched on the first click only.
const loadMarkdown = () => import('@belisama/core/markdown')

exportButton.addEventListener('click', async () => {
  const { getMarkdown } = await loadMarkdown()
  output.value = getMarkdown(editor)
})
```

Mapping, per definition:

- Built-ins use prosemirror-markdown's CommonMark mapping: `#` headings, `>` quotes, `*` and `1.` lists, `---` rules, a backslash before a hard break, `*em*`, `**strong**`, `` `code` `` and `[text](href "title")`.
- A block defined with `markdown: 'fenced'` is written as a fence with the info string `belisama:<name>` and one line of the node's canonical JSON. On import, a fence of a registered fenced node whose JSON passes the schema and the validators becomes that node; any other fence keeps its text as a paragraph.
- A mark or inline node with `markdown: { loss: 'text' }` is written as its text alone.
- A custom mapping gives prosemirror-markdown's parse specifications by token name and its serializer. It may take the tokens `code_block` and `fence`, which otherwise become paragraphs; for any other token, the first definition that names it wins, built-ins first.
- A custom mapping with `enable: ['table']` (or `'strikethrough'`) turns that GFM rule on for the codec of every editor that registers it, so that its parse specifications and `rewrite` receive markdown-it's `table_open`… or `s_open`… tokens. Such a codec builds its own markdown-it instance, once, from the constructor of prosemirror-markdown's tokenizer, in CommonMark mode with raw HTML still off; nothing shared is changed, and a codec without such a definition keeps the shared tokenizer.
- A node writer may render inline content with `state.renderInline(node)` and read what it wrote back from `state.out` (see `MarkdownWriterState`), for example to write table cells on one line.

Task items (GitHub's syntax): a list item whose first paragraph starts with `[ ]`, `[x]` or `[X]` followed by a space, a tab or a line break is a task, unchecked or checked; the marker and one space after it are removed. The marker is read from the raw text, so an escaped `\[ ]`, a marker elsewhere in the text, a marker glued to what follows (`[x]<b>`) or outside a list stay text. Export writes `[ ] ` or `[x] ` right after the bullet or number (`* [ ] a`, `1. [x] b`, nested and in quotes alike); plain items are unchanged, and text that looks like a marker is escaped (`* \[x\] a`). Documented losses: an empty task, which GFM cannot write (`* [ ]` comes back as a plain item holding `[ ]`), and the state of a task whose first block is not a paragraph.

Import keeps the text of what the schema lacks: code blocks and, unless a definition enables them, tables become paragraphs; strikethrough and raw HTML stay literal text, an image becomes its description. Links with a disallowed address keep their text without the link, as on paste. Heading levels outside `headingLevels` go to the nearest allowed level that is not shallower, else to the deepest.

Export escapes `<`, `>` and `&`, so that text never reads as raw HTML or an entity, and, at the start of a text (which may follow a hard break and so start a line), the markers `-`, `+`, `*`, `#`, `>`, `=` and a number followed by `.` or `)`, so that it never starts a list, heading or quote. A link address containing white space is written between `<` and `>`; backslashes and quotes in addresses and titles are escaped. The documented losses of the built-ins are the heading levels above, the spaces that start or end a text block, which CommonMark drops, and link addresses, which come back percent-encoded where markdown-it normalises them (`/a b` becomes `/a%20b`).

## HTML for the server: `@belisama/core/html`

A pure renderer: canonical JSON in, an HTML string out, with no DOM. It takes the options of `createEditor` that shape the schema, validates the document exactly as `setJSON` does, and renders each `toDOM` with the rules of ProseMirror's `DOMSerializer`.

<!-- example-prelude
import type { NodeDefinition, NodeJSON } from '@belisama/core'
declare const savedJSON: NodeJSON
declare const note: NodeDefinition
-->
```ts
import { htmlRenderer, renderHTML } from '@belisama/core/html'

const html = renderHTML(savedJSON, { extensions: [note], headingLevels: [2, 3] })
const render = htmlRenderer({ extensions: [note] }) // build once, render many documents
```

| Export | Kind | Description |
|---|---|---|
| `renderHTML(json, options?)` | function | HTML for one document. Throws a `DocumentError` for a document `setJSON` would refuse, before rendering, and a `ConfigurationError` for invalid options or definitions. |
| `htmlRenderer(options?)`, `HTMLRenderer` | function, type | Checks the options and definitions once and returns a function from JSON to HTML. |
| `HTMLOptions` | type | `extensions`, `headingLevels`, `linkProtocols`, `imageProtocols`, as for `createEditor`. |

Text escapes `&`, `<`, `>` and U+00A0; attribute values are double-quoted and escape `&` and `"`, as the DOM's serialisation does. Void elements have no closing tag. `href` and `cite` are checked against the link list once more, even for a node without a validator; a definition that renders an address from an attribute should still validate it, so that the editor and JSON load refuse it too. Node views are not used.

## Suggestions: `@belisama/core/suggestions`

A separate entry ([ADR 0005](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0005-suggestions-dictation-ai.md), milestone M5; not in `0.1.0`): suggestions are data from a person, a rule or a model, which the editor checks, holds and shows as a diff, without changing the document until one is applied. It loads `prosemirror-changeset`; the main entry does not. Who may accept a suggestion is the host's policy: it shows the controls, or not.

<!-- example-prelude
declare const mount: HTMLElement
declare function log(text: string): void
-->
```ts
import { createEditor } from '@belisama/core'
import { suggestions, suggestionsOf } from '@belisama/core/suggestions'

const editor = createEditor({
  mount,
  content: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A very long sentence.' }] }],
  },
  features: [suggestions({ onEvent: (event) => log(`${event.id}: ${event.state}`) })],
})
editor.run('addSuggestions', [
  {
    id: 's-1',
    range: { from: 3, to: 12 }, // "very long"
    expected: 'very long', // the text the host saw there, or the suggestion is refused
    replacement: { text: 'short' },
    label: 'Shorter',
  },
]) // 'done'; then onEvent receives { id: 's-1', state: 'pending' }
for (const { id, state, deletes, inserts } of suggestionsOf(editor.view.state)) {
  log(`${id} (${state}): ${deletes} → ${inserts}`)
}
editor.run('applySuggestion', 's-1') // 'done': "A short sentence.", one undo step
```

| Export | Kind | Description |
|---|---|---|
| `suggestions(options?)`, `SuggestionsOptions` | function, type | The `Feature` to give `createEditor({ features })`: the suggestion plugin and the seven commands below. `onEvent?` receives each outcome once, from the plugin view, after the view is updated (it runs while the view updates, and must not change the editor, as for `onMenu`); applying a state without a view reports nothing. `queued` is the exception: nothing may be dispatched during a composition, so it is reported when the call is queued. No key is bound. |
| `addSuggestions` | command | `editor.run('addSuggestions', list)`: checks each payload against the state when it runs and reports each one in its own event. One transaction of plugin metadata only, with `addToHistory: false` and without closing the undo group, so that a suggestion arriving while someone types does not split it. `refused` for an empty list; `queued` during a composition, then checked against the state after it. |
| `applySuggestion` | command | `editor.run('applySuggestion', id?)`: replaces the range with the replacement in one transaction and **one undo step**, run through the composition guard as `applySuggestion:<id>` (`runCommand`). The slice in the range is checked first: a stale suggestion is refused. Undo restores the text; the applied suggestion does not come back (add it again to get it back). Overlapping suggestions become stale. During a composition it is `queued` (event `queued`) and checked again when it runs: one that became stale meanwhile is refused with the event `{ id, state: 'refused', reason: 'stale' }`. |
| `ignoreSuggestion` | command | `editor.run('ignoreSuggestion', id?)`: removes a pending or stale suggestion and its decorations; the document is untouched. A state-only transaction (`addToHistory: false`, the undo group is not closed). Event `ignored`. |
| `applyAll`, `ignoreAll` | command | Take the pending suggestions in descending position. `applyAll` skips those that overlap one already taken (they become stale) and applies the others in one transaction and one undo step, run as `applyAll`; `ignoreAll` removes every pending one in one state-only transaction. Stale suggestions stay. `refused` when none is pending. Queued during a composition, each reports the pending ones as `queued`, takes those pending when it runs, and refuses (reason `stale`) those it reported that are stale by then. |
| `nextSuggestion`, `previousSuggestion` | command | Put the caret in the next or previous suggestion in document order (pending or stale), wrapping around; from a caret in none, the next one after it or the previous one before it. A selection change only, never a history step. `refused` when there is no other suggestion to go to. |
| `Suggestion` | type | `id` (unique among those held), `range` (`from`, `to`), `expected` (the text the host saw in the range, as `doc.textBetween(from, to, '\n', '\uFFFC')`: a leaf counts as one U+FFFC), `replacement` (exactly one of `{ text }`, `{ inline }` or `{ blocks }`), `label?` (text, cut to 80 characters). |
| `SuggestionEvent`, `RefusalReason` | type | `{ id, state: 'refused', reason }` or `{ id, state }` with `state` one of `queued`, `applied`, `ignored`, `stale` and `pending`. A payload without a string id is reported with the id `''`. The reason `stale` is given when a queued call runs: to an `applySuggestion` whose suggestion became stale meanwhile, and by `applyAll` and `ignoreAll` to each id they reported `queued` that is stale when they run. So every id reported `queued` then gets `applied`, `ignored` or `refused`, or got `applied` or `ignored` already from another call that removed it meanwhile. |
| `SuggestionInfo`, `suggestionsOf(state)` | type, function | The held suggestions in document order (of two starting together, the wider first): `id`, `state` (`pending` or `stale`), `range`, `label?`, `deletes` and `inserts` (texts, leaves as placeholders), `current` (the one last reached by `nextSuggestion` or `previousSuggestion` while the caret is still in it, else the innermost one holding the caret, else the first; the commands act on it when given no id). An empty list without the plugin. For controls with real buttons, never inside the editable text. |
| `SuggestionState` | type | `'pending' \| 'applied' \| 'ignored' \| 'stale'`. |

Replacements:

- `{ text }`: plain text without `\n` or `\r`, replacing a range inside one textblock, with the marks `Transaction.insertText` would give it. A new paragraph is a `blocks` replacement.
- `{ inline }`: inline nodes as JSON (text with marks, hard breaks, inline atoms), replacing a range inside one textblock.
- `{ blocks }`: blocks as JSON, replacing a range whose ends lie between blocks of the same parent; `[]` deletes the blocks.

Fragments go through the checks of `setJSON` (schema, validators, image sources and links), and the replacement must insert exactly that slice: ProseMirror would not wrap, split or drop anything. A payload is refused, never shown, with one of the reasons: `shape` (a payload or replacement against these rules), `duplicate` (an id already held, or twice in one list), `range` (outside the document, not whole numbers, reversed, or across an isolating node such as a caption), `mismatch` (`expected` differs), `schema` (what `setJSON` would refuse, or a slice the parent would not take as it is) and `unchanged` (the change would show nothing).

Showing never changes the document and never renders a node: deleted text gets `del.belisama-suggestion-deleted` (a deleted leaf block, the class), inserted text is an `<ins class="belisama-suggestion-inserted" contenteditable="false">` of text only, an inline leaf shows as a placeholder such as `[image: A cat]` (its `leafText`, else its type name and `alt`), and inserted blocks are a `div.belisama-suggestion-inserted-block` between blocks, one paragraph of text per block. So no image, frame or script that a suggestion holds is loaded before it is applied. Marks and attributes count: a changed link target, heading level or image source shows as a change.

Each transaction maps the range: text typed exactly at its edges stays outside, whether the suggestion is pending or stale. When the slice in the range differs from the one it was added on (text, marks or attributes), the suggestion is `stale` — still shown, with the class `belisama-suggestion-stale`, and reported — and it is `pending` again only when its whole range holds that slice again, for example when an undo removes what was typed inside it. The same text elsewhere, even next to the range, never counts. When text of the range next to an edge, or across it, is deleted or replaced (a selected word deleted or typed over), that edge is lost: only undos that reverse exactly what was done there since — each undo step deleting what a change inserted and inserting what it deleted, at that spot — bring it back. Text typed again by hand, or brought back by a redo, does not; nor does other text of the same length that an undo restores there. A suggestion that only inserts (an empty range) has no slice to compare: it becomes stale as soon as text on either side of it is deleted or replaced, and the same undos alone make it pending again; typing exactly at it keeps it pending. Two limits keep it on the safe side, stale where it could have been pending again: several changes at one spot that the history merges into one undo step (keys pressed in one quick burst, then one undo), and any change made outside the history (`addToHistory: false`, as a collaborator's) while an edge is lost, which leaves it lost for good. Overlapping suggestions are allowed. `setJSON` starts a new state, without suggestions.

The commands are meant for `editor.run` and `editor.can`, which run them through the composition guard: during a composition nothing is dispatched, and the call runs after `compositionend` against the state of that moment. Used directly as ProseMirror commands with a view (`command(state, dispatch, view)`, for example in a keymap plugin), `applySuggestion` and `applyAll` still go through the guard (`runCommand`) and are queued, and the five others dispatch nothing during a composition: they return `false`. Without a view (`command(state, dispatch)`), nothing is guarded, as for the commands of the main entry. A call without an id acts on the suggestion current when it runs; only a check made during a composition (as `editor.run` makes before queuing the call) binds the current one, so that the queued call acts on what the person saw. A command made once and used again, as in a keymap or a toolbar button whose enabled state is checked before each click, takes the current one each time. The polite live region announces the suggestion the caret enters — "Suggestion: Shorter. Deletes: very long. Inserts: long.", each text cut to 80 characters, or "Out-of-date suggestion: …" — and what is applied, ignored or becomes stale, from the strings `suggestionEntered`, `suggestionsApplied`, `suggestionsIgnored` and `suggestionsStale`. `del` and `ins` carry the meaning for assistive technologies that expose them; the announcements carry it for the others.

**Keys.** No key is bound: most combinations are taken by a browser, a screen reader (Ctrl+Alt with the arrows navigates tables in NVDA and JAWS, and Alt+Shift with the arrows, Home and End in Orca, even in focus mode) or a keyboard layout. Give each command a real button, and bind keys if you want them, checked with your users' screen readers and layouts. For example, Alt+Shift with `PageDown`, `PageUp`, `Enter` and `Backspace` (Alt+Shift alone switches the input language on some Windows set-ups: check it):

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
-->
```ts
const keys: Record<string, string> = {
  PageDown: 'nextSuggestion',
  PageUp: 'previousSuggestion',
  Enter: 'applySuggestion',
  Backspace: 'ignoreSuggestion',
}
editor.view.dom.addEventListener('keydown', (event) => {
  const name = keys[event.key]
  if (!name || event.isComposing || !event.altKey || !event.shiftKey || event.ctrlKey) return
  if (editor.run(name) !== 'refused') event.preventDefault()
})
```

## Dictation: `@belisama/core/dictation`

A separate entry ([ADR 0005](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0005-suggestions-dictation-ai.md), section 6): the host recognises speech — in its back end, a browser API or a device — and hands the editor text; belisama shows interim text and inserts final text at the caret. It never captures audio, never calls a recogniser and announces nothing: punctuation, capitalisation and language are the host's.

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { dictation, dictationFeature } from '@belisama/core/dictation'

const editor = createEditor({ mount, features: [dictationFeature()] })
const dictating = dictation(editor) // the bookmark: the selection of this moment
dictating.interim('A first') // a text widget at the bookmark; the document does not change
dictating.commit('A first sentence.') // 'done': inserted, one undo step; the widget goes
dictating.commit(' And a second.') // after the first
dictating.destroy() // ends the dictation; later calls are refused
```

| Export | Kind | Description |
|---|---|---|
| `dictationFeature()` | function | The `Feature` to give `createEditor({ features })`: the dictation plugin and the commands its controllers run (`dictationStart`, `dictationInterim`, `dictationCommit`, `dictationCancel`, `dictationEnd`, which take a controller's private token: use the controller). No key is bound. |
| `dictation(editor)` | function | Starts a dictation and returns its `DictationController`. The **bookmark** is taken from the selection of that moment (after the composition, if one is in progress) and mapped through every later transaction, whoever makes it: text typed exactly at it comes before the dictated text. A later `dictation(editor)` supersedes the earlier controller, whose calls are then refused; `setJSON` ends the dictation. Throws a `ConfigurationError` when the editor has no `dictationFeature()`. |
| `DictationController` | type | `interim(text)`, `commit(text)`, `cancel()` and `destroy()`, each returning an `Outcome`. |
| `interim(text)` | method | Shows `text` in `span.belisama-dictation-interim`, a text-only widget at the insertion point, replacing the previous interim text; `''` hides it. A transaction of plugin metadata only, with `addToHistory: false` and without closing the undo group. Dropped (`refused`) during a composition: the next one replaces it anyway; refused too when the document has no textblock to show it in. |
| `commit(text)` | method | Inserts `text` at the bookmark in **one transaction and one undo step**, closed on both sides, so that undo removes the dictated phrase and nothing typed around it; clears the interim text. The text takes the marks typing would give it. Then the bookmark is the end of the inserted text. During a composition it is `queued` and inserted when the composition ends, at the bookmark mapped through it. Refused: an empty text, a text holding `\n` or `\r` (a new paragraph is not dictation's), anything but a string. |
| `cancel()`, `destroy()` | method | `cancel` hides the interim text (`refused` when there is none); `destroy` hides it and ends the dictation. Both are state-only, and queued during a composition. |

Where a commit goes:

- **A caret**: at the caret of the start, mapped. The caret moves after the text when it was still at the bookmark; a caret moved elsewhere meanwhile stays where it is.
- **A text selection**: the selected text is replaced, as typing would; text deleted meanwhile leaves a point where it was.
- **A node selection** (an image, a figure, an embed): the node is never replaced; the text goes after it.
- **The whole document** (Ctrl+A): it is replaced by one paragraph holding the text, as typing would replace it; the interim text shows at the end of the last textblock.
- **Outside a textblock** (after a block node, a gap cursor): the text goes to the nearest position in a textblock, after the bookmark first, else before it. Dictation never creates a paragraph there.

## Block actions: `@belisama/core/block-actions`

A separate entry ([ADR 0009](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0009-block-manipulation.md), sections 1 to 4; milestone M6, not in `0.1.0`): commands that select, move, duplicate and delete a **block**, a top-level node of the document, and their default keys. The block is the one of **block mode** when it is on, otherwise the top-level node that holds the selection's head (or the selected node): a list, a quote or a table moves whole, with the item or cell the caret is in. An [actions menu](#actions-menu) offers the same commands. The [block actions guide](https://github.com/belenos-org/belisama/blob/main/docs/guides/block-actions.md) walks through a host's handle, menu and file port.

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { blockActions, blockActionsFeature } from '@belisama/core/block-actions'

const editor = createEditor({
  mount,
  features: [blockActionsFeature({ movable: (node) => node.type.name !== 'heading' })],
  // Frees a default key, and binds another one to a block command.
  keymap: { 'Mod-Shift-d': false, 'Mod-Alt-d': 'duplicateBlock' },
})
blockActions(editor) // throws a ConfigurationError without the feature
editor.run('moveBlockDown') // 'done', one undo step, announced "Moved to position 2 of 3"
editor.run('moveBlockTo', 0) // to the top: boundaries are counted before the block is removed
editor.can('moveBlockUp') // false: it is the first block now
```

| Export | Kind | Description |
|---|---|---|
| `blockActionsFeature(options?)` | function | The `Feature` to give `createEditor({ features })`: block mode, the commands, the [keys](#block-mode-and-keys) below, the [actions menu](#actions-menu) and the [block handle](#block-handle-drag-and-drop). `options.movable(node)` (every block by default) refuses moving, duplicating and deleting a block it rejects (from a key, the refusal announces `blockProtected()`); another block may still move across it. Which blocks are fixed is the host's policy. `options.keys: false` binds none of the default keys; the commands stay. `options.onMenu` and `options.items`: see the actions menu. `options.onHandle`, `gutter`, `schedule` and `delay`: see the handle. Throws a `ConfigurationError` for an item id given twice. |
| `blockActions(editor)` | function | The `BlockActionsController` of an editor created with the feature: the [actions menu](#actions-menu)'s controller, with `startDrag(event)`, `endDrag()` and `preview(on)` for the [handle](#block-handle-drag-and-drop); throws a `ConfigurationError` without the feature. |
| `dropBoundary(view, coords)` | function | The boundary where a block dropped at `coords` (`{ left, top }`, viewport pixels) goes: the top-level block under `view.posAtCoords(coords)`, and the boundary before it in its upper half, after it in its lower half; `null` outside the document. The drop indicator and the drop use it. |
| `BlockActionsOptions`, `BlockActionsController`, `HandleOptions`, `HandleState`, `DragController` | type | The options above, the controller and the handle's types. |
| `BlockMenuOptions`, `BlockMenuItem`, `BlockMenuState`, `BlockMenuItemState`, `BlockMenuController` | type | The [actions menu](#actions-menu)'s options, host item, state, item state and controller. |

| Command | Description |
|---|---|
| `selectBlock(index?)` | Enters block mode on the block at `index` (from 0), or on the block of the selection, and announces `blockSelected(position, count)` ("Block 3 of 7 selected"). The selection does not change; block mode's block is mapped through every transaction and ends when another transaction sets the selection or when the block is deleted. Not an undo step. |
| `moveBlockUp`, `moveBlockDown` | Swap the block with its previous or next sibling; refused at the first or last block. Bound to a key (run with `dispatch`), a refusal there announces `blockNotMoved('up' \| 'down')` ("Already the first block"); `editor.can` and `editor.run` announce nothing when refused. |
| `moveBlockTo(boundary)` | Moves the block to a **boundary**, an integer from `0` (before the first block) to `count` (after the last), counted in the document **before** the block is removed; refused for the block's own boundaries (`index` and `index + 1`) and anything else than such an integer. Announces `blockMoved(position, count)` ("Moved to position 3 of 7"). |
| `duplicateBlock(boundary?)` | Inserts a copy after the block, or at `boundary` (from `0` to `count`); refused when [`nodeRefusal`](#api-surface) refuses the copy. The copy becomes the block. Announces `blockDuplicated(position, count)`. |
| `deleteBlock` | Deletes the block, ends block mode and puts the caret at the start of the next block, or of the previous one at the end; the only block is replaced by an empty paragraph. Announces `blockDeleted(count)`, the blocks left. |

Each command that changes the document is **one undo step**, closed on both sides, so that undo never merges it with the typing before or after it. The selection follows the block: a caret or a selection inside the moved block keeps its offset in it, and block mode follows it to its new place. Every command is refused in read-only (`can` is false). Through `editor.run`, a command asked for during a composition is queued and acts, after `compositionend`, on the block as defined above **at that moment**: composed text never changes top-level indices. The announcements go through the polite live region, or `onAnnounce`, with texts from `Strings` that name no node type.

### Block mode and keys

**Block mode** marks a block without selecting it: its top-level element gets the class `belisama-block-selected` (an outline in [`style.css`](#styles-belisamacorestylecss), token `--belisama-color-block-selected`), `blockSelected(position, count)` is announced, and **the selection does not change**, so typing, pasting or composing goes at the caret and never replaces the block. A selected atom (an image, a rule) keeps its node selection. Block mode ends, announcing `blockReleased()`, on typed text, a composition (no document change), a paste, a click, a blur (except to the open actions menu), a selection change made by anything else than the block commands, `setEditable(false)`, Escape, or Enter, the arrows, Home, End, Page Up and Page Down; the key that ends it then does what it does without block mode (Enter splits the paragraph at the caret). A block command keeps it on its block; `deleteBlock` ends it with its own announcement.

| Key | Command | When |
|---|---|---|
| Escape | `selectBlock`, or ends block mode | When no slash menu is open (the menu closes first) |
| Mod-Shift-ArrowUp, Mod-Shift-ArrowDown | `moveBlockUp`, `moveBlockDown` | In block mode only; with a caret, the keys keep their text-selection meaning. In block mode the key stays the block's even when the move is refused |
| Mod-Shift-d | `duplicateBlock` | Always |
| Delete, Backspace | `deleteBlock` | In block mode only (a protected block is kept, `blockProtected()` is announced, and no text is deleted); otherwise they delete text, and a gallery's selected last figure as before |

| Shift-F10, ContextMenu | Opens the [actions menu](#actions-menu) on the block; while it is open, the browser's context menu is prevented on the whole document (a capturing `contextmenu` listener on the editor's document, removed when the menu closes or the editor is destroyed) | Always, while editable |

The keys are the feature's [`keymap`](#host-keymap): the host's `keymap` rebinds or frees each of them, and none runs during a composition. On macOS, F-keys need Fn: a host may bind another key to open the menu, such as `'Mod-Alt-m'` through a feature or its own handler calling `blockActions(editor).open()`. Moving a block from the keyboard: Escape, then Mod-Shift-arrows, then any key back to the text; or Shift-F10, then Move up or Move down.

**Escape then Tab leaves the editor.** In block mode, Tab and Shift-Tab go to the browser, before the features' and core's keys (a list item's Tab does not sink it): the focus moves on, and the blur ends block mode. A Tab or Shift-Tab the host's `keymap` binds still runs. `isBlockMode(state)`, from the main entry, tells a feature whether block mode is on.

**Escape in a dialog.** While the editor is editable and no slash menu is open, Escape enters or ends block mode and is consumed, so it never reaches an ancestor; in read-only it is not taken. In a `<dialog>` or a modal that closes on Escape, free it (`keymap: { Escape: false }`), and give block mode another key if you want one (`keymap: { Escape: false, 'Mod-Alt-b': 'selectBlock' }`); Shift-F10 and the handle still reach the block actions.

### Actions menu

A headless [APG menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) menu: core gives its state, ids, roles and keys; the host renders it, focuses its active item and forwards its keys. `blockActionsFeature({ onMenu })` calls `onMenu(state)` on every change while the menu is open, and once when it closes.

<!-- example-prelude
import { createEditor } from '@belisama/core'
declare const mount: HTMLElement
declare const menu: HTMLElement
declare function render(state: import('@belisama/core/block-actions').BlockMenuState): void
-->
```ts
import { blockActions, blockActionsFeature } from '@belisama/core/block-actions'

const editor = createEditor({
  mount,
  features: [
    blockActionsFeature({
      onMenu: (state) => {
        render(state) // sets state.attributes on the menu, each item's attributes and label
        // then, after rendering, focus the item whose tabindex is 0
        if (state.open) menu.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
      },
      // The host's own actions, after the default ones: a label and a command run by name.
      items: [{ id: 'heading', label: 'Turn into heading', command: 'setHeading', args: [2] }],
    }),
  ],
})
const actions = blockActions(editor)
menu.addEventListener('keydown', (event) => {
  if (actions.keydown(event)) event.preventDefault()
})
actions.open(2) // block mode on the third block, then the menu on its first item
```

| Member | Description |
|---|---|
| `open(index?)` | Enters block mode on the block at `index` (a handle's block), or on the current block, announces it and opens the menu on its first item; `false` in read-only, during a composition or for an invalid index. Shift-F10 and ContextMenu call it from the editor. |
| `state()` | The `BlockMenuState`: `open`, `index` and `count` (the block's index from 0 and the number of blocks), `active` (the active item's index), `items` and `attributes`. The menu's `attributes`: `role="menu"`, `id` (`<idPrefix>-block-menu`, the handle's `aria-controls`), `aria-labelledby` the handle (`<idPrefix>-block-handle`) when the host gives `onHandle`, and `aria-label` from `blockActionsLabel(position, count)`, which names the menu when there is no handle or the handle is not in the page (`aria-labelledby` wins when it points to an element). |
| `move(to)` | Moves the active item: `'next'`, `'prev'`, `'first'` or `'last'`, wrapping. Disabled items are not skipped. |
| `select(id?)` | Runs the item `id`, or the active one: closes the menu, runs its command through `editor.run` (one undo step, announced) and focuses the editor; `false` for a disabled or unknown item, which keeps the menu open. |
| `close()` | Closes the menu and focuses the editor; for a click outside it. |
| `keydown(event)` | The menu's keys, forwarded by the host: ArrowDown, ArrowUp, Home and End move (wrapping), Enter and Space select, Escape and Tab close; `true` when it handled the key (the host then prevents its default), `false` for any other key, a key with Ctrl, Alt or Meta, or a closed menu. |

Each item, a `BlockMenuItemState`: `id`, `label`, `disabled` (`!editor.can(command, ...args)`), `shortcut` and `attributes`: `role="menuitem"`, `id` (`<idPrefix>-block-menu-<id>`), `tabindex` (`0` for the active item, `-1` for the others), `aria-disabled="true"` when disabled (a disabled item stays focusable, as APG recommends, and does nothing) and `aria-keyshortcuts`, the default key resolved for the platform (`Control+Shift+D`, or `Meta+Shift+D` on macOS; never `Mod`; none with `keys: false`, nor for a key that the host's `keymap` frees or rebinds, in any modifier order). The default items: `moveUp`, `moveDown`, `duplicate`, `delete` and `select` (`selectBlock`), labelled by `blockMoveUp`, `blockMoveDown`, `blockDuplicate`, `blockDelete` and `blockSelect`; host items (`BlockMenuItem`: `id`, `label`, `command`, `args?`) follow them.

**Focus is never lost.** While the menu is open, the editor's blur does not end block mode. Choosing an item, Escape, Tab and `close()` close the menu and give the focus back to the editor, not to the handle as APG does: the handle may be a pointer affordance outside the tab order, and the writer's place is the text. Block mode stays on the block, or on its new place, and the command's result is announced. When block mode ends while the menu is open (the host moves the selection, or the editor becomes read-only), the menu closes, `onMenu` receives the closed state, the focus goes back to the editor, and `select` and `keydown` do nothing until it opens again: it never acts on another block.

### Block handle, drag and drop

The handle is the host's element (in Vue, a component), beside a block; core gives its **state** and handles the drag, the drop and the **drop indicator** (ADR 0009, section 5). A click or a tap on the handle is the single-pointer path (WCAG 2.5.7) and the only one on touch screens; dragging is an enhancement. Firefox does not start a drag from a `<button>`: give the handle another element there, or rely on the click.

<!-- example-prelude
declare const mount: HTMLElement
declare const handle: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { blockActions, blockActionsFeature, type HandleState } from '@belisama/core/block-actions'

function render(state: HandleState | null): void {
  handle.hidden = state === null
  if (state === null) return
  for (const [name, value] of Object.entries(state.attributes)) handle.setAttribute(name, value)
  handle.style.top = `${state.rect.top + scrollY}px` // beside the block, in the gutter
}
const editor = createEditor({ mount, features: [blockActionsFeature({ onHandle: render })] })
const actions = blockActions(editor)
handle.addEventListener('dragstart', (event) => actions.startDrag(event))
handle.addEventListener('dragend', () => actions.endDrag())
handle.addEventListener('pointerenter', () => actions.preview(true))
handle.addEventListener('focus', () => actions.preview(true))
handle.addEventListener('pointerleave', () => actions.preview(false))
handle.addEventListener('blur', () => actions.preview(false))
```

- **State.** `onHandle(state)` receives a `HandleState`, `{ index, count, rect, canMoveUp, canMoveDown, attributes }`, when it changes, and `null` in read-only, without a block, and when the editor is destroyed. The block is the one under the pointer while the pointer is inside the editor's box widened by `gutter` CSS pixels (48 by default) on the inline-start side, where the host puts the handle; the band of a block runs from its top to the next block's top. Elsewhere it is the block of block mode, or of the selection, so that keyboard and touch users have it too. `rect` is the block's box in the viewport (as `SelectionRect`), recomputed on scroll and resize (passive listeners) and after every view update. `canMoveUp` and `canMoveDown` are false at the edges and for a block `movable` rejects. `attributes` are for the handle: `id` (`<idPrefix>-block-handle`), `aria-label` (`Strings.blockHandle(position, count)`, "Block 3 of 7: actions"), `draggable="true"`, `aria-haspopup="menu"`, `aria-expanded` (`"true"` while the [actions menu](#actions-menu) is open, `"false"` otherwise) and `aria-controls` (`<idPrefix>-block-menu`, the actions menu's id). Updates go through `schedule` (`requestAnimationFrame` by default); tests inject their own.
- **Drag.** `startDrag(event)`, from the handle's `dragstart`, enters block mode on the handle's block (announced), writes the block into `dataTransfer` as `text/html` and `text/plain` (`view.serializeForClipboard`), uses the block as drag image and makes it the view's drag (`view.dragging`). It cancels the drag in read-only and for a block `movable` rejects. `endDrag()`, from `dragend`, removes the indicator and clears the drag 50 ms later through `delay` (`setTimeout` by default), as ProseMirror does for its own drags. Core does not move the focus: after a drop it stays on the handle, and the host focuses the editor if it wants the writer back in the text (the demo does it on `dragend`).
- **Preview.** `preview(true)`, from the handle's `pointerenter` and `focus`, outlines the block the handle moves: it carries the class `belisama-block-targeted`, a node decoration (view state, not a document change nor an undo step). `preview(false)`, from `pointerleave` and `blur`, removes it. While on, the mark follows the handle's block, when the handle moves to another block or the block moves; it ends when the handle state becomes `null` (read-only, no block) and on destroy, and the host calls `preview(true)` again on its next hover or focus. Nothing is dispatched during a composition: the request applies after `compositionend`. `style.css` draws a 2-pixel dashed outline with `--belisama-block-targeted-outline` (the accent by default, 6.7:1 and 7.7:1 on the surface; `Highlight` in forced colours), apart from block mode's solid outline, which wins on a block that has both. Purely visual: it announces nothing.
- **Drop indicator.** While that drag is over the editor, the block next to the boundary carries the class `belisama-drop-before` or `belisama-drop-after`: a node decoration, not a document change nor an undo step, removed when the drag leaves the editor, ends or drops. Nothing is written in the host's DOM. `style.css` draws it as a 3-pixel bar with `--belisama-drop-indicator` (the accent by default; kept in forced colours).
- **Drop.** Dropped on the editor, that drag runs `moveBlockTo(dropBoundary(view, coords))`, or `duplicateBlock` at that boundary for a copy (Ctrl, or Alt on macOS: ProseMirror's `dragCopies` rule): one undo step, announced. A drop on the block's own boundaries changes nothing. Drops of other content keep ProseMirror's behaviour and the paste cleaning. In read-only, no drop is taken.

## Files dropped or pasted: `@belisama/core/files`

`filesFeature(options)` takes the files dropped or pasted on the editor and hands them to a **port** of the host, which uploads or reads them and answers with the blocks to insert (ADR 0009, section 7). core never reads, fetches or stores a file, and never creates an object URL.

<!-- example-prelude
declare const mount: HTMLElement
declare function upload(file: File, signal: AbortSignal): Promise<string>
-->
```ts
import { createEditor } from '@belisama/core'
import { filesFeature } from '@belisama/core/files'

const editor = createEditor({
  mount,
  features: [
    filesFeature({
      accept: ['image/png', 'image/jpeg', 'image/*'],
      maxSize: 10_000_000,
      async onFiles(files, { signal }) {
        const sources = await Promise.all(files.map((file) => upload(file, signal)))
        // A figure of @belisama/blocks, or any image node the host defines.
        return sources.map((src, i) => ({ type: 'figure', attrs: { src, alt: files[i]?.name } }))
      },
    }),
  ],
})
```

- **Options.** `accept` (required) lists MIME types or `type/*` patterns, compared without case; an empty list refuses every file. `maxSize` is the largest size in bytes (no limit by default). Neither is a security check: a file's type comes from its name, so content checks are the host's and its server's. `preferFiles` (`false` by default) decides a paste or a drop that carries both HTML and files: the HTML is pasted by default, since a copied image often comes with its HTML; with `true` the files win. `filesFeature` throws a `ConfigurationError` without `accept` or `onFiles`.
- **Every drop or paste that carries files is taken** (`preventDefault`), unless the HTML wins: a file never falls through to the browser, which would open it in place of the page. Files refused by type or size, and every file in read-only, are announced with `Strings.filesRefused(count)`. A drag of files over the editor shows the same **drop indicator** as a block drag (`belisama-drop-before`, `belisama-drop-after`). A drag that the editor started (`view.dragging`, such as the block handle's) never reaches the port.
- **The port.** `onFiles(files, { source, signal })`, with `source` `'drop'` or `'paste'`, resolves to `NodeJSON[]`, the blocks to insert (for example a figure with the uploaded `src`), or `[]`. `signal` aborts when the editor is destroyed or its document replaced (`setJSON`), and the answer is then dropped. A port that throws or rejects only removes its placeholder, announced as refused.
- **Placeholder.** When files are taken, a widget `<div class="belisama-files-pending">` with `Strings.filesPending(count)` shows at a **top-level boundary**, so nothing is split: for a drop, `dropBoundary` at the pointer; for a paste, the boundary after the selection's top-level block, or the place of that block when it is an empty paragraph, which the blocks then replace. It is announced, mapped through every transaction, and never in the document nor the undo history. Several placeholders may be pending; each inserts at its own boundary.
- **Insertion.** The answer is untrusted: each block is parsed through the schema and the node validators, so an image source still passes the image allow-list (`http`, `https`, raster `data:`, and the `imageProtocols` the host adds). Blocks that are refused, or that cannot stand at the top level, are dropped and counted in `filesRefused`. The others are inserted at the placeholder's boundary as **one undo step** through `runCommand`, after `compositionend` if a composition is open, and announced with `Strings.filesInserted(count)`.
- **Previews.** A host that shows a `blob:` preview while it uploads adds `'blob'` to `imageProtocols` and revokes its object URLs itself.

## Tasks: `@belisama/core/tasks`

A separate entry ([ADR 0010](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0010-new-blocks.md), section 4; milestone M6, not in `0.1.0`): the writer ticks, makes and unmakes [task items](#task-items) by pointer, key, input rule or screen reader. The task state stays core's `checked` attribute; without this entry a task shows a disabled checkbox. The [guide to code blocks, task lists and tables](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md) puts its keys, Markdown and read-only behaviour beside those of the other two blocks.

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { tasksFeature } from '@belisama/core/tasks'

const editor = createEditor({
  mount,
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Milk' }] }] },
  features: [tasksFeature({ strings: { taskCheckbox: (text) => `Fait : ${text}` } })],
})
editor.run('setTask') // 'done': a bullet list holding one unchecked task, the caret in it
editor.run('toggleTask') // 'done': Milk is checked, one undo step, announced "Task done"
```

| Export | Kind | Description |
|---|---|---|
| `tasksFeature(options?)` | function | The `Feature` to give `createEditor({ features })`: the checkbox node view, the commands, the keys and the input rules below. `options.strings` is merged over `defaultTaskStrings`. `options.onReadOnlyToggle(index, checked)`: see read-only below. Throws a `ConfigurationError` for a string of the wrong kind or a hook that is not a function. |
| `defaultTaskStrings` | constant | The English texts: `taskCheckbox(text)` ("Done: Milk", the checkbox's accessible name from the text of the task's first paragraph), `taskDone` ("Task done") and `taskNotDone` ("Task not done"), the announcements of a toggle. Not part of core's `Strings`. |
| `TasksOptions`, `TaskStrings` | type | The options and the texts above. |

| Command | Description |
|---|---|
| `toggleTask` | Checks or unchecks the innermost list item holding the caret; refused when it is a plain item, and when code or an isolating node (a caption, a table cell) lies between the caret and the item. **One undo step**, closed on both sides, announced politely with `taskDone` or `taskNotDone`. During a composition it is queued and acts after `compositionend`. |
| `setTask` | Makes the current list item an unchecked task, or wraps a paragraph that is in no list in a bullet list holding one unchecked task; refused for a task, in code and where a list cannot go. |
| `unsetTask` | Makes the current task a plain item (`checked: null`); refused for a plain item. |

- **Checkbox.** A task item renders as in the main entry, but its native checkbox is enabled, named by `taskCheckbox(text)` and out of the tab order (`tabindex="-1"`) while editable: the editor stays one Tab stop. A click, a tap, or a screen reader's activation runs `toggleTask` on that item through the composition guard; a pointer press on it never moves the selection. The document decides the box's state: the box shows a toggle once the toggle is applied. Its wrapper `.belisama-task` is the hit area, `--belisama-target-size` high (44 CSS pixels by default) through padding taken back by a negative margin, so the line keeps its height. Plain items render exactly as before.
- **Keys** (a feature's `keymap`, freed or rebound by the host's `keymap`): `Mod-Enter` runs `toggleTask` when the innermost list item holding the caret is a task, outside code and isolating nodes; anywhere else it keeps its meaning (a hard break, or leaving a code block). `Mod-Shift-9` makes or unmakes a task (`unsetTask`, else `setTask`). `Shift-Enter` stays a hard break. None runs during a composition.
- **Input rules.** `[ ] ` or `[x] ` (`[X] `) typed at the start of a list item's first paragraph makes the item a task, unchecked or checked; `[ ] ` or `[] ` at the start of a paragraph that is in no list makes a one-item bullet list holding an unchecked task. `Backspace` right after gives the typed text back. No rule applies during a composition or in code.
- **Read-only.** belisama never changes a read-only document: the checkboxes are disabled. With `onReadOnlyToggle(index, checked)`, they are enabled tab stops (`tabindex="0"`) in read-only mode instead: a toggle calls the hook with the task's index in document order (from 0, counting tasks only) and the state the reader asked for, and the box keeps the document's state. The host decides and loads its updated document with `setJSON`; focus then returns to the checkbox of the same index if it exists, else to the editor. While editable, the hook is not called.

## Tables: `@belisama/core/tables`

A separate entry ([ADR 0010](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0010-new-blocks.md), sections 1, 5 and 6; milestone M6, not in `0.1.0`): tables of exactly what GFM can say, built on [`prosemirror-tables`](https://github.com/ProseMirror/prosemirror-tables) 1.8.5 (MIT), which only this entry loads. One header row, at least one body row, the same number of cells in every row, one paragraph per cell (marks, links and hard breaks allowed), an alignment per cell, and no merged cells nor widths. It gives the schema, its checks, Markdown, HTML and paste (M6-T26), and the editing feature (M6-T27): prosemirror-tables' cell selections, arrows and cell paste behind belisama's guards, the commands, keys and slash entries below, and a read-only region. The [guide to code blocks, task lists and tables](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md) walks through registering it with the other two.

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { tables } from '@belisama/core/tables'

const { definitions, feature } = tables({ maxRows: 50, strings: { slashTable: 'Tableau' } })
const editor = createEditor({ mount, extensions: [...definitions], features: [feature] })
setMarkdown(editor, '| Name | Score |\n| :-- | --: |\n| Ada | 10 |') // 'done'
getMarkdown(editor) // '| Name | Score |\n| :-- | --: |\n| Ada | 10 |'
editor.run('insertTable', 3, 2) // 'done': a header row and two body rows of two cells
editor.run('addRowAfter') // 'done', announced "Row 2 added"
editor.run('setColumnAlign', 'right') // 'done': every cell of the column, header included
```

| Export | Kind | Description |
|---|---|---|
| `tables(options?)` | function | `{ definitions, feature }`: the node definitions to give `createEditor({ extensions })` and the `Feature` to give `features`. `options.maxRows` (100 by default, at least 2, the header row included) and `options.maxColumns` (20 by default, at least 1) bound every table; `options.strings` is merged over `defaultTableStrings`. Throws a `ConfigurationError` for a bound that is not a whole number in range or a string of the wrong kind. |
| `defaultTableStrings` | constant | The English texts: the read-only region's name `tableRegion(rows, columns)`; the announcements `tableRowAdded(row)`, `tableRowDeleted`, `tableColumnAdded(column)`, `tableColumnDeleted` and `tableRefused`; the slash labels `slashTable` ("Table"), `slashAddRowBefore`, `slashAddRowAfter`, `slashAddColumnBefore`, `slashAddColumnAfter`, `slashDeleteRow`, `slashDeleteColumn`, `slashDeleteTable`, `slashAlignLeft`, `slashAlignCenter`, `slashAlignRight` and `slashAlignNone`. Not part of core's `Strings`. |
| `TablesOptions`, `TableStrings`, `Tables` | type | The options, the texts and what `tables()` returns. |

| Command | Description |
|---|---|
| `insertTable(rows?, columns?)` | Inserts an empty table of `rows` rows, the header row included (3 by default, at least 2), and `columns` columns (3 by default), the caret in its first cell; refused outside the bounds. An empty paragraph is replaced; from inside another block's isolating node the table goes after it, as `insertBlock` does. Also the slash entry "Table" (`id` `table`), listed only where a table may go: not in a table cell, which holds one paragraph. |
| `addRowBefore()`, `addRowAfter()` | Adds a body row above or below the selected cells, announced (`tableRowAdded`, its number from 1, the header row included). `addRowBefore` is refused in the header row; both are refused at `maxRows`. |
| `addColumnBefore()`, `addColumnAfter()` | Adds a column before or after the selected cells: a header cell in the header row, body cells below; announced (`tableColumnAdded`); refused at `maxColumns`. |
| `deleteRow()` | Deletes the selected rows, announced (`tableRowDeleted`); refused when the selection touches the header row or holds every body row. |
| `deleteColumn()` | Deletes the selected columns, announced (`tableColumnDeleted`); refused when they are all the columns. |
| `deleteTable()` | Deletes the table around the selection; a table alone in its parent leaves an empty paragraph. |
| `setColumnAlign(align)` | Sets `align` (`'left'`, `'center'`, `'right'` or `null`) on every cell of the selected columns, header included; refused for another value. When the columns already have that alignment it is done, silently, without a transaction. Its slash entries are listed only where they would change something. |
| `goToCell(direction)` | Moves to the next (`1`) or previous (`-1`) cell, selecting its text; refused past the last or first cell. |

Every command that changes a table is one undo step and leaves a valid table (its check, the schema and prosemirror-tables' `TableMap`), or is refused; a refusal is announced (`tableRefused`) when a key or the slash menu runs it, not by `editor.can` or a refused `editor.run`. Each one is a slash entry listed in a table only, and only when it applies (`id` `tableAddRowBefore`, `tableAddRowAfter`, `tableAddColumnBefore`, `tableAddColumnAfter`, `tableDeleteRow`, `tableDeleteColumn`, `tableDeleteTable`, `tableAlignLeft`, `tableAlignCenter`, `tableAlignRight`, `tableAlignNone`).

| Key, in a table | Action |
|---|---|
| `Tab`, `Shift-Tab` | Next or previous cell, its text selected. `Tab` in the last cell adds a row, announced, and moves into it (at `maxRows` the refusal is announced and the caret stays). `Shift-Tab` in the first cell is not handled: the focus moves back. |
| `Enter` | The cell below, the caret at the end of its text, as in a spreadsheet; from the last row it adds a row, announced. With cells selected, below the anchor cell. A cell holds one paragraph, so Enter never splits it; it is also how a phone keyboard, which has no Tab, adds a row. |
| `Mod-Enter` | Leaves the table: a new empty paragraph right after it, the caret in it (also when a paragraph already follows). |
| `Shift-Enter` | A hard break in the cell, as everywhere. |
| Arrows | Move between cells, and leave the table at its edges onto the next block or a gap cursor (prosemirror-tables). |
| `Shift` and the arrows | Select cells from the edge of a cell, and extend a cell selection. |
| `Backspace`, `Delete` | With cells selected, clear them. In block mode (`./block-actions`), delete the whole table. |

The keys are the feature's (`Feature.keymap`): the host's `keymap` rebinds or frees them, none acts during a composition, and they do nothing in block mode. prosemirror-tables' own handlers (arrows, `Shift` and the arrows, `Backspace` and `Delete` on cells, triple click, the mouse's cell selection and the paste of cells) are rebuilt the same way: they do nothing during a composition, in block mode, or for a key the host binds or frees, and its `appendTransaction` skips a composition's transactions. No key uses Ctrl+Alt or Alt+Shift with the arrows, which screen readers use to read tables.

- **The way out (WCAG 2.1.2).** Tab and Enter move inside a table, so a keyboard user leaves it with the arrows (ArrowDown from the last row, ArrowUp from the first, ArrowLeft or ArrowRight at the first or last cell's edge) or with `Mod-Enter`; with [`./block-actions`](#block-actions-belisamacoreblock-actions), **Escape then Tab** leaves the editor, since block mode lets Tab through. As WCAG 2.1.2 asks for a way out that is not standard, state it in your page's help.
- **Cell selections and input methods.** A key down that types (a printable key without Ctrl or Cmd, `Process`, `Dead`, key code 229) while cells are selected first collapses the selection to the end of its anchor cell, a selection change only: typing or composing never clears the selected cells.
- **Pasting cells.** A slice of cells pasted in a table fills the cells from the selection, each taking the type of its row (header or body), and grows the table if needed; a paste that would pass `maxRows` or `maxColumns` is refused and announced (`tableRefused`).
- **Read-only region.** In read-only mode the feature's node view makes the wrapper `role="region"`, `tabindex="0"`, named by `tableRegion(rows, columns)`, so that a keyboard can scroll a wide table; these go when the editor becomes editable again (`setEditable`).
- **With lot 2.** A table is one block for block mode, the actions menu, the handle, drag and drop, duplicate and delete, also with the caret in a cell. `selectionInfo` reads a cell selection through its ranges: `from` and `to` span the selected cells, `marks` are those on all their text. A suggestion of `blocks` inside a table (between rows, or in a cell) is refused with the reason `'shape'`: suggestions work in a cell's paragraph.

- **Nodes.** `table` (`content: 'table_head table_row+'`, isolating, group `block`), `table_head` and `table_row` (rows of `table_header` and `table_cell`), `table_header` and `table_cell` (one `paragraph`, isolating). Each node has the `tableRole` that prosemirror-tables reads (`table_head` is declared before `table_row`, so its commands take `table_row` as the row type). Cells have the attributes `colspan` and `rowspan` (always 1), `colwidth` (always `null`), which prosemirror-tables expects, and `align`: `null`, `'left'`, `'center'` or `'right'`. Canonical JSON writes all four.
- **Checks.** JSON, `setJSON` and suggestion payloads refuse, with a `DocumentError`, a cell whose `colspan` or `rowspan` is not 1, whose `colwidth` is not `null` or whose `align` is another value, a ragged table (rows of different lengths), a table without a body row, and a table above `maxRows` or `maxColumns`. Markdown, HTML import and paste never throw: what is refused keeps its text.
- **Rendering.** `<div class="belisama-table"><table><tr><th scope="col" data-align="…">…</th></tr><tr><td data-align="…">…</td></tr></table></div>`: the rows sit directly in the table, the header cells have `scope="col"`, and the alignment is an attribute that the stylesheet reads, never a `style`. The wrapper scrolls a table wider than its column. A host that shows [`./html`](#html-for-the-server-belisamacorehtml) output read-only, where a table may be wider than its column, makes the wrapper a focusable, named region itself (`role="region"`, `tabindex="0"`, `aria-label`), so that a keyboard can scroll it; in the editor, the feature does it in read-only mode.
- **Markdown** (with [`./markdown`](#markdown-belisamacoremarkdown)). The table definition enables markdown-it's GFM `table` rule for the editor's codec only: without this entry, pipes stay text. Import: the header row, its alignment (`:--`, `:-:`, `--:`) on every cell of the column, and the body rows; a table with no body row gets one empty row. Export: the header row, a delimiter row from the header cells' alignment (`---` when none), then the body rows, one line per cell; a pipe is written `\|`, in code spans too. The round trip is exact, except three documented losses: a hard break in a cell is written as a space, spaces around a cell's text go (GFM trims them), and on import cells beyond the header's count go (GFM drops them). A body cell's own alignment, when it differs from its header cell's, is not written either.
- **HTML import and paste.** A pasted or imported `<table>` (with or without `thead`, `tbody` and `tfoot`) keeps its structure: its first row becomes the header row (`td` become `th`), a `colspan` or `rowspan` of *n* becomes *n* cells, the text in the first and the others empty (`0` or a value that is not a number counts as 1), rows are padded to the widest row, and a table of one row gets an empty body row. Alignment comes from `data-align`, a `text-align` declaration or the `align` attribute, and only `left`, `center` and `right` are kept. Several blocks in one cell are joined into its paragraph with hard breaks; a nested table, list or figure keeps its text. A table above the bounds becomes a paragraph of its text, one line per cell. As everywhere, handlers, scripts, styles and refused links are dropped. Blocks pasted into a cell are joined into its paragraph with hard breaks too; a slice that holds cells is left to the table's own paste (see *Pasting cells* above).
- **Styles.** In [`@belisama/core/style.css`](#styles-belisamacorestylecss): borders, a header background, `data-align`, and prosemirror-tables' `selectedCell` class as an outline; component tokens `--belisama-table-border` (default `--belisama-color-border`), `--belisama-table-header-background` (default `--belisama-color-raised`) and `--belisama-table-cell-selected` (default `--belisama-color-selection`).
- **One side effect on import.** Importing this entry imports prosemirror-tables, which registers its selection JSON id `cell` on prosemirror-state, as prosemirror-gapcursor, which the main entry loads, registers `gapcursor`. Nothing else happens on import. A tree that holds a second copy of prosemirror-tables (another version, for example through another editor's bundle) makes that import throw `RangeError: Duplicate use of selection JSON ID cell`: deduplicate it to one version (`npm dedupe`, or an `overrides` or `resolutions` entry for `prosemirror-tables`), as for any ProseMirror module.

## Slash menu

The menu is headless: belisama keeps its state, handles its keys and sets the ARIA attributes of the editable area; the host or an adapter renders the listbox from `onMenu` and `editor.menu.state()`.

- **Opening.** Typing `/` at the start of a text block or after white space (a hard break counts) opens the menu, outside inline code and code blocks, and never during a composition. `/` inside a word (`and/or`) stays text.
- **Query.** The text between `/` and the caret filters the entries by their label and keywords, ignoring case and accents (`legende` finds "Légende"), in registration order. The menu closes when the query starts with white space, when the caret leaves it, when `/` is deleted, on `Escape`, on `editor.menu.close()`, on `setJSON` (and so `setMarkdown`) and when the editable area loses the focus. Text is never removed by closing. Typing after a selection starts a new undo step.
- **Keys** (only while open, and never for a key flagged `isComposing`): `ArrowDown` and `ArrowUp` move the active entry and stop at the first and last one; `Enter` runs the active entry; `Escape` closes the menu and leaves `/query`. `Home`, `End` and every other key stay with the caret. With no result, `Enter` and the arrows go to the document. Focus stays in the editable area.
- **Selection.** `Enter` or `editor.menu.select(id)` (for a pointer click) removes `/query` and runs the entry's command in one transaction, which starts a new undo step: one undo brings back `/query`. `select` returns an `Outcome`: `refused` for an entry that is not listed, `queued` during a composition, and the queued selection runs on the range as it moved meanwhile.
- **Applicable entries.** An entry with `when(state)` is listed only when it holds on the state where the menu opens. An entry without it is listed except where no node from the caret's textblock up to its nearest isolating ancestor (that one included) can take one more node of the group `block` before or after its child on the caret's path, such as a table cell that holds one paragraph: there, the entries without `when`, which would insert a block after the cell's table, are hidden. In a quote's body, which takes more paragraphs, they stay listed (and insert after the quote, as before).
- **The type a block already has.** Choosing *Paragraph* in a paragraph, or *Heading n* in a heading of level n, removes `/query` and closes the menu, the block unchanged (one undo step brings `/query` back). The commands `setHeading` and the base keys keep refusing there.
- **Built-in entries**, in order: `paragraph`, `heading-<level>` for each allowed level, `blockquote`, `bullet-list`, `ordered-list`, `horizontal-rule`; their labels come from the strings.

| ARIA | While open | When closed |
|---|---|---|
| Editable area | Keeps `role="textbox"`; gains `aria-controls="<prefix>-menu"`, `aria-autocomplete="list"` and `aria-activedescendant="<prefix>-option-<id>"` when an entry is active. No `aria-expanded`. | The three attributes are removed. |
| `MenuState.attributes` (listbox) | `id="<prefix>-menu"`, `role="listbox"`, `aria-label` from `strings.menuLabel`. | Not rendered. |
| `MenuItem.attributes` (option) | `id="<prefix>-option-<id>"`, `role="option"`, `aria-selected` `true` for the active entry only. | Not rendered. |

The opening ("Insert menu, 9 results"), each change of the number of results and the closing are announced politely. A renderer keeps the focus in the editable area: it never focuses an option and prevents the default of `mousedown` on options. While the menu stays open, it keeps the same listbox element and updates the options in place, keyed by item id (as a keyed list does in a framework): when the listbox or the active option's elements are new at each key, a screen reader that follows `aria-activedescendant` takes them for a new list and says its name and size again before each option (Orca does).

<!-- example-prelude
import { createEditor, type MenuItem, type MenuState } from '@belisama/core'
declare const mount: HTMLElement
declare function render(menu: MenuState): void
declare const option: HTMLElement
declare const item: MenuItem
-->
```ts
const editor = createEditor({
  mount,
  onMenu: (menu) => render(menu), // the host draws the listbox at view.coordsAtPos(menu.from)
})
option.addEventListener('click', () => editor.menu.select(item.id))
```

## Styles: `@belisama/core/style.css`

```ts
import '@belisama/core/style.css'
```

Every rule is inside `@layer belisama`, so any unlayered rule of the host wins. The stylesheet holds the rules prosemirror-view and prosemirror-gapcursor require (copied under their MIT licence, whose notice it carries), and belisama's own:

- `.belisama-editor` (the editable area): never wider than its container; long words and addresses wrap (`overflow-wrap: anywhere`); images and videos shrink to fit. Mobile-first: no width breakpoint and no width above 320 CSS pixels.
- `.belisama-menu` and `.belisama-menu-option`: the classes that `MenuState.attributes` and `MenuItem.attributes` carry, for a renderer that applies them. Options are at least `--belisama-target-size` high; the active one has the accent colours, and an outline in forced-colors mode.
- `.belisama-live`: the visually hidden live region.
- The [placeholder](#placeholder), `.belisama-placeholder`: its `data-placeholder` text before the caret, muted, ignoring the pointer; hidden while the editable area has `data-belisama-composing`.
- Interim dictated text, `.belisama-dictation-interim`: muted and underlined with dots.
- Suggestions, never told apart by colour alone: `.belisama-suggestion-deleted` is struck through; `.belisama-suggestion-inserted` and `.belisama-suggestion-inserted-block` have a background and a bottom border, so that they differ from links; `.belisama-suggestion-stale` has dashed lines and muted text; `.belisama-suggestion-current` outlines the current suggestion while the caret is in it. In forced-colors mode the lines and the outline use system colours.

### Theming

belisama's look is a contract of CSS custom properties, in three levels:

1. **Brand tokens**: the host's own palette and fonts. belisama never reads them.
2. **Semantic tokens** (`--belisama-color-*`, `--belisama-radius`, `--belisama-space`, `--belisama-shadow`, `--belisama-target-size`, `--belisama-task-box`, `--belisama-code-wrap`): declared on `:root` with plain, accessible defaults. A host sets them from its brand tokens.
3. **Component tokens** (`--belisama-menu-*`, `--belisama-active-*`, `--belisama-suggestion-*`, `--belisama-dictation-*`, `--belisama-block-*`, `--belisama-table-*`): not declared. Rules read them with the semantic token as default, so a host can tune one component without touching the rest.

| Semantic token | Default (light, dark) | Used for |
|---|---|---|
| `--belisama-color-text` | `#1c1b19`, `#ecebe7` | Text of belisama's controls; the gap cursor |
| `--belisama-color-muted` | `#5f5b54`, `#a9a59c` | Secondary text of a host's kit; stale suggestions; interim dictated text |
| `--belisama-color-surface` | `#ffffff`, `#1f1f1d` | The editing surface of a host's kit (not read by core) |
| `--belisama-color-raised` | `#ffffff`, `#2a2a27` | Popups such as the slash menu |
| `--belisama-color-border` | `#8a857c`, `#77736b` | Boundaries of controls (at least 3:1 on the surface, WCAG 2.2 SC 1.4.11) |
| `--belisama-color-accent`, `--belisama-color-on-accent` | `#1d4ed8` on `#ffffff`; `#8fb0ff` on `#0b1530` | The active menu option |
| `--belisama-color-focus` | as the accent | Focus indicators of a host's kit; the current suggestion |
| `--belisama-color-selection` | as the accent | The outline of a selected node (instead of ProseMirror's `#8cf`, 1.6:1 on white) |
| `--belisama-color-block-selected` | as the accent | The outline of [block mode](#block-mode-and-keys)'s block (6.7:1 and 7.7:1 on the surface, WCAG 2.2 SC 1.4.11) |
| `--belisama-color-deleted` | `#b42318`, `#ff9b8f` | Deleted text of a suggestion (6.6:1 and 8.1:1 on the surface) |
| `--belisama-color-inserted`, `--belisama-color-inserted-surface` | `#1a7f37` on `#e6f4ea`; `#6fdd8b` on `#1e3a2a` | The bottom border and background of inserted text (the text stays `--belisama-color-text`) |
| `--belisama-radius`, `--belisama-space`, `--belisama-shadow` | `0.375rem`, `0.25rem`, a soft two-layer shadow | Corners, the spacing unit, popups |
| `--belisama-target-size` | `44px` | Minimum size of controls (WCAG 2.2 SC 2.5.5 level); a host may lower it to `24px`, the AA minimum of SC 2.5.8, under its own responsibility |
| `--belisama-task-box` | `1em` | The size of a [task item](#task-items)'s checkbox, which hangs before the text where the list marker would be, without changing the line height |
| `--belisama-code-wrap` | `pre-wrap` | How the lines of a code block (`@belisama/blocks`) wrap; `pre` keeps them whole and scrolls the block instead |

| Component token | Default |
|---|---|
| `--belisama-menu-background`, `--belisama-menu-color`, `--belisama-menu-border` | raised, text, border |
| `--belisama-menu-radius`, `--belisama-menu-shadow` | radius, shadow |
| `--belisama-active-background`, `--belisama-active-color` | accent, on-accent |
| `--belisama-suggestion-deleted-color` | deleted |
| `--belisama-suggestion-inserted-color`, `--belisama-suggestion-inserted-background`, `--belisama-suggestion-inserted-border` | text, inserted-surface, inserted |
| `--belisama-suggestion-stale-color`, `--belisama-suggestion-current-outline` | muted, focus |
| `--belisama-dictation-interim-color` | muted |
| `--belisama-placeholder-color` | muted |
| `--belisama-block-selected-outline` | block-selected |
| `--belisama-block-targeted-outline` | accent (the dashed outline of the block a hovered or focused handle moves) |
| `--belisama-drop-indicator` | accent (the bar of a block drag's drop indicator) |
| `--belisama-files-pending-color` | muted (the placeholder of files handed to the host) |
| `--belisama-table-border`, `--belisama-table-header-background`, `--belisama-table-cell-selected` | border, raised, selection (the cells of a [table](#tables-belisamacoretables)) |

**Light and dark.** The defaults use `light-dark()`, so they follow the page's `color-scheme`. A page that declares `color-scheme: light dark` follows the system; `light` or `dark` forces one.

**Several brands.** Tokens are inherited, so a brand applies to whatever element carries it, and two editors on one page can carry two brands:

```css
[data-brand="atelier"] {
  --belisama-color-accent: light-dark(#8a1c3b, #ff9fb8);
  --belisama-color-on-accent: light-dark(#ffffff, #2a0611);
  --belisama-radius: 0.75rem;
}
```

Give tokens plain values, or values from your own brand tokens. Do not define a belisama token from another belisama token on `:root` (`--belisama-color-focus: var(--belisama-color-accent)`): a custom property is resolved where it is declared, so a brand set on an inner element would not reach it. The stylesheet follows this rule itself, and FR-Y1's check enforces it. Typography and colours of the edited content are not set by belisama: they belong to the host. Texts and their language come from the strings port, so a brand can also have its own wording. The demo page (`scripts/ci-local.sh demo`) switches between three brands and the light, dark or system scheme; the agent computed the contrast of text, controls, focus, selection and boundaries of every combination at WCAG 2.2 AA or better; the full AA check of the page waits for the maintainer's manual checks.

The package lists `**/*.css` in `sideEffects`, so that bundlers keep the stylesheet when it is imported.

## Outline

`outline(state)` lists the document's headings for a host's table of contents or navigation pane, and `editor.focusHeading(pos)` takes the writer there. Both are headless: the host renders the list, for example as buttons in a `nav`, and renders it again from `onUpdate`.

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare const list: HTMLElement
-->
```ts
import { outline } from '@belisama/core'

list.replaceChildren(
  ...outline(editor.view.state).map((entry) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = entry.text
    button.addEventListener('click', () => editor.focusHeading(entry.pos))
    return button
  }),
)
```

- Each `OutlineEntry` has `level`, `text` (marks left out; `''` for an empty heading) and `pos`, the position just before the heading node. Headings inside quotes or lists are listed too, in document order.
- `focusHeading(pos)` puts the caret at the start of the heading's text, scrolls it into view, focuses the editor and announces `strings.headingFocused(level, text)` (`Heading 2: Methods` by default) in the polite live region, or through `onAnnounce`. It returns `refused` when no heading starts at `pos`.
- It is a selection change: it works in read-only mode, where moving around is reading, and during a composition it is `queued`; it then goes to the same heading, found again by its rank among the headings, even if the composed text moved it.

## Counts

`countText(doc)` counts a document's words and characters, for a host's status line or a length limit:

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare function show(text: string): void
-->
```ts
import { countText } from '@belisama/core'

const { words, characters } = countText(editor.view.state.doc)
show(`${words} words, ${characters} characters`)
```

- **Characters** are what a reader sees as one character: extended grapheme clusters (Unicode UAX #29), so `é` written with a combining accent, a flag or a family emoji is one. Spaces count, as in a press count of characters with spaces; line breaks and the boundaries between blocks do not.
- **Words** are runs of text between white space (no-break spaces included) that hold a letter or a digit, so `l’été` and `c’est-à-dire` are one word each, and `!` or `—` alone is none. Each Han, Hiragana or Katakana character is one word, as word processors count Chinese and Japanese; so is the prolonged sound mark `ー` (and its half-width form), while a voiced sound mark belongs to the character before it. Words never join across blocks or line breaks.
- The result does not depend on the runtime: no dictionary segmentation (ICU's depends on its version), and the grapheme rules of Unicode 17 give the same clusters in Bun, Node and Chromium (all 766 cases of `GraphemeBreakTest.txt`, measured). A runtime without `Intl.Segmenter` counts code points.
- Limit: Thai, Lao, Khmer and Myanmar text, written without spaces between words, counts one word per run.
- Every textblock counts, nested ones included (a list item, a quote, a figure's caption); an inline leaf node counts its `leafText` if its specification has one, and is otherwise a word boundary.

## Selection toolbar

`selectionInfo(editor)` gives what a floating selection toolbar shows: `{ empty, from, to, rect, marks, link }`. It only reads the state and the DOM, so it never dispatches and is safe during a composition (the rectangle may change as the text is composed). Call it from `onUpdate`; since `onUpdate` does not fire on blur, the host hides its toolbar on its own `focusout`:

<!-- example-prelude
declare const mount: HTMLElement
declare const toolbar: HTMLElement
declare function place(element: HTMLElement, left: number, top: number): void
declare function press(name: string, pressed: boolean): void
-->
```ts
import { createEditor, type Editor, selectionInfo } from '@belisama/core'

const update = (editor: Editor) => {
  const { rect, marks, link } = selectionInfo(editor)
  toolbar.hidden = rect === null
  if (rect === null) return
  place(toolbar, rect.left, rect.top) // or @floating-ui/dom, the host's choice
  press('strong', marks.includes('strong'))
  press('link', link !== null)
}
const editor = createEditor({ mount, onUpdate: update })

// onUpdate does not fire on blur: hide the toolbar when the focus leaves the editor and the toolbar.
mount.addEventListener('focusout', (event) => {
  const next = event.relatedTarget
  if (!(next instanceof Node && (mount.contains(next) || toolbar.contains(next))))
    toolbar.hidden = true
})
editor.view.dom.addEventListener('focusin', () => update(editor))
```

- `marks`: the names of the marks that are on, in the schema's order. For a caret, the stored marks (set by a toggle before typing) or else the marks at the caret; for a range, the marks present on **all** its text, with the same attributes, as a toggle button shows "on"; for a node selection, none.
- `link`: the `href` of the link that covers the whole selection (for a caret, the link at the caret), otherwise `null`.
- `rect`: a copy of a viewport rectangle (`left`, `top`, `right`, `bottom`, `width`, `height`). For a text range, the bounding box of a DOM `Range` from `from` to `to`, so a selection over several lines gives its real box (for a [table](#tables-belisamacoretables)'s cell selection, `from` and `to` span all its cells); for a node selection, the box of the node's element; `null` for an empty selection and after `destroy`.
- Focus is not part of it, and positioning is the host's: core neither places nor shows anything.

## Placeholder

`strings.placeholder` is the hint of an empty document, in the host's language; it is empty by default, so that nothing shows unless the host gives one:

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor } from '@belisama/core'

const editor = createEditor({ mount, strings: { placeholder: 'Write your article…' } })
```

While the document is one empty paragraph, that paragraph gets the class `belisama-placeholder` and `data-placeholder`, which the stylesheet draws before the caret, and the editable area gets `aria-placeholder`, which assistive technologies read. It is a decoration: nothing enters the document and nothing is dispatched for it, so `onChange`, `onUpdate` and the history never see it. It never shows next to composed text: from `compositionstart` the editable area carries `data-belisama-composing` until the composition ends, and the stylesheet hides the hint meanwhile.

## Read-only

`createEditor({ editable: false })` or `editor.setEditable(false)` makes the document read-only, for a published article, a review step or a host's lock:

- nothing the writer does changes the document: prosemirror-view leaves keys, typing, paste and drop to the browser, which cannot edit an element that is not `contenteditable`;
- `run`, `menu.select` and `runCommand` return `refused`, `can` returns `false`, and a transaction that changes the document is dropped, whoever dispatches it (`onChange` and `onUpdate` are not called for it); a selection change still applies, so the reader can move and select;
- `setJSON` still loads a document, as a viewer needs;
- the editable area keeps `role="textbox"` and its name, gets `aria-readonly="true"`, and `tabindex="0"`, so that it stays reachable by Tab and its text can be read and copied;
- `setEditable` waits for a composition to end, like any programmatic change (`queued`, then `onSettled` with the name `setEditable`); switching to read-only closes an open slash menu; `onUpdate` is called once when the state changes.

<!-- example-prelude
import type { NodeJSON } from '@belisama/core'
declare const mount: HTMLElement
declare const savedJSON: NodeJSON
-->
```ts
import { createEditor } from '@belisama/core'

const editor = createEditor({ mount, content: savedJSON, editable: false })
editor.setEditable(true) // 'done', or 'queued' during a composition
```

## Composition and accessibility

belisama never changes the document during an input-method composition: invalid input is still refused at once (it throws), and valid changes wait for the composition to end.

The editable area has the class `belisama-editor`, `role="textbox"`, `aria-multiline="true"` and the label of `strings.editorLabel` as its accessible name. Importing the package has no side effect: no global, no timer, no listener, no DOM change.

## Non-goals

- No framework: no Vue, no React. Framework code belongs in adapter packages.
- No `node:*` imports and no runtime-specific globals (`process`, `Buffer`, `Bun`).
- No network call, no telemetry, no AI client.
- No business rules: belisama provides mechanisms, and applications decide policies.
- No UI kit: the slash menu is headless and the stylesheet styles only what core renders. Toolbars, dialogs and the menu's look belong to the application, which can share core's theming tokens (decision of 2026-11-30, 10:17).
- No underline: the inline marks are `strong`, `em`, `code` and `link`, so a pasted underline is dropped (CommonMark has no underline, and on the web underlined text reads as a link). An application that needs one can add a mark with `defineMark` and its own Markdown rule. Known issue [#1](https://github.com/belenos-org/belisama/issues/1).
- No upload, storage or media handling: images and galleries come with `@belisama/blocks` (M2), and the application supplies the files and their addresses.
- No tables beyond what GFM can say: no merged cells, column widths, nested tables or several paragraphs in a cell, so that every table writes back to Markdown.
- No syntax highlighter: code blocks and the `codeHighlight` port live in `@belisama/blocks`, and the highlighter, its grammars and theme are the application's.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
