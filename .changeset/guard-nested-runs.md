---
"@belisama/core": patch
---

A change queued during a composition that runs another change through the guard (`runCommand`) before it has dispatched anything runs it at once, as part of itself, instead of first running the changes queued after it. Any other change requested while the queue is replayed — by the host from `onChange`, `onSettled` or an event callback, or by the running change after it has dispatched — is `queued` after the changes queued before it, and settled in request order.
