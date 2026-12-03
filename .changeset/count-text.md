---
"@belisama/core": minor
---

Word and character counts (M6-T4): `countText(doc)` returns `{ words, characters }` (type `TextCount`), the same in every runtime. Characters are extended grapheme clusters, spaces included, without line breaks or block boundaries; a word is a run between white space that holds a letter or a digit, and each Han, Hiragana or Katakana character is one word.
