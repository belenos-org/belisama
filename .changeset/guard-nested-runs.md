---
"@belisama/core": patch
---

A change queued during a composition that runs another change through the guard (`runCommand`) now runs it at once, as part of itself, instead of first running the changes queued after it.
