---
'@belisama/core': minor
---

Add the `@belisama/core/tasks` entry: `tasksFeature({ strings, onReadOnlyToggle })` gives task items an enabled native checkbox (out of the tab order, named, with a hit area of `--belisama-target-size`), the commands `toggleTask` (one undo step, announced), `setTask` and `unsetTask`, the keys `Mod-Enter` (toggles a task, a hard break elsewhere) and `Mod-Shift-9` (makes or unmakes a task), the input rules `[ ] `, `[x] ` and `[] `, and, in read-only mode, an optional host hook that reports a reader's toggle without changing the document (ADR 0010, section 4). Its texts, `defaultTaskStrings`, are not part of core's `Strings`.
