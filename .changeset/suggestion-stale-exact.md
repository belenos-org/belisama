---
"@belisama/core": patch
---

`@belisama/core/suggestions`: a stale suggestion is `pending` again only when its whole mapped range holds the slice it was added on. It no longer grows with text typed at its edges nor matches its text elsewhere in that grown range, which let an apply replace the wrong text (`one three five` with `three` → `four`, made stale by typing `threee`, applied as `one foure five`). An edge deleted with the text around it comes back only through an undo that restores that very span; a redo or text typed again does not bring it back.
