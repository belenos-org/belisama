---
'@belisama/core': patch
'@belisama/blocks': patch
---

Fixes after the lot 3 judge (ADR 0010). `@belisama/core/tables`: `setColumnAlign(align)` with the alignment the selected columns already have is done, silently and without a transaction, instead of refused with the `tableRefused` announcement; its slash entries are still listed only where they would change something. `@belisama/blocks`: a code block's `white-space` falls back to `pre-wrap` when `--belisama-code-wrap` is not defined, for a host that loads the blocks stylesheet without core's.
