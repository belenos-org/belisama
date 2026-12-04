---
"@belisama/core": patch
---

Keep a table cell's link a link in Markdown after a cell or a line of a cell that ends with `!`: `./tables`' writer let the serializer read that `!` as the one before the link and wrote `![l](url)`, an image on re-import (or `\![l](url)`, an extra `!`, for a table at the start of the document). Each segment of a cell is now rendered after a space, as it stands in the line; the output is otherwise byte for byte the same.
