---
'@belisama/core': minor
---

Add the `@belisama/core/files` entry: `filesFeature({ accept, maxSize, onFiles, preferFiles })` takes the files dropped or pasted on the editor, hands the accepted ones to a host port and inserts the blocks it answers, parsed through the schema, at a placeholder's top-level boundary as one undo step (ADR 0009, section 7). New strings `filesPending`, `filesInserted` and `filesRefused`.
