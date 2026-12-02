---
"@belisama/core": minor
---

New entry `@belisama/core/dictation` (ADR 0005, section 6): `dictationFeature()` for `createEditor({ features })` and `dictation(editor)`, whose `DictationController` shows interim text in a text-only widget (`interim`), inserts final text at a bookmark mapped through every transaction in one transaction and one undo step (`commit`), and clears or ends it (`cancel`, `destroy`), through the composition guard. A selected node is never replaced; text with a line break is refused. Adds the class `belisama-dictation-interim` and the component token `--belisama-dictation-interim-color` to the stylesheet. No audio capture, recogniser or network call.
