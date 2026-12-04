---
"@belisama/blocks": minor
---

New `codeHighlight(highlighter)` feature (ADR 0010, section 3): the host's synchronous `Highlighter` (`(text, language) => ReadonlyArray<HighlightSpan>`, `{ from, to, className }`) colours code blocks through inline decorations with checked class names, clamped spans and no `style`; a highlighter that throws or returns no array leaves its block plain. Only the code blocks a transaction changed are highlighted again, never during a composition (after `compositionend`), and `editor.run('refreshHighlight')` highlights every block again without changing the document or the history. `@belisama/blocks` now depends on `prosemirror-view` (core's range).
