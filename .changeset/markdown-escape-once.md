---
"@belisama/core": patch
---

Markdown export escapes a `>` at the start of a line once (belisama-gu0): a paragraph, heading, list item, quote or table cell whose text starts with `>` was written `\\> x`, which read back with a visible backslash. It is now written `\> x`, and the round trip keeps the text. `<`, `>` and `&` stay escaped everywhere, so no raw HTML or entity is produced.
