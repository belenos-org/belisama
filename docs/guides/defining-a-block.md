# Defining a block

Read [core's README](../../packages/core/README.md) for the API; this guide shows how the pieces fit.

belisama ships generic blocks only (`@belisama/blocks`: figure, gallery, quote, embed, code block; `@belisama/core/tables` for tables, see [Code blocks, task lists and tables](code-tasks-tables.md)). A block that belongs to your product — an artwork card, an event, a venue — lives in **your** application and uses the same public API as `@belisama/blocks` does: `defineNode` from `@belisama/core`. There is no private hook.

This guide builds two blocks: an atomic *note* (attributes only) and a *callout* that holds paragraphs. Every example below is type-checked against the built packages by `scripts/check-readmes.ts`.

## An atomic block

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor, defineNode, insertNode } from '@belisama/core'

export const note = defineNode({
  name: 'note',
  spec: {
    group: 'block',
    atom: true,
    attrs: { text: { default: '' } },
    parseDOM: [{ tag: 'aside.note', getAttrs: (dom) => ({ text: dom.textContent ?? '' }) }],
    toDOM: (node) => ['aside', { class: 'note' }, String(node.attrs.text)],
  },
  markdown: 'fenced', // written as a ```belisama:note fence holding the node's JSON
  validate: ({ text }) => (typeof text === 'string' && text.trim() !== '' ? null : 'text is empty'),
  commands: { insertNote: (text: string) => insertNode('note', { text }) },
  slash: [
    {
      id: 'note',
      label: 'Note',
      keywords: ['remark', 'aside'],
      command: insertNode('note', { text: 'New note' }),
    },
  ],
})

// `mount` needs an id (it prefixes every id the editor creates), or pass `idPrefix`.
const editor = createEditor({ mount, extensions: [note] })
editor.run('insertNote', 'Check the dates') // 'done', 'queued' or 'refused'
```

What each part does:

- **`name`** must be new: a name already used by a built-in (`paragraph`, `heading`, …) or another definition is a `ConfigurationError` at `createEditor`, before the DOM is touched.
- **`spec`** is a ProseMirror `NodeSpec`. `toDOM` must return the **array form** and stay inside a restriction that lets the same definition render on a server: no `style`, no `on*` handler, no `script`, `iframe` or other element that runs code or loads something, no `src` unless the attribute is declared as an image resource (below). `createEditor` renders a sample node with default attributes and refuses a definition outside the restriction with a `ConfigurationError`; every later render is checked too: loading or inserting a node whose render breaks it is refused, and any other render throws.
- **`markdown`** is mandatory, so that Markdown export never loses a block silently. `'fenced'` is lossless for any block node; a mapping onto CommonMark or a custom one is also possible (core's README, *Markdown*).
- **`validate`** returns `null` or a short reason. A document holding an invalid node is refused whole by `setJSON`; a command that would create one is refused; a pasted one is dropped, its text kept.
- **`check`** (optional) receives the whole node, content included, and returns `false` to refuse it: a rule on the node's shape, such as "at most two paragraphs", that attributes alone cannot express. It is called wherever `validate` is, with the same effects; Markdown and HTML import keep the text of a refused node.
- **`commands`** are factories of ProseMirror commands, run with `editor.run(name, ...args)`. They go through the composition guard (see [Composition safety](composition-safety.md)).
- **`slash`** adds entries to the headless slash menu. Choosing one replaces `/query` and runs the command as one undo step. The label may be a function of the strings, for translation. An entry may add `when(state)`: it is then listed only where it holds (below).

## A block with content

A block that holds other nodes is inserted with `insertBlock`, which builds the node from the editor's schema and can put the caret inside it:

<!-- example-prelude
declare const mount: HTMLElement
-->
```ts
import { createEditor, defineNode, insertBlock } from '@belisama/core'

const LEVELS = ['info', 'warning'] as const

export const callout = defineNode({
  name: 'callout',
  spec: {
    group: 'block',
    content: 'paragraph+',
    isolating: true, // core's keys never merge it with its neighbours
    attrs: { level: { default: 'info' } },
    parseDOM: [
      {
        tag: 'div.callout',
        getAttrs: (dom) => ({ level: dom.getAttribute('data-level') ?? 'info' }),
      },
    ],
    toDOM: (node) => ['div', { class: 'callout', 'data-level': String(node.attrs.level) }, 0],
  },
  markdown: 'fenced',
  validate: ({ level }) =>
    LEVELS.includes(level as (typeof LEVELS)[number]) ? null : 'unknown level',
  commands: {
    insertCallout: (level: string) =>
      insertBlock(
        (schema) => {
          const paragraph = schema.nodes.paragraph?.create()
          return paragraph ? (schema.nodes.callout?.create({ level }, paragraph) ?? null) : null
        },
        'inside', // the caret goes into the new callout's first paragraph
      ),
  },
})

const editor = createEditor({ mount, extensions: [callout] })
editor.run('insertCallout', 'warning')
```

`insertBlock` refuses when the builder returns `null` or when the node fails a validator. Inside an isolating node that cannot hold the new block (a caption), the block goes after it, never inside.

## Where an entry applies, and the shape of a node

A slash entry is listed wherever the menu opens, except inside a node that can hold no other block, such as a table cell, which holds one paragraph: there, an entry without `when` would insert its block after the table, so it is hidden. `when(state)` decides it yourself, on the state where the menu opens. A `check(node)` refuses a shape that attributes cannot express:

<!-- example-prelude
-->
```ts
import { defineNode, insertBlock } from '@belisama/core'

export const steps = defineNode({
  name: 'steps',
  spec: {
    group: 'block',
    content: 'paragraph+',
    isolating: true,
    parseDOM: [{ tag: 'div.steps' }],
    toDOM: () => ['div', { class: 'steps' }, 0],
  },
  markdown: 'fenced',
  // At most nine steps, on every path: JSON, setJSON, insertion and suggestions.
  check: (node) => node.childCount <= 9,
  slash: [
    {
      id: 'steps',
      label: 'Steps',
      // Listed only at the top level, never inside another block.
      when: (state) => state.selection.$from.depth === 1,
      command: insertBlock((schema) => {
        const paragraph = schema.nodes.paragraph?.create()
        return paragraph ? (schema.nodes.steps?.create(null, paragraph) ?? null) : null
      }, 'inside'),
    },
  ],
})
```

A node whose spec has `code: true`, as the code block of `@belisama/blocks`, is a **code textblock**: core's hard break, list split and list keys decline in it, so Enter can insert a newline there even inside a list item. Give the same flag to a code node of your own.

## A custom Markdown mapping

`'fenced'` is lossless; a custom mapping writes real Markdown. `parse` maps markdown-it's tokens to prosemirror-markdown specifications, `serialize` writes the node with a `MarkdownWriterState` (`write`, `ensureNewLine`, `closeBlock`, `renderInline`, and `out`, what is written so far, so an entry that may not import prosemirror-markdown can render inline content and read it back). `enable` turns on a GFM rule of markdown-it, `'table'` or `'strikethrough'`, for the codec of every editor that registers the definition only: `./tables` uses it, and without such a definition pipes stay text.

For example, a strikethrough mark of your own, written `~~text~~` (belisama does not ship one yet):

<!-- example-prelude
-->
```ts
import { defineMark } from '@belisama/core'

export const strike = defineMark({
  name: 'strike',
  spec: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
  markdown: {
    enable: ['strikethrough'], // markdown-it then gives s_open and s_close tokens
    parse: { s: { mark: 'strike' } },
    serialize: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  },
})
```

## Resources: images and links

A node attribute that holds a URL is declared, so that core checks it on every path (JSON, commands, paste, Markdown, server HTML):

- `resources: { src: 'image' }`: the attribute passes core's image check (`http`, `https`, relative, raster `data:` images, plus the editor's `imageProtocols`), and only such a definition may write `src`, only on an `img` element.
- `resources: { url: 'link' }`: the attribute is `null` or passes the link check (`http`, `https`, `mailto`, relative, plus `linkProtocols`). It gives no right to write `src`.

To narrow further — only your own media host, say — add a `validate` that refuses the rest. belisama never decides which addresses are acceptable for your product; it gives you the hook.

## A node view

A node view replaces a node's DOM in the editor only (the server renderer keeps `toDOM`). It is plain DOM, and it changes the document through `context.run`, which goes through the composition guard:

<!-- example-prelude
-->
```ts
import { type NodeViewFactory } from '@belisama/core'

export const noteView: NodeViewFactory = (context) => {
  const dom = document.createElement('aside')
  dom.className = 'note'
  dom.textContent = String(context.node.attrs.text)
  return { dom }
}
// createEditor({ mount, extensions: [note], nodeViews: { note: noteView } })
```

Give every control a node view creates an accessible name, keep it reachable by keyboard, and never move focus away without returning it. The figure of `@belisama/blocks` is a worked example: labelled fields, a polite status region, Escape back to the caption.

## Checklist

- The block works with the keyboard alone, including its slash entry and any fields.
- Its strings come from your application (translatable), not hard-coded in the DOM.
- Its JSON round-trips: `getJSON()` then `setJSON()` gives the same document, and so do Markdown export and import.
- Its `validate` refuses what your product must never store.
- It loads nothing by itself: images come from the document's addresses, embeds from your embed policy ([Ports and policies](ports-and-policies.md)).
