---
"@belisama/core": patch
---

Paste: a `<b>` whose style attribute sets `font-weight` to `normal !important`, `lighter` or a number below 500 (such as `400`) is no longer read as strong, as `font-weight: normal` already was.
