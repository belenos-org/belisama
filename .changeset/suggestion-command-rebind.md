---
"@belisama/core": patch
---

`@belisama/core/suggestions`: `applySuggestion()` and `ignoreSuggestion()` made once and used again, as in a keymap, act on the current suggestion each time; they kept acting on the first one they found.
