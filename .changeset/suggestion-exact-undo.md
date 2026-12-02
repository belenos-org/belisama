---
"@belisama/core": patch
---

`@belisama/core/suggestions`: a suggestion whose edge was deleted is pending again only after undos that reverse exactly what was done at that spot; an undo restoring other text of the same length there no longer makes it pending on text it was not added on. An edge is also lost when text of the range next to it is replaced, and an insertion point as soon as text on either side of it is deleted. Changes that the history merges into one undo step, and changes made outside the history, leave such a suggestion stale.
