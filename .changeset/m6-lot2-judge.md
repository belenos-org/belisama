---
'@belisama/core': patch
---

Block actions, after the lot 2 judge (ADR 0009): the actions menu closes, focus back in the editor, when block mode ends (a selection moved by the host, read-only), so it never acts on another block; `setEditable(false)` ends block mode; while the menu is open the browser's context menu is prevented on the whole document; `startDrag` no longer throws when the handle's index is stale, and a change made before the next frame no longer makes it drag another block; a block key on a block that `movable` rejects announces the new `Strings.blockProtected()` ("This block cannot be changed"); a menu item no longer advertises in `aria-keyshortcuts` a default key that the host's `keymap` frees or rebinds, through the new `FeatureContext.hostKey(key)`. The README and the block actions guide explain how to free Escape in a dialog. `onMenu` is called only when the menu state changed, so read-only closes the menu with one call.
