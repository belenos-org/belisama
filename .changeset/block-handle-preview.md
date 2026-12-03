---
"@belisama/core": minor
---

Block handle preview (M6-T19, ADR 0009 section 5, amendment of 2026-12-03): `blockActions(editor)` gains `preview(on)`, which a host calls from its handle's `pointerenter` and `focus` (`true`) and `pointerleave` and `blur` (`false`). While on, the handle's block carries the class `belisama-block-targeted`, a node decoration that follows the handle's block and ends with the handle state, in read-only and on destroy; nothing is dispatched during a composition. `style.css` draws it as a dashed outline with `--belisama-block-targeted-outline` (the accent by default; `Highlight` in forced colours), apart from block mode's solid outline.
