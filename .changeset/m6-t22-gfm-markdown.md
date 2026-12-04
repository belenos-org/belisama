---
"@belisama/core": minor
---

GFM in `@belisama/core/markdown` (M6-T22, ADR 0010 sections 4 and 5): task items are read from and written as `* [ ] a` and `1. [x] b` on the built-in list item's `checked` state (an empty task is a documented loss); `CustomMarkdown` gains `enable` (`'table'`, `'strikethrough'`), which gives the codec its own markdown-it instance built from prosemirror-markdown's tokenizer constructor, raw HTML still off; the new type `MarkdownWriterState` types what a custom node writer may use of the serializer state (`out`, `write`, `ensureNewLine`, `closeBlock`, `renderInline`).
