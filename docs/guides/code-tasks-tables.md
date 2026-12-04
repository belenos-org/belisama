# Code blocks, task lists and tables

Read the API in [core's README](../../packages/core/README.md#tasks-belisamacoretasks) and [blocks' README](../../packages/blocks/README.md#code-block); this guide shows how a host registers the three blocks of [ADR 0010](../decisions/0010-new-blocks.md), what their keys are and how to leave them, what Markdown keeps and loses, and what changes in read-only mode. The demo (`scripts/ci-local.sh demo`) shows all three, with a fake highlighter. Every example below is type-checked against the built packages.

| Block | Where | What you register |
|---|---|---|
| Code block | `@belisama/blocks` | `codeBlock(options?)`, a node definition (also returned by `blocks()`), and optionally `codeHighlight(highlighter)`, a feature |
| Task state | `@belisama/core` | nothing: `checked` on the built-in `list_item` is always there; without `./tasks` a task shows a disabled checkbox |
| Task interaction | `@belisama/core/tasks` | `tasksFeature(options?)`, a feature |
| Tables | `@belisama/core/tables` | `tables(options?)`, which gives `{ definitions, feature }` |

## Registering the three

<!-- example-prelude
import type { Highlighter } from '@belisama/blocks'
declare const mount: HTMLElement
declare const highlighter: Highlighter
-->
```ts
import { blocks, codeHighlight } from '@belisama/blocks'
import { createEditor } from '@belisama/core'
import { blockActionsFeature } from '@belisama/core/block-actions'
import { tables } from '@belisama/core/tables'
import { tasksFeature } from '@belisama/core/tasks'
import '@belisama/core/style.css'
import '@belisama/blocks/style.css'

const table = tables({ maxRows: 50 })
const editor = createEditor({
  mount,
  // blocks() holds the code block; a host that wants only it uses codeBlock() instead.
  extensions: [...blocks(), ...table.definitions],
  features: [
    codeHighlight(highlighter), // optional: the colours are the host's
    tasksFeature(),
    table.feature,
    blockActionsFeature(), // Escape then Tab leaves the editor from any of them
  ],
})
editor.run('setCodeBlock', 'ts')
```

Give the table definitions to `extensions` and the feature to `features`: the definitions alone give the schema, Markdown, HTML and paste, but no editing keys. Give the same `extensions` to [`./html`](../../packages/core/README.md#html-for-the-server-belisamacorehtml)'s `renderHTML` on your server, so that it renders code blocks and tables too; task items need nothing, being core's.

## Keys and ways out

Every key below is a definition's or a feature's, so your `keymap` option rebinds or frees it (see [core's README, *Host keymap*](../../packages/core/README.md#host-keymap)). None acts during a composition, and none in read-only mode.

| Where | Key | What it does |
|---|---|---|
| Code block | Enter, Shift-Enter | A newline, never a split |
| Code block | Enter on a third empty line | Removes the two empty lines and leaves the block: the way out on a phone keyboard |
| Code block | Mod-Enter | Leaves the block: a paragraph after it |
| Code block | ArrowDown at the end, ArrowUp at the start | A paragraph after or before the block when no textblock is there |
| Code block | Backspace at the start | The block becomes paragraphs, one per line, in one undo step |
| Code block | Tab | **Not handled**: the focus moves on (WCAG 2.1.2); with `indentWithTab: true`, Tab and Shift-Tab indent |
| Task item | Mod-Enter | Toggles the task (one undo step, announced); elsewhere Mod-Enter keeps its meaning |
| List item or paragraph | Mod-Shift-9 | Makes or unmakes a task |
| Table | Tab, Shift-Tab | Next or previous cell, its text selected; Tab in the last cell adds a row |
| Table | Enter | The cell below; from the last row, a new row |
| Table | Mod-Enter | Leaves the table: a paragraph after it |
| Table | Arrows | Move between cells and leave the table at its edges |
| Table | Shift and the arrows, Backspace, Delete | Select cells, then clear them |

**The ways out.** A keyboard user must never be trapped (WCAG 2.1.2). Tab already leaves a code block. In a table, Tab moves between cells, so the ways out are the arrows at the table's edges and Mod-Enter. With `codeBlock({ indentWithTab: true })`, Tab indents, so the way out is **Escape then Tab**, which needs `blockActionsFeature()`: in block mode, Tab always goes to the browser, from a list, a code block or a table. When your editor takes Tab, say so near it, for example in a help line: "In a code block or a table, press Escape then Tab to leave the editor."

**Making them.**

- Code block: the slash entry *Code block*, or ```` ``` ```` with an optional language then a space at the start of a paragraph, or `editor.run('setCodeBlock', language)`. There is no default key: Ctrl-Alt letters are AltGr on AZERTY, and Mod-Shift-c opens Chromium's inspector. Bind one in your `keymap` if your users want it.
- Task: `[ ] ` or `[x] ` at the start of a list item, `[ ] ` or `[] ` at the start of a paragraph (a one-item list), Mod-Shift-9, or `editor.run('setTask')`.
- Table: the slash entry *Table*, or `editor.run('insertTable', rows, columns)`. The other table commands are slash entries listed only inside a table, and only when they apply (`SlashEntry.when`).

## A language field of your own

Which languages exist is a policy, so belisama has no language picker: your toolbar asks, `setCodeLanguage` sets it. `can` tells whether the caret is in a code block. An invalid language (a space, a backtick, a colon, more than 32 characters) becomes `''`; restrict it further with the definition's `validate`.

<!-- example-prelude
import type { Editor } from '@belisama/core'
declare const editor: Editor
declare const field: HTMLInputElement
-->
```ts
// After each update (the editor's `onUpdate`): show the field only in a code block.
const parent = editor.view.state.selection.$from.parent
field.hidden = parent.type.name !== 'code_block'
if (!field.hidden && document.activeElement !== field) field.value = String(parent.attrs.language)

// On Enter in the field: set the language, then give the focus back to the editor.
field.addEventListener('change', () => {
  if (editor.run('setCodeLanguage', field.value.trim()) !== 'refused') editor.view.focus()
})
```

The code block's group is named from the language (*Code, ts*); give `codeBlock({ strings: { codeBlock } })` a function that maps your language ids to names, such as *Code, TypeScript*.

## The highlighter port

belisama brings no highlighter, grammar or theme. `codeHighlight(highlighter)` asks yours for spans and renders them as decorations; the document never changes. The port is synchronous:

```text
highlighter(text, language) => ReadonlyArray<{ from: number; to: number; className: string }>
```

`from` and `to` are offsets in the code block's text. belisama clamps them, drops a class name that is not one or more words of `A-Z a-z 0-9 _ -` separated by single spaces, highlights again only the blocks a transaction changed, and keeps the old highlighting during a composition, redrawing after `compositionend`. A highlighter that throws gives that block no colours, and editing goes on. A host that loads a grammar later calls `editor.run('refreshHighlight')`.

An adapter is a few lines of **host code**. For example, for a highlighter that gives a [hast](https://github.com/syntax-tree/hast) tree, as lowlight does (the types are declared here so that the sketch stands alone; lowlight is not a dependency of belisama):

<!-- example-prelude
type HastText = { type: 'text'; value: string }
type HastElement = {
  type: 'element'
  properties: { className?: readonly string[] }
  children: readonly HastNode[]
}
type HastNode = HastText | HastElement
declare const lowlight: {
  registered(language: string): boolean
  highlight(language: string, value: string): { children: readonly HastNode[] }
}
-->
```ts
import type { Highlighter, HighlightSpan } from '@belisama/blocks'

export const fromHast: Highlighter = (text, language) => {
  if (!language || !lowlight.registered(language)) return []
  const spans: HighlightSpan[] = []
  let offset = 0
  const walk = (nodes: readonly HastNode[]) => {
    for (const node of nodes) {
      if (node.type === 'text') {
        offset += node.value.length
        continue
      }
      const from = offset
      walk(node.children)
      const className = node.properties.className?.join(' ')
      if (className) spans.push({ from, to: offset, className })
    }
  }
  walk(lowlight.highlight(language, text).children)
  return spans
}
```

The classes are the highlighter's (`hljs-keyword`…); your stylesheet gives them colours. Read belisama's tokens there, as the demo does, so that brands and dark mode keep their contrast on `--belisama-code-background`, and give forced colours a plain `CanvasText`. Nested spans are fine: they become nested decorations.

## Markdown

With [`./markdown`](../../packages/core/README.md#markdown-belisamacoremarkdown), each block has a GFM mapping, exact on the round trip except for the losses listed.

| Block | Markdown | Losses |
|---|---|---|
| Code block | A backtick fence one longer than the longest run of backticks inside, the language as info string; fences of tildes and indented code are read too | The info string after its first word (`title="x"`); an invalid language is read as `''` |
| Task item | `* [ ] text`, `* [x] text`, `1. [x] text` | An empty task cannot be written in GFM: `* [ ]` comes back as text |
| Table | Header row, delimiter row (`---`, `:--`, `:-:`, `--:`), body rows, one line per cell; `\|` for a pipe, in code spans too | A hard break in a cell is written as a space; spaces around a cell's text go; on import, cells beyond the header's count go; a body cell's alignment that differs from its header cell's is not written |

Without the definitions, the same Markdown keeps its text: fences become paragraphs, pipes stay text. The task state is core's, so it always survives.

## Read-only

`editor.setEditable(false)` never lets belisama change the document; each block keeps what a reader needs.

- **Code block.** Lines wrap by default. With `--belisama-code-wrap: pre`, lines stay whole and the block scrolls; read-only, the node view then makes the `pre` a tab stop so that a keyboard can scroll it. In `./html` output, add `tabindex="0"` to the `pre` yourself when you use that token.
- **Tasks.** The checkboxes are disabled. A host that lets readers tick tasks passes `onReadOnlyToggle(index, checked)`: the checkboxes become enabled tab stops, a toggle calls the hook with the task's index in document order, and the document does not change. Your application decides, then loads its updated document with `setJSON`; focus returns to the checkbox of the same index.
- **Tables.** The feature makes the scrolling wrapper a named region (`role="region"`, `tabindex="0"`, *Table, 4 rows, 3 columns*), so that a keyboard can scroll a wide table; it goes away when the editor is editable again. In `./html` output that may be wider than its column, add these attributes to `div.belisama-table` yourself.

<!-- example-prelude
import type { Editor, NodeJSON } from '@belisama/core'
declare const mount: HTMLElement
declare const content: NodeJSON
declare function saveTick(index: number, checked: boolean): Promise<NodeJSON>
-->
```ts
import { createEditor } from '@belisama/core'
import { tasksFeature } from '@belisama/core/tasks'

const reader: Editor = createEditor({
  mount,
  content,
  editable: false,
  features: [
    tasksFeature({
      // The host decides: here its server records the tick and answers with the new document.
      onReadOnlyToggle: (index, checked) => {
        void saveTick(index, checked).then((next) => reader.setJSON(next))
      },
    }),
  ],
})
```

## Paste and HTML

A pasted `pre` becomes a code block with its newlines, its language from `data-language` or a `language-*` class. A pasted list item whose first element is a checkbox becomes a task, as GitHub writes it. A pasted `<table>` keeps its structure: its first row becomes the header row, merged cells are split, rows are padded, and several blocks in one cell are joined with hard breaks. Scripts, handlers, styles and refused links are dropped, as everywhere.

## One copy of prosemirror-tables

`./tables` is the only entry that loads `prosemirror-tables`, and importing it registers that module's selection JSON id `cell`, as `prosemirror-gapcursor` registers `gapcursor`. If your tree holds a second copy of `prosemirror-tables` (another version, pulled by another editor's bundle), importing `./tables` throws `RangeError: Duplicate use of selection JSON ID cell`. Deduplicate it to one version, with `npm dedupe` or an `overrides` (npm) or `resolutions` (Yarn) entry for `prosemirror-tables`, as for any ProseMirror module.

## Composition and theming

Every path that changes these blocks waits for the end of an input-method composition: input rules (with the dead backtick of AZERTY), the code block's keys and triple Enter, the task toggle by key or click, the table's keys, mouse and cell clearing, and highlighting. See [Composition safety](composition-safety.md#code-blocks-tasks-and-tables). The tokens of the three blocks are in [Theming](theming.md#code-blocks-tasks-and-tables).
