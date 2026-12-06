# @belisama/blocks

## 0.2.0

### Minor Changes

- 80fd748: New code block (ADR 0010, section 3): `codeBlock(options?)`, also part of `blocks()`, a `code_block` node of plain text with a checked `language` (refused when invalid in JSON and suggestions, normalised to `''` from Markdown, HTML, paste, the input rule and commands; the host narrows it with `validate`). Made by the slash entry *Code block*, by ```` ```lang ```` and a space, or by Enter after ```` ```lang ```` in a plain paragraph; commands `setCodeBlock`, `setCodeLanguage` and `codeToParagraphs`. Inside: Enter and Shift-Enter insert a newline, a triple Enter or `Mod-Enter` leaves the block, ArrowDown and ArrowUp add a paragraph where no textblock follows or precedes, Backspace at the start makes one paragraph per line; Tab is left to the browser unless `indentWithTab` is set. Markdown fences and indented code are read as code blocks and written as backtick fences; a pasted `pre` keeps its lines. A node view names the block for assistive technologies (`BlockStrings.codeBlock`, new with `slashCodeBlock`), and the stylesheet wraps lines unless `--belisama-code-wrap: pre`. Breaking for `blocks()` users: imported Markdown fences now become code blocks instead of paragraphs. `@belisama/blocks` now depends on `prosemirror-inputrules` (core's range).
- 560d76f: New `codeHighlight(highlighter)` feature (ADR 0010, section 3): the host's synchronous `Highlighter` (`(text, language) => ReadonlyArray<HighlightSpan>`, `{ from, to, className }`) colours code blocks through inline decorations with checked class names, clamped spans and no `style`; a highlighter that throws or returns no array leaves its block plain. Only the code blocks a transaction changed are highlighted again, never during a composition (after `compositionend`), and `editor.run('refreshHighlight')` highlights every block again without changing the document or the history. `@belisama/blocks` now depends on `prosemirror-view` (core's range).

### Patch Changes

- b4f9a7a: Documentation for code blocks, task lists and tables (ADR 0010): the package READMEs state lot 3's status, link the new guide to code blocks, task lists and tables, and list the tables and highlighting non-goals.
- 1eb84e8: Fixes after the lot 3 judge (ADR 0010). `@belisama/core/tables`: `setColumnAlign(align)` with the alignment the selected columns already have is done, silently and without a transaction, instead of refused with the `tableRefused` announcement; its slash entries are still listed only where they would change something. `@belisama/blocks`: a code block's `white-space` falls back to `pre-wrap` when `--belisama-code-wrap` is not defined, for a host that loads the blocks stylesheet without core's.
- Updated dependencies [0670692]
- Updated dependencies [d515944]
- Updated dependencies [7edc9f0]
- Updated dependencies [2f39a98]
- Updated dependencies [a56ea06]
- Updated dependencies [73ec6d9]
- Updated dependencies [821a191]
- Updated dependencies [9e430c0]
- Updated dependencies [4412c07]
- Updated dependencies [f1b597c]
- Updated dependencies [8772db7]
- Updated dependencies [93d5857]
- Updated dependencies [7499a3d]
- Updated dependencies [36a6103]
- Updated dependencies [1ae915c]
- Updated dependencies [2236b32]
- Updated dependencies [1ffabaf]
- Updated dependencies [3f0b9e4]
- Updated dependencies [f66e89a]
- Updated dependencies [3b98cd0]
- Updated dependencies [08c0cc6]
- Updated dependencies [c848612]
- Updated dependencies [7929654]
- Updated dependencies [80fd748]
- Updated dependencies [73b1be7]
- Updated dependencies [cf9310a]
- Updated dependencies [6231bb5]
- Updated dependencies [b4f9a7a]
- Updated dependencies [1eb84e8]
- Updated dependencies [b62afb7]
- Updated dependencies [92f1d02]
- Updated dependencies [a89449c]
- Updated dependencies [cb3a626]
- Updated dependencies [edc2d98]
- Updated dependencies [f783741]
- Updated dependencies [c9fa4dc]
- Updated dependencies [cf59a0d]
- Updated dependencies [09b7a9f]
- Updated dependencies [43faec7]
- Updated dependencies [f65741e]
- Updated dependencies [5d4aff8]
- Updated dependencies [99bfadb]
- Updated dependencies [dc85291]
- Updated dependencies [271a44a]
- Updated dependencies [4ce99d7]
- Updated dependencies [771a73c]
- Updated dependencies [a092fba]
- Updated dependencies [2e5d46d]
- Updated dependencies [6345e6c]
  - @belisama/core@0.2.0

## 0.1.0

### Minor Changes

- First public release: the figure (with required alternative text, caption and credit), the gallery, the quote with attribution and the embed (a link, with an optional host embed policy), built on `@belisama/core`'s public extension API, with the image picker, embed picker and embed policy supplied by the host.

### Patch Changes

- Updated dependencies
  - @belisama/core@0.1.0
