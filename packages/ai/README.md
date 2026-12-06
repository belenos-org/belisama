# @belisama/ai

> **Status: pre-alpha, private.** Not published yet: `@belisama/ai` is not part of the `0.1.0` and `0.2.0` releases of `@belisama/core` and `@belisama/blocks`, and its first release comes later, at the maintainer's decision. Milestone M5 ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m5--specification), [ADR 0005](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0005-suggestions-dictation-ai.md), section 7, [M5 report](https://github.com/belenos-org/belisama/blob/main/docs/reports/m5-report.md)): written and tested, and used by the repository's demo with a fake model; the agent's part is done and judged, and its report is accepted (2026-12-02); the maintainer's manual check MC-4 is still open. It needs a version of `@belisama/core` with `./suggestions` and `./dictation`, which `0.2.0` is the first to have. Its `./lugos` entry, for hosts that use [lugos](https://github.com/belenos-org/lugos), came with plan task M5-T9 (ADR 0005, amendment 11).

## Purpose

Optional adapters between a model or a speech recogniser — which the host supplies — and the suggestions and dictation of `@belisama/core`. It turns a model's structured answer into suggestions anchored by quoting the document, and a transcript into dictated text. It has no prompt, provider, key or policy of its own, and opens no connection: the model and the recogniser are **ports**, functions that the host constructs, typically calls to its own back end. Nothing else in belisama depends on it.

## Install

```sh
npm install @belisama/core @belisama/ai
```

Not on npm yet (see the status above). `@belisama/core` is a peer dependency. `@lugos/core` is an **optional** peer dependency, needed only by the `@belisama/ai/lugos` entry: a host without lugos installs and imports `@belisama/ai` as it is, and no other AI SDK is ever needed.

```sh
npm install @lugos/core   # only to use @belisama/ai/lugos
```

## Minimal example

<!-- example-prelude
declare const mount: HTMLElement
declare function callMyBackEnd(body: object, signal: AbortSignal): Promise<unknown>
-->
```ts
import { createEditor } from '@belisama/core'
import { suggestions } from '@belisama/core/suggestions'
import { type AskPort, requestSuggestions } from '@belisama/ai'

const editor = createEditor({ mount, features: [suggestions()] })

// The host's port: its own back end calls the model it chose, with the schema as structured output.
const ask: AskPort = ({ instructions, text, schema, signal }) =>
  callMyBackEnd({ instructions, text, schema }, signal)

const { suggestions: list, refused } = await requestSuggestions({
  ask,
  instructions: 'Suggest shorter wordings. Quote the text you change exactly.',
  state: editor.view.state,
  idPrefix: 'shorter-1', // ids are shorter-1-0, shorter-1-1, …: one prefix per request
})
editor.run('addSuggestions', list) // core checks them again, shows them, and the person decides
console.log(`${refused.length} item(s) of the answer refused`)
```

## API surface

| Export | Kind | Description |
|---|---|---|
| `answerSchema`, `JsonSchema`, `JsonValue` | constant, types | The frozen JSON Schema of the answer expected from a model: `{ suggestions: [{ quote, replacement, label? }] }`, every field a string, no other property. Give it to the model as its structured output. |
| `suggestFrom(answer, state, options?)` | function | Turns a model's answer — an object or JSON text, **untrusted** — into `Suggestion`s of `@belisama/core/suggestions` on `state`, returned with the refusals: `{ suggestions, refused }`. Each `quote` must be found **exactly once**, after NFC normalisation, **inside one textblock**: the range comes from walking the textblock's text nodes, never from the model, whose other fields are ignored. Each suggestion is a `text` replacement with its `expected` text, ready for `editor.run('addSuggestions', list)`, which checks it again. |
| `AnchorOptions` | type | `range?` (look for quotes inside these positions only; the whole document by default) and `idPrefix?` (ids are `<idPrefix>-<index>`, the index of the item in the answer; `ai` by default: give each request its own prefix, or core refuses repeated ids with `duplicate`). |
| `Anchored`, `AnswerRefusal` | types | `{ suggestions, refused }`; a refusal is `{ index, reason }`: `shape` (an item that is not an object with a non-empty `quote`, a `replacement` without `\n` or `\r` and an optional `label`, all strings of at most 10,000 characters; `label: null` counts as absent) or `anchor` (the quote is found zero or several times, or across textblocks). A malformed answer is refused whole, `{ index: null, reason: 'shape' }`: not an object with a `suggestions` list, more than 200 items, or JSON text that does not parse or is longer than 1,000,000 characters. Only own data properties are read, the list's length and elements included: no getter runs, nothing comes from a prototype, and an answer that throws when read (a revoked proxy) is refused whole. |
| `requestSuggestions(options)` | function | Builds the request — `instructions` (the host's), `text` (the textblocks of `state` inside `range?`, separated by a blank line, an inline leaf such as an image or a hard break read as U+FFFC) and `schema` (`answerSchema`) — calls `ask`, then anchors the answer with `suggestFrom` on the same `state`. If the document changes while the model answers, core refuses the suggestions whose text moved (`mismatch`). Throws a `RangeError` for a range outside the document, before asking; rejects as `ask` does, or with the signal's reason when it is aborted. |
| `RequestOptions` | type | `AnchorOptions` with `ask`, `instructions`, `state` and `signal?` (passed to the port; one is made when it is absent). |
| `AskPort`, `SuggestionRequest` | types | The host's model: `(request) => Promise<unknown>`, resolving to the complete answer, an object or JSON text. A streaming model is collected by the host or its adapter. |
| `dictateFrom(transcribe, audio, controller, options?)` | function | Calls the host's recogniser with `audio` (of any type the host chooses) and `options.signal`, then commits the transcript's `text` to a controller of `@belisama/core/dictation`: resolves to the commit's outcome (`refused` for a result without text, or text with a line break). The `text` is read as an own data property, never through a getter nor from the prototype. Rejects as the port does, or with the signal's reason when it is aborted meanwhile. |
| `TranscribePort`, `Transcript` | types | The host's recogniser: `(audio, { signal }) => Promise<{ text }>`; other fields of the result are ignored. |
| `EditorState`, `Span` | types | `editor.view.state`; positions `{ from, to }`. |
| `packageName` | constant | `'@belisama/ai'`. |

From `@belisama/ai/lugos` (needs `@lugos/core` `^0.9.0`, whose types only it imports):

| Export | Kind | Description |
|---|---|---|
| `askFromLugos(model, options?)` | function | A lugos `ModelPort` as an `AskPort`. It sends the host's `instructions` as the system message and the document's `text` as the user's (untrusted content never goes in the system message), with `responseFormat: { type: 'json', schema }`, no tools and `toolChoice: 'none'`. It resolves to the streamed JSON text, which `suggestFrom` parses. It rejects with a stream's `error` part, when the model finishes for another reason than `stop` (for example `length`: a cut answer is never anchored), or when the stream ends without a `finish` part. Tool calls and other parts are ignored. |
| `LugosAskOptions` | type | `maxOutputTokens?`, `temperature?`, `seed?`: passed to the model with each request when given. |
| `transcribeFromLugos(recogniser, options?)` | function | A lugos `TranscriptionPort` as a `TranscribePort<Blob \| Uint8Array>`: the clip goes to `recogniser.transcribe` with its media type, the `language?` and the signal. A `Blob` gives its own `type`; raw bytes need `options.mediaType`. It rejects with a `TypeError`, before calling the recogniser, when no media type is known. |
| `LugosTranscribeOptions` | type | `language?` (the recording's, a BCP 47 tag) and `mediaType?` (required for a `Uint8Array`; replaces a `Blob`'s `type`). |

### With lugos

[lugos](https://github.com/belenos-org/lugos), the sibling SDK for AI agents, is published as `@lugos/core`. The `@belisama/ai/lugos` entry adapts its ports, whatever provider the host builds them with (for example `@lugos/provider-http`, toward its own back end). It opens no connection of its own and only imports lugos's types.

<!-- example-prelude
import type { ModelPort, TranscriptionPort } from '@lugos/core'
import { createEditor } from '@belisama/core'
import { dictation, dictationFeature } from '@belisama/core/dictation'
import { suggestions } from '@belisama/core/suggestions'
declare const mount: HTMLElement
declare const model: ModelPort // built by the host, for example with @lugos/provider-http
declare const recogniser: TranscriptionPort
declare const clip: Blob // recorded by the host, for example with a MediaRecorder
-->
```ts
import { dictateFrom, requestSuggestions } from '@belisama/ai'
import { askFromLugos, transcribeFromLugos } from '@belisama/ai/lugos'

const editor = createEditor({ mount, features: [suggestions(), dictationFeature()] })

const { suggestions: list } = await requestSuggestions({
  ask: askFromLugos(model, { temperature: 0 }),
  instructions: 'Suggest shorter wordings. Quote the text you change exactly.',
  state: editor.view.state,
  idPrefix: 'shorter-1',
})
editor.run('addSuggestions', list)

const transcribe = transcribeFromLugos(recogniser, { language: 'fr' })
await dictateFrom(transcribe, clip, dictation(editor))
```

## Non-goals

- No network of its own: no `fetch`, no socket, no SDK. Every call goes through a port the host constructs; the network check covers this package as it covers `core`, `blocks` and `vue`.
- No prompt, provider, model, key or acceptance policy: the host writes the instructions, chooses the model, and decides who may apply a suggestion (AGENTS.md principle 12).
- No audio capture and no speech recognition: the host records and transcribes; belisama inserts text.
- No required dependency on lugos: `@lugos/core` is an optional peer, and only `@belisama/ai/lugos` imports it (ADR 0005, amendment 11). The main entry never does, and `core`, `blocks` and `vue` never depend on any `@lugos/*` package.
- No suggestion kinds other than text: a model quotes text and proposes text. Inline and block replacements stay available to the host through `@belisama/core/suggestions`.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
