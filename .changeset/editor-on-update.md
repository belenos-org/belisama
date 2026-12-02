---
"@belisama/core": patch
---

`createEditor` takes `onUpdate`, called once for each state the view takes (each dispatched transaction, selection moves included, and `setJSON`), not for the initial state nor after `destroy`: an adapter's toolbar follows the selection without listening to DOM events (ADR 0008, section 4). After `destroy`, `run`, `setJSON` and `menu.select` return `refused` and `can` returns `false`; `run` used to throw a `TypeError` from the destroyed view.
