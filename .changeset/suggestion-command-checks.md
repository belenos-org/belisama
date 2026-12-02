---
"@belisama/core": patch
---

`@belisama/core/suggestions`: a command made once and checked before it runs, as a toolbar button, acts on the suggestion current when it runs; a check bound it to the suggestion current when checked. Only a check made during a composition binds it now, for the queued call. `applyAll` and `ignoreAll` no longer refuse, after such a check, ids they never reported `queued`.
