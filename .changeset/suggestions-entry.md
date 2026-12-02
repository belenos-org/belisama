---
"@belisama/core": patch
---

New entry `@belisama/core/suggestions` (ADR 0005): `suggestions()` for `createEditor({ features })`, the command `addSuggestions`, `suggestionsOf(state)`, and the types `Suggestion`, `SuggestionEvent`, `SuggestionInfo`. Suggestions are checked, held and shown as a diff of text-only decorations, mapped through every change, and stale while their range differs from the slice they were added on. Adds the dependency `prosemirror-changeset` (`^2.4.6`), loaded by this entry only.
