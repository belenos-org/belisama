---
"@belisama/core": minor
---

Host keymap (M6-T7): the `keymap` option of `createEditor` binds keys to commands by name, with arguments (`['setHeading', 2]`), before core's own keys, replacing core's binding of the same key, or removes core's binding of a key with `false`, leaving it to the browser and the host. An unknown command name, a binding of another kind or a key name prosemirror-keymap refuses is a `ConfigurationError`. New type `KeyBinding`.
