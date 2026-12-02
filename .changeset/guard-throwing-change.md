---
"@belisama/core": patch
---

The composition guard settles a queued change that throws as `refused` and runs the rest of the queue; the first error is thrown afterwards in a microtask. It used to stop the queue until the next exit from a composition, without `onSettled`, and surface in a later, unrelated call.
