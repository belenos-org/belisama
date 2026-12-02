---
"@belisama/core": patch
---

Dictation: a whole-document selection (Ctrl+A) is now replaced by one paragraph holding the committed text, as typing would replace it, instead of the text being appended at the end; `interim` is refused, rather than `done` without a widget, when the document has no textblock to show it in.
