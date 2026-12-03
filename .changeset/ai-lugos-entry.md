---
"@belisama/ai": minor
---

Add the `@belisama/ai/lugos` entry (ADR 0005, amendment 11): `askFromLugos(model, options?)` turns a lugos `ModelPort` into an `AskPort` (instructions as the system message, the document's text as the user's, the answer's schema as a JSON response format, no tools; a stream that finishes for another reason than `stop`, or not at all, is refused), and `transcribeFromLugos(recogniser, options?)` turns a lugos `TranscriptionPort` into a `TranscribePort<Blob | Uint8Array>`. `@lugos/core` `^0.9.0` is an optional peer dependency that only this entry imports, for its types: a host without lugos installs and imports `@belisama/ai` as before.
