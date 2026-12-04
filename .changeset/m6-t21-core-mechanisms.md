---
"@belisama/core": minor
---

Mechanisms of ADR 0010, section 2, for lot 3's blocks: `Shift-Enter`, `Mod-Enter` (`insertHardBreak`), the list split, the list keys and the list commands are refused in a textblock whose spec has `code: true`, and the list keys and commands are refused when an isolating node, such as a table cell, lies between the caret and the nearest list. `SlashEntry` gains `when?(state)`: the slash menu lists an entry only where it holds, and hides the entries without `when` where nothing up to the caret's nearest isolating ancestor can take one more block, such as a table cell that holds one paragraph. New `isBlockMode(state)` in the main entry; in block mode, Tab and Shift-Tab go to the browser unless the host binds them, so Escape then Tab leaves the editor.
