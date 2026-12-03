---
'@belisama/core': minor
---

Add the headless block actions menu to `@belisama/core/block-actions` (ADR 0009, section 4): `blockActions(editor)` gains `open`, `state`, `move`, `select`, `close` and `keydown`; `blockActionsFeature({ onMenu, items })` pushes the menu state and adds the host's items; Shift-F10 and ContextMenu open the menu; block mode is kept while the menu has the focus. `FeatureContext` gains `run` and `can`, and `Strings` gains `blockActionsLabel`, `blockMoveUp`, `blockMoveDown`, `blockDuplicate`, `blockDelete` and `blockSelect`.
