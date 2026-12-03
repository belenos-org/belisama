---
"@belisama/core": minor
---

Placeholder (M6-T3): `strings.placeholder`, empty by default. On a document that is one empty paragraph, the paragraph gets the class `belisama-placeholder` and `data-placeholder`, drawn by the stylesheet, and the editable area gets `aria-placeholder`; nothing is dispatched for it. From `compositionstart` to the end of the composition the editable area carries `data-belisama-composing`, and the hint is hidden. Adds the component token `--belisama-placeholder-color` to the stylesheet.

A host that builds a whole `Strings` object, rather than a `Partial<Strings>`, adds `placeholder` (`''` keeps it off).
