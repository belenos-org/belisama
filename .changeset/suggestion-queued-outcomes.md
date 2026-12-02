---
"@belisama/core": patch
---

`@belisama/core/suggestions`: a queued `applyAll` or `ignoreAll` refuses with the reason `stale` each id it reported as `queued` that is stale when it runs, so that every `queued` id ends with `applied`, `ignored` or `refused`.
