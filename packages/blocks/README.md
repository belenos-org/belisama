# @belisama/blocks

> **Status: pre-alpha, not published.** Milestone M2 is in progress ([plan](../../docs/context/plan.md#m2--specification), [ADR 0004](../../docs/decisions/0004-blocks-design.md)). This README grows with each block; the figure is the first (M2-T5).

## Purpose

The generic blocks of an article — a figure, a gallery, a quote with attribution and an embed — for the belisama editor, made only with the public extension API of `@belisama/core`. No network: images, links and players come from the host through ports.

## Install

```sh
npm install @belisama/core @belisama/blocks
```

## Minimal example

```ts
import { createEditor } from '@belisama/core'
import { figure } from '@belisama/blocks'
import '@belisama/core/style.css'
import '@belisama/blocks/style.css'

const editor = createEditor({
  mount: document.querySelector('#article')!,
  extensions: [
    figure({
      // The host's own dialog; belisama never uploads or fetches anything.
      pickImages: async () => [{ src: '/media/cat.png', alt: 'A cat on a mat', caption: 'Tom' }],
    }),
  ],
})
editor.run('insertFigure', { src: '/media/sea.jpg', alt: 'The sea at dawn' })
```

## Figure

A figure is an image, its caption and an optional credit: `figure.belisama-figure > img + figcaption`, the caption in `span.belisama-figure-caption` and the credit in `small.belisama-figure-credit`.

- **Attributes.** `src` (checked by core's image check: `http`, `https`, relative, raster `data:` images, plus the editor's `imageProtocols`), `alt` (required, not blank), `credit` (text, `''` by default), `width` and `height` (positive whole numbers, or `null`). An invalid figure is refused on every path: JSON, commands, paste and Markdown. A host narrows this further with `validate`, which runs after the block's own checks.
- **Alternative text is required** (WCAG 1.1.1). An image without alternative text is dropped when pasted or imported, its surrounding text kept: images copied from word processors often have none. This is a documented loss.
- **Editing.** The caption is edited in place; it is isolating, so core's keys never merge it with its neighbours or split it into a list. Enter in a caption makes a paragraph after the figure; Shift-Enter breaks the caption. Under the caption, the node view shows labelled fields for the alternative text and the credit. They are tab stops only while one of them has focus: Tab from the caption, or from the selected figure, focuses the alternative-text field; Escape returns to the end of the caption. A field commits on `change` or Enter, never during a composition, as its own undo step; while the alternative text is blank, the field is marked invalid and described by an error message, and a blank value is never committed: the last valid text comes back.
- **Loading.** The node view's image has `referrerpolicy="no-referrer"`, `loading="lazy"` and `decoding="async"`. Images in the document are loaded by the browser from the addresses the document holds; a host that wants to block remote images restricts `src` with `validate`.
- **Image picker.** With `pickImages`, the slash menu has an *Image* entry. Choosing it removes `/query` at once, asks the picker once, and inserts the first image it returns at the selection of that moment, as one undo step, through the composition guard; a cancel (an empty list) leaves only the removal. Focus returns to the editor.
- **Markdown.** A paragraph that holds a single image becomes a figure: `![alt](src "caption")`, escaped so that it reads back the same. Losses: the caption's marks and line breaks, the credit, and the dimensions. An image inside text stays text, as in core.

## API surface

| Name | Kind | Description |
|---|---|---|
| `packageName` | constant | `'@belisama/blocks'`. |
| `figure(options?)` | function | The figure's node definition, for `extensions`. Commands `insertFigure(image)` and `setFigure(attrs)`; the slash entry `image` when `pickImages` is given. |
| `FigureOptions` | type | `{ strings?, pickImages?, validate? }`: the block strings, core's `ImagePicker` port, and a host `Validator` run after the block's own checks. |
| `insertFigure(image)` | function | A command that inserts the figure of an `ImageChoice` at the selection, never inside a caption; refused when the image is invalid. |
| `setFigure(attrs)` | function | A command that sets attributes of the selected figure, or of the figure holding the caret; refused when the result is invalid. |
| `figureNode(schema, image)` | function | The figure node of an `ImageChoice` for `schema`, or `null` when an attribute is missing; check it with core's `nodeRefusal`. |
| `BlockStrings`, `defaultBlockStrings` | type, constant | The strings of the blocks (`figureAlt`, `figureAltRequired`, `figureCredit`, `slashImage`) and their English defaults; each factory takes a partial set. |

The port types (`ImageChoice`, `ImagePicker`) are exported by `@belisama/core`.

## API surface

| Name | Kind | Description |
|---|---|---|
| `packageName` | constant | `'@belisama/blocks'`. |

## Non-goals

- No upload, storage, resizing or image processing: the host's image picker returns addresses.
- No player, frame or remote request: an embed is a link unless the host's embed policy supplies an element.
- No product block (artwork, event, venue, review): those belong to the host, on the same public API.

## Licence

CeCILL-C v1.0. See [LICENSE](../../LICENSE).
