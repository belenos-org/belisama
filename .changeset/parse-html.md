---
"@belisama/core": minor
---

HTML import (M6-T6): `parseHTML(editor, html)` returns the document that markup gives in the editor's schema, as canonical JSON for `setJSON`, through the schema's parse rules and the paste cleaning. The markup is parsed in an inert `DOMParser` document: no script runs, nothing is fetched and the page is not touched. A value that is not a string throws a `DocumentError`.
