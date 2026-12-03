---
"@belisama/core": minor
---

Block mode and the default block keys in `@belisama/core/block-actions` (ADR 0009, section 3): block mode's block gets the class `belisama-block-selected` (an outline through the new semantic token `--belisama-color-block-selected` and the component token `--belisama-block-selected-outline`) while the selection stays unchanged; it ends, announcing `blockReleased`, on typed text, a composition, a paste, a click, a blur, a foreign selection change, Escape and the caret keys, which then act as usual. The feature binds Escape (`selectBlock`, or end block mode), Mod-Shift-ArrowUp and -ArrowDown and Delete and Backspace (in block mode only) and Mod-Shift-d (always) through `Feature.keymap`, so the host's `keymap` rebinds or frees each; `blockActionsFeature({ keys: false })` binds none. The block of a node selection is the selected node's.
