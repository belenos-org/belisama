---
"@belisama/core": patch
---

`@belisama/core/suggestions`: used directly as ProseMirror commands with a view during a composition, `addSuggestions`, `ignoreSuggestion`, `ignoreAll`, `nextSuggestion` and `previousSuggestion` dispatch nothing and return `false`, and a stale `applySuggestion` reports nothing; `applySuggestion` and `applyAll` are still queued through the guard. `editor.run` is unchanged.
