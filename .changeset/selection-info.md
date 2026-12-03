---
"@belisama/core": minor
---

Selection-toolbar state (M6-T10, ADR 0009 section 6): `selectionInfo(editor)` returns `{ empty, from, to, rect, marks, link }` (types `SelectionInfo`, `SelectionRect`), read without dispatching, also during a composition. `marks` are the stored or caret marks of a caret, the marks on all the text of a range and none for a node selection; `link` is the `href` of the link covering the whole selection; `rect` is the box of a DOM `Range` over a text range (multi-line included), the node's box for a node selection, and `null` for a caret.
