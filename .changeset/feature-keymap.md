---
"@belisama/core": minor
---

Feature keys (M6-T9, ADR 0009): a `Feature` may declare `keymap`, ProseMirror commands by key. They come after the host's `keymap` option, which rebinds them or frees them with `false`, and before core's frame, definitions and base keys; none runs during a composition. Features binding the same key are tried in `features` order. A refused key name or a value that is not a command is a `ConfigurationError` naming the feature.
