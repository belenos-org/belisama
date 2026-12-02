---
"@belisama/core": patch
---

Paste: bold and italic `<span>` styles (`font-weight` 500 and above or `bold`, `font-style: italic`), as Google Docs writes them, are also read from the `style` attribute; in a page whose Content-Security-Policy forbids inline styles, `element.style` stays empty and they were lost.
