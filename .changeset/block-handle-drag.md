---
"@belisama/core": minor
---

Block handle, drag and drop (M6-T14, ADR 0009 section 5) in `@belisama/core/block-actions`: `blockActionsFeature({ onHandle, gutter, schedule, delay })` reports a `HandleState` (`index`, `count`, `rect`, `canMoveUp`, `canMoveDown`, `attributes`) for the block under the pointer, or of block mode or the selection, and `null` in read-only; `blockActions(editor)` gains `startDrag(event)` and `endDrag()`; `dropBoundary(view, coords)` gives the boundary of a drop; a drop of that drag moves the block, or copies it with Ctrl (Alt on macOS), as one undo step, announced; the drop indicator is a node decoration, `belisama-drop-before` or `belisama-drop-after`, drawn with `--belisama-drop-indicator`. New string `blockHandle(position, count)`.
