---
"@belisama/core": minor
---

Read-only mode (M6-T2): the `editable` option of `createEditor` and `editor.setEditable(editable)`, queued during a composition. While read-only, keys, typing and paste leave the document unchanged, `run`, `menu.select` and `runCommand` are refused, `can` is false, and a transaction that changes the document is dropped; `setJSON` still loads a document. The editable area keeps `role="textbox"`, gets `aria-readonly="true"` and `tabindex="0"`. A transaction dropped by a plugin's filter no longer calls `onChange` or `onUpdate`.
