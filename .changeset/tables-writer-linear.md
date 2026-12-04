---
"@belisama/core": patch
---

Write Markdown tables in time linear in the table: `./tables`' writer rendered each cell on the whole Markdown written before the table and copied it back once or twice per cell, so `getMarkdown` grew with cells × document length. Each cell is now rendered on a one-character stand-in for that Markdown and only its own text is read back. The output is byte for byte the same, except that a cell's link after a cell ending in `!` can no longer turn the last character before the table into a backslash.
