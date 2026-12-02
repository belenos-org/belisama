---
"@belisama/core": patch
---

`@belisama/core/suggestions`: a suggestion that only inserts (an empty range) becomes stale when the text around it is deleted — across it, or on both sides by one transaction — instead of staying pending and inserting its text in an unrelated place; an undo that restores the text deleted across it makes it pending again.
