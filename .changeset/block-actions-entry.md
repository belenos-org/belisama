---
"@belisama/core": minor
---

New entry `@belisama/core/block-actions` (ADR 0009, sections 1 and 2): `blockActionsFeature({ movable })` for `createEditor({ features })` and `blockActions(editor)`. The feature registers `selectBlock(index?)` (block mode, a plugin state mapped through every transaction), `moveBlockUp`, `moveBlockDown`, `moveBlockTo(boundary)`, `duplicateBlock(boundary?)` and `deleteBlock`, which act on the top-level block of block mode or of the selection, each as one undo step through the composition guard, refused in read-only and for a block that `movable` rejects, and announced. New `Strings`: `blockMoved`, `blockNotMoved`, `blockDuplicated`, `blockDeleted`, `blockSelected`, `blockReleased`.
