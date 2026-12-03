---
"@belisama/core": minor
---

Outline (M6-T5): `outline(state)` returns the document's headings in order, nested ones included, as `OutlineEntry` (`level`, `text`, `pos`), and `editor.focusHeading(pos)` moves the caret to the start of a heading, scrolls, focuses the editor and announces `strings.headingFocused(level, text)` politely; it works in read-only mode and is queued during a composition. A host that builds a whole `Strings` object adds `headingFocused`.
