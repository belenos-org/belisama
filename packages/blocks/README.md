# @belisama/blocks

> **Status: pre-alpha, `0.x`.** Every minor version may break the API until `1.0`; see [CHANGELOG.md](https://github.com/belenos-org/belisama/blob/main/packages/blocks/CHANGELOG.md). Milestone M2: automated part done ([M2 report](https://github.com/belenos-org/belisama/blob/main/docs/reports/m2-report.md)); its exit waits for the maintainer's manual check MC-3 and acceptance ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m2--specification), [ADR 0004](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0004-blocks-design.md)). Milestone M6, lot 3 ([ADR 0010](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0010-new-blocks.md)): the code block and the `codeHighlight` port are written, tested and shown in the demo, after the `0.1.0` tag, so they come with the next minor version; the lot waits for an independent judge and the maintainer's manual check MC-8. The [guide to code blocks, task lists and tables](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md) shows a host registering them.

## Purpose

The generic blocks of an article — a figure, a gallery, a quote with attribution, an embed and a code block — for the belisama editor, made only with the public extension API of `@belisama/core`. No network: images, links and players come from the host through ports.

## Install

```sh
npm install @belisama/core @belisama/blocks
```

`@belisama/core` is a peer dependency: the host installs it once, beside `blocks`, so that both share one copy of the editor. Upgrade the two together; they always carry the same version.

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
- **Paste.** A pasted `img` becomes a figure only when it stands alone in its block, possibly inside inline wrappers that hold only it (`<p><span><img></span></p>`), empty wrappers beside it not counting; an image in a line of text — an emoji, an icon, a tracking pixel — is dropped and the line stays whole. A foreign `figure` is read as one figure only when it holds an image, wrappers without text of their own (`a`, `span`, `div`) and a `figcaption`; otherwise its parts are read one by one. Blocks pasted into a caption become its text, one after another with a space between: the caption is never split and no image is copied into it.
- **Editing.** The caption is edited in place; it is isolating, so core's keys never merge it with its neighbours or split it into a list. Enter in a caption makes a paragraph after the figure; Shift-Enter breaks the caption. Beside the figure (outside it, so that its `figcaption` stays its last child), the node view shows labelled fields for the alternative text and the credit; the alternative-text label carries a visible *(required)* marker, hidden from screen readers, which hear `aria-required`. They are tab stops only while one of them has focus: Tab from the caption, or from the selected figure, focuses the alternative-text field; Escape returns to the end of the caption. A field commits on `change` or Enter, never during a composition, as its own undo step; while the alternative text is blank, the field is marked invalid and described by an error message in a polite status region, and a blank value is never committed: the last valid text comes back, the message staying until the next edit to say why. In the editor, an empty caption keeps the height of a touch target.
- **Loading.** The node view's image has `referrerpolicy="no-referrer"`, `loading="lazy"` and `decoding="async"`. Images in the document are loaded by the browser from the addresses the document holds; a host that wants to block remote images restricts `src` with `validate`.
- **Image picker.** With `pickImages`, the slash menu has an *Image* entry. Choosing it removes `/query` at once, asks the picker once, and inserts the first image it returns at the selection of that moment, as one undo step, through the composition guard; a cancel (an empty list) leaves only the removal. Focus returns to the editor.
- **Markdown.** A paragraph that holds a single image becomes a figure: `![alt](src "caption")`, escaped so that it reads back the same — Markdown punctuation in the alternative text, backslashes and `&` everywhere, quotes in the caption. Losses: the caption's marks, the credit and the dimensions; line breaks in the caption or the alternative text become spaces; markdown-it percent-encodes what an address may not hold (a space becomes `%20`, a backslash `%5C`). An image inside text stays text, as in core.

## Gallery

A gallery is a named group of figures: `div.belisama-gallery` with `role="group"` and an `aria-label` from the strings (*Image gallery* by default). It needs the figure's definition in the same editor.

- **Content.** Figures only, possibly none. The figure's attributes are required, so ProseMirror never creates one by itself: text typed or pasted between two figures splits the gallery rather than making an empty figure. An empty gallery is valid (it is saved, rendered and read back), but commands never create one, and Backspace or Delete on the only figure of a gallery removes the gallery.
- **Captions.** Enter in a caption of a gallery makes a paragraph after the gallery.
- **Image picker.** With `pickImages`, the slash menu has a *Gallery* entry. It asks the picker for several images (`{ multiple: true }`) and inserts a gallery of the valid ones, as one undo step; when none is valid, or on a cancel, nothing is inserted beyond the removal of `/query`.
- **Markdown.** A fenced block, ```` ```belisama:gallery ````, holding the gallery's canonical JSON: lossless, but not readable as Markdown images.

## Quote with attribution

A quotation and who said it, on the WHATWG pattern: `figure.belisama-quote > blockquote.belisama-quote-body + figcaption.belisama-quote-attribution`. `quote()` returns three node definitions — `quote`, `quote_body` (paragraphs, with an optional source address `cite`) and `quote_attribution` (inline text with marks) — so spread it: `extensions: [...quote()]`. A plain Markdown `>` quote stays core's `blockquote`.

- **Source.** `cite` is `null` or a link target that passes core's link check with the editor's `linkProtocols`, on every path; the HTML renderer writes it as the `cite` attribute of the `blockquote`. A host narrows it further with `validate`, which receives `{ cite }`.
- **Parsing.** Only the classes above are read as a quote, and the body and attribution only inside it: a foreign `<figure>` with a `<figcaption>`, or a stray `blockquote.belisama-quote-body`, stays what core makes of it.
- **Keys.** Enter in the empty last paragraph of the body moves the caret to the end of the attribution (removing that paragraph unless it is the only one); Enter in the attribution makes a paragraph after the quote; Backspace at the start of an empty quote removes it. The quote and its attribution are isolating: Backspace and Delete never merge them with their neighbours, and headings, lists and quotes cannot be made in the body (paragraphs only).
- **Slash entry.** *Quote with attribution* inserts an empty quote with the caret in its body.
- **Markdown.** A fenced block, ```` ```belisama:quote ````, holding the quote's canonical JSON: lossless.

## Embed

An embed is a page — a video, a map, a post — that belisama shows as a **link**, everywhere it renders: `figure.belisama-embed > a.belisama-embed-link`, whose text is the title or else the address. belisama never creates an `iframe`, a player or anything that loads.

- **Address.** `url` is required and passes core's link check with the editor's `linkProtocols`, on every path; `title` is text (`''` by default). A host narrows the addresses further with `validate` (for example, its own video host only).
- **Embed policy** (editor only). With `embedPolicy`, the node view asks the host for an element for the embed's address — a player, a preview card — and shows it above the link; `null` (or a failing policy) leaves the link alone. The policy receives only addresses that passed the checks; it runs again when the address changes, and the element's `destroy` is called whenever it goes (a new address, the node removed, the editor destroyed). The editor leaves the element's events to it. The element is the host's: it must not trap the keyboard (WCAG 2.1.2) and decides what it loads. The HTML renderer always writes the link only.
- **Embed picker.** With `pickEmbed`, the slash menu has an *Embed* entry. Choosing it removes `/query` at once, asks the picker once, and inserts the chosen page at the selection of that moment, as one undo step; a cancel (`null`) inserts nothing.
- **Markdown.** A fenced block, ```` ```belisama:embed ````, holding the embed's canonical JSON: lossless.
- **Paste.** A pasted `figure.belisama-embed` with a link is read back; when the link's text is the address, the title is `''`. An embed whose address is refused leaves its text, as a refused link does.
- **Clicks.** In the editor, a plain click on the link edits rather than leaving the page; a modified or middle click is left to the browser.

## Code block

Plain text in a monospace block, with an optional language: `pre.belisama-code[data-language] > code.language-<x>`, with `spellcheck="false"` and `translate="no"` (ADR 0010, section 3). The node is `code_block`: text only (`text*`), no marks, `code: true`, `defining`, one attribute `language` (`''` by default; `data-language` and the class are left out when it is empty). `codeBlock(options?)` returns its definition; `blocks()` includes it.

```ts
import { createEditor } from '@belisama/core'
import { codeBlock } from '@belisama/blocks'

const editor = createEditor({
  mount: document.querySelector('#article')!,
  // A host that offers its own list of languages narrows them with `validate`.
  extensions: [codeBlock({ validate: ({ language }) => (language === 'cobol' ? 'not here' : null) })],
})
editor.run('setCodeBlock', 'ts')
```

- **Options.** `strings` (the slash label `slashCodeBlock` and the group name `codeBlock(language)`), `validate` (the host's rule, given `{ language }` after the block's own pattern) and `indentWithTab` (off by default, see *Keys*).
- **Language.** `''` or a word of 1 to 32 characters matching `^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$`: no space, backtick, colon or line break, so that a language can never break a Markdown fence or name a `belisama:` block. JSON and suggestion payloads with an invalid language, or one the host's `validate` refuses, are refused with core's `DocumentError` (a suggestion with `schema`). Markdown, HTML, paste, the input rule and command arguments read foreign text: an invalid language there becomes `''` and the code is kept.
- **Making one.** The slash entry *Code block* (`code-block`, listed only where a code block can go); typing ```` ``` ```` and an optional language, then a space, at the start of a paragraph (in a list item's first paragraph, which must stay a paragraph, the code block goes after it in the item); Enter after ```` ```lang ```` alone in a plain paragraph. In a list item, core's list split takes Enter first: use the space there (a recorded limit). Backspace right after the space undoes the rule. There is no default key: Ctrl-Alt letters are AltGr on AZERTY, and `Mod-Shift-c` opens Chromium's inspector.
- **Commands.** `setCodeBlock(language?)` turns the selected textblocks into one code block, their lines joined by newlines (a hard break becomes a newline, marks are dropped), refused in captions and where a code block cannot go; without an argument a code block keeps its language. `setCodeLanguage(language)` sets the language of the code block holding the selection. `codeToParagraphs()` turns it into one paragraph per line. Each is one undo step and is queued during a composition.
- **Keys** inside a code block, ignored during a composition and in read-only mode; the host's `keymap` may rebind or free each of them:
  - Enter and Shift-Enter insert a newline (never a hard break, never a split of the block or of a list item);
  - Enter at the end of a block that already ends with two newlines removes them and leaves the block into a new paragraph, in one undo step: the way out on a phone keyboard;
  - `Mod-Enter` leaves the block into a new paragraph after it, from anywhere in it (core's `exitCode`);
  - ArrowDown at the end of a code block that no textblock follows, and ArrowUp at the start of one that no textblock precedes, insert an empty paragraph after or before it, at the same depth, since a textblock gets no gap cursor;
  - Backspace at the start turns the block into paragraphs, one per line, in one undo step: no text is lost;
  - **Tab is not handled**, so focus moves on (WCAG 2.1.2). With `indentWithTab: true`, Tab inserts two spaces at the caret, or indents every line the selection touches, and Shift-Tab removes up to two leading spaces from those lines; the way out is then Escape then Tab, which needs `blockActionsFeature` from `@belisama/core/block-actions` (in block mode Tab always goes to the browser). A host that turns it on states that way out near the editor, as WCAG 2.1.2 asks for a non-standard exit.
- **Markdown.** Fences of backticks or tildes and indented code are read as code blocks; the language is the first word of the info string, the rest of it (`title="x"`, line ranges) is a documented loss. Export always writes a backtick fence one longer than the longest run of three or more backticks inside (at least three), the language as the info string, then the text exactly, blank lines at either end included. A `belisama:` fence that core cannot read as its block becomes a code block whose language is `''` (its language is invalid); a valid one stays its block. Without `codeBlock`, fences stay paragraphs of their text, as in core.
- **Paste and HTML.** A pasted `pre` becomes a code block with its newlines and spaces, its `br` and line-level elements (`div`, `p`) as newlines and everything else as plain text, highlighting spans included; its language comes from `data-language`, else from a `language-*` class on the `pre` or its `code`. Inside a code block, ProseMirror pastes plain text only, CRLF as LF. VS Code's own clipboard format (`vscode-editor-data`) is a later task.
- **Accessibility.** `pre` and `code` may not be named, so the node view wraps the `pre` in `div.belisama-code-view[role=group]`, named by `codeBlock(language)` (*Code* or *Code, ts* by default; a host may map language ids to names), and renames it when the language changes. The HTML renderer writes the `pre` alone.
- **Styles.** Lines wrap by default (`white-space: var(--belisama-code-wrap)`, core's token, `pre-wrap` by default, and `overflow-wrap: anywhere`), so a narrow screen never scrolls sideways. `--belisama-code-wrap: pre` keeps lines whole and scrolls the block; in read-only mode the node view then makes the `pre` a tab stop (`tabindex="0"`), so that a keyboard can scroll it. It reads the block's computed `white-space` (`pre` or `nowrap`) when the view is created, updated, or the editor's editable state changes; a token changed at another moment is seen at the next of these. A host that shows `./html` output with that token adds `tabindex="0"` to its `pre` itself. Component tokens: `--belisama-code-background` (default `--belisama-color-raised`), `--belisama-code-color`, `--belisama-code-border` and `--belisama-code-radius`, each falling back to core's semantic token.
- **Highlighting** is not part of this block: see *Code highlighting*. The [guide](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md) has the keys and ways out in one table, a language field of the host's, and Markdown's losses beside those of tasks and tables.

## Code highlighting

Highlighting is the host's (ADR 0010, section 3). `codeHighlight(highlighter)` is a feature, for `createEditor({ features })`, that colours code blocks with the host's highlighter: belisama brings no highlighter, grammar or theme.

```ts
import { createEditor } from '@belisama/core'
import { codeBlock, codeHighlight, type Highlighter } from '@belisama/blocks'

// A tiny highlighter: each keyword of a short list gets the class `tok-keyword`.
const keywords: Highlighter = (text) =>
  [...text.matchAll(/\b(?:const|let|function|return)\b/g)].map((match) => ({
    from: match.index,
    to: match.index + match[0].length,
    className: 'tok-keyword',
  }))

const editor = createEditor({
  mount: document.querySelector('#article')!,
  extensions: [codeBlock()],
  features: [codeHighlight(keywords)],
})
// Later, once a grammar has loaded:
editor.run('refreshHighlight')
```

- **The port.** `Highlighter` is `(text, language) => ReadonlyArray<HighlightSpan>`, synchronous; a `HighlightSpan` is `{ from, to, className }`, offsets in the code block's text. An adapter for lowlight, refractor or Shiki is a few lines of host code that turns their trees or tokens into spans (the [guide](https://github.com/belenos-org/belisama/blob/main/docs/guides/code-tasks-tables.md#the-highlighter-port) sketches one for a hast tree); none of them is a dependency of belisama.
- **What belisama does with the spans.** They become inline decorations (`span` elements with that `class`, never a `style`); the document is not changed. A class name must match `^[A-Za-z0-9_-]+( [A-Za-z0-9_-]+)*$` (several names separated by single spaces), otherwise the span is dropped. Offsets are clamped to the text, and empty or inverted spans are dropped. A highlighter that throws or returns something other than an array gives no highlighting for that block, and editing goes on. The theme is the host's stylesheet.
- **When.** Every code block is highlighted when the editor is created and when `setJSON` loads a document; after that, only the code blocks a transaction changed (their text or language) are highlighted again. During a composition the highlighting is kept as it was, mapped through the changes, and the changed blocks are highlighted after `compositionend` (or at the next change once the composition is over).
- **`refreshHighlight`.** `editor.run('refreshHighlight')` highlights every block again, for a host whose grammars load asynchronously; it does not change the document and adds no undo step. Like every command, it is queued during a composition and refused in read-only mode, where `editor.setJSON(editor.getJSON())` highlights every block again.

## API surface

| Name | Kind | Description |
|---|---|---|
| `packageName` | constant | `'@belisama/blocks'`. |
| `blocks(options?)` | function | The definitions of the five blocks, to spread into `extensions`. `BlocksOptions` is `{ strings?, pickImages?, pickEmbed?, embedPolicy?, indentWithTab? }` (`indentWithTab` goes to the code block); for a host validator, use the block's own factory instead. |
| `figure(options?)` | function | The figure's node definition, for `extensions`. Commands `insertFigure(image)` and `setFigure(attrs)`; the slash entry `image` when `pickImages` is given. |
| `FigureOptions` | type | `{ strings?, pickImages?, validate? }`: the block strings, core's `ImagePicker` port, and a host `Validator` run after the block's own checks. |
| `insertFigure(image)` | function | A command that inserts the figure of an `ImageChoice` at the selection, never inside a caption; refused when the image is invalid. |
| `setFigure(attrs)` | function | A command that sets attributes of the selected figure, or of the figure holding the caret; refused when the result is invalid. |
| `figureNode(schema, image)` | function | The figure node of an `ImageChoice` for `schema`, or `null` when an attribute is missing; check it with core's `nodeRefusal`. |
| `gallery(options?)` | function | The gallery's node definition, for `extensions`, after `figure()`. Command `insertGallery(images)`; the slash entry `gallery` when `pickImages` is given. |
| `GalleryOptions` | type | `{ strings?, pickImages?, validate? }`, as for the figure; `validate` receives the gallery's attributes (it has none) and may refuse galleries altogether. |
| `insertGallery(images)` | function | A command that inserts a gallery of the valid `ImageChoice`s at the selection, never inside a caption; refused when none is valid. |
| `quote(options?)` | function | The quote's three node definitions, to spread into `extensions`. Commands `insertQuote()` and `setQuoteSource(cite)`; the slash entry `quote`. |
| `QuoteOptions` | type | `{ strings?, validate? }`; `validate` receives the body's attributes, `{ cite }`, after the link check. |
| `insertQuote()` | function | A command that inserts an empty quote at the selection, never inside a caption, with the caret in its body. |
| `setQuoteSource(cite)` | function | A command that sets the source address of the quote around the selection, or removes it with `null`; refused when the address fails the link check or `validate`. |
| `embed(options?)` | function | The embed's node definition, for `extensions`. Commands `insertEmbed(choice)` and `setEmbed(choice)`; the slash entry `embed` when `pickEmbed` is given. |
| `EmbedOptions` | type | `{ strings?, pickEmbed?, embedPolicy?, validate? }`: the block strings, core's `EmbedPicker` and `EmbedPolicy` ports, and a host `Validator` run after the link check and the embed's own. |
| `insertEmbed(choice)` | function | A command that inserts the embed of an `EmbedChoice` (`{ url, title? }`) at the selection, never inside a caption; refused when it is invalid. |
| `setEmbed(choice)` | function | A command that replaces the address and title of the selected embed; refused when the result is invalid. |
| `codeBlock(options?)` | function | The code block's node definition, for `extensions`. Commands `setCodeBlock(language?)`, `setCodeLanguage(language)` and `codeToParagraphs()`; the slash entry `code-block`. |
| `CodeBlockOptions` | type | `{ strings?, validate?, indentWithTab? }`: the block strings, a host `Validator` given `{ language }` after the block's own pattern, and Tab indentation (off by default). |
| `setCodeBlock(language?)` | function | A command that turns the selected textblocks into one code block; an invalid language becomes `''`; refused in captions and where a code block cannot go. |
| `setCodeLanguage(language)` | function | A command that sets the language of the code block holding the selection; an invalid one becomes `''`. |
| `codeToParagraphs()` | function | A command that turns the code block holding the selection into paragraphs, one per line. |
| `codeHighlight(highlighter)` | function | A feature, for `features`, that renders the host highlighter's spans in code blocks as inline decorations. Command `refreshHighlight`. |
| `Highlighter`, `HighlightSpan` | type | `(text, language) => ReadonlyArray<HighlightSpan>`, synchronous; `{ from, to, className }`, offsets in the block's text. |
| `BlockStrings`, `defaultBlockStrings` | type, constant | The strings of the blocks (`figureAlt`, `figureRequired`, `figureAltRequired`, `figureCredit`, `galleryLabel`, `slashImage`, `slashGallery`, `slashQuote`, `slashEmbed`, `slashCodeBlock`, and the function `codeBlock(language)`) and their English defaults; each factory takes a partial set. |

The port types (`ImageChoice`, `ImagePicker`, `EmbedChoice`, `EmbedPicker`, `EmbedPolicy`) are exported by `@belisama/core`.

## Non-goals

- No upload, storage, resizing or image processing: the host's image picker returns addresses.
- No player, frame or remote request: an embed is a link unless the host's embed policy supplies an element.
- No product block (artwork, event, venue, review): those belong to the host, on the same public API.
- No syntax highlighter, grammar or theme, and no code editor (CodeMirror) inside the code block.

## Licence

CeCILL-C v1.0. See [LICENSE](https://github.com/belenos-org/belisama/blob/main/LICENSE).
