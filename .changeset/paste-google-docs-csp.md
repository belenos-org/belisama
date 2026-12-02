---
"@belisama/core": patch
---

Paste: the `<b style="font-weight: normal">` wrapper of Google Docs is recognised from its `style` attribute rather than from `element.style`, which stays empty in a page whose Content-Security-Policy forbids inline styles; in such a page, everything pasted from Google Docs was made strong.
