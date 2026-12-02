# @belisama/ai

> **Status: pre-alpha, private.** Not published yet: `@belisama/ai` is not part of the `0.1.0` release of `@belisama/core` and `@belisama/blocks`, and its first release is a later decision of the maintainer. Milestone M5 ([plan](https://github.com/belenos-org/belisama/blob/main/docs/context/plan.md#m5--specification), [ADR 0005](https://github.com/belenos-org/belisama/blob/main/docs/decisions/0005-suggestions-dictation-ai.md), section 7, [M5 report](https://github.com/belenos-org/belisama/blob/main/docs/reports/m5-report.md)): written and tested, and used by the repository's demo with a fake model; the agent's part is done, and M5's exit waits for an independent judge, the maintainer's manual check MC-4 and his acceptance. It needs a version of `@belisama/core` with `./suggestions` and `./dictation`, which `0.1.0` does not have.

## Purpose

Optional adapters between a model or a speech recogniser — which the host supplies — and the suggestions and dictation of `@belisama/core`. It turns a model's structured answer into suggestions anchored by quoting the document, and a transcript into dictated text. It has no prompt, provider, key or policy of its own, and opens no connection: the model and the recogniser are **ports**, functions that the host constructs, typically calls to its own back end. Nothing else in belisama depends on it.

## Install

```sh
npm install @belisama/core @belisama/ai
```

Not on npm yet (see the status above). `@belisama/core` is a peer dependency, its only one: no AI SDK, no `@lugos/*`.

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

### With lugos

[lugos](https://github.com/belenos-org/lugos), the sibling SDK for AI agents, is not on npm yet, so this package does not depend on it: its ports are shaped so that lugos's adapt in a few lines. Its `ModelPort` always streams and gives structured output through `responseFormat`; its `TranscriptionPort` takes a whole clip. The two adapters below are type-checked against declarations of lugos's types copied from its sources (`packages/core/src/ports/` and `src/domain/`, commit `8125b02`); with `@lugos/core` installed, they are imported from it instead.

<!-- example-prelude
import type { AskPort, TranscribePort } from '@belisama/ai'
// lugos's types, as declared in its sources at commit 8125b02 (the parts these adapters use).
// © 2026 Jonathan Mercier and the lugos contributors, CeCILL-C
type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue }
type Message =
  | { readonly role: 'system'; readonly content: string }
  | { readonly role: 'user'; readonly content: readonly { readonly type: 'text'; readonly text: string }[] }
type ModelRequest = {
  readonly messages: readonly Message[]
  readonly tools: readonly never[]
  readonly toolChoice: 'auto' | 'none' | 'required'
  readonly responseFormat: { readonly type: 'text' } | { readonly type: 'json'; readonly schema: { readonly [key: string]: JsonValue } }
  readonly signal: AbortSignal
}
type ModelStreamPart =
  | { readonly type: 'text-delta'; readonly delta: string }
  | { readonly type: 'tool-call'; readonly callId: string; readonly name: string; readonly input: string }
  | { readonly type: 'finish'; readonly finishReason: { readonly unified: string } }
  | { readonly type: 'error'; readonly error: unknown }
interface ModelPort {
  readonly id: string
  stream(request: ModelRequest): AsyncIterable<ModelStreamPart>
}
type TranscriptionRequest = { readonly audio: Blob | Uint8Array; readonly mediaType: string; readonly language?: string; readonly signal: AbortSignal }
interface TranscriptionPort {
  readonly id: string
  transcribe(request: TranscriptionRequest): Promise<{ readonly text: string; readonly segments: readonly { readonly start: number; readonly end: number; readonly text: string }[] }>
}
declare const model: ModelPort
declare const recogniser: TranscriptionPort
-->
```ts
// A lugos ModelPort as an AskPort: the instructions as the system message, the document's text
// as the user's (untrusted content never goes in the system message), the schema as the format.
const ask: AskPort = async ({ instructions, text, schema, signal }) => {
  let answer = ''
  for await (const part of model.stream({
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: [{ type: 'text', text }] },
    ],
    tools: [],
    toolChoice: 'none',
    responseFormat: { type: 'json', schema },
    signal,
  })) {
    if (part.type === 'text-delta') answer += part.delta
    else if (part.type === 'error') throw part.error
  }
  return answer // JSON text: suggestFrom parses it
}

// A lugos TranscriptionPort as a TranscribePort of recorded clips.
const transcribe: TranscribePort<Blob> = (audio, { signal }) =>
  recogniser.transcribe({ audio, mediaType: audio.type, signal })
```

## Non-goals

- No network of its own: no `fetch`, no socket, no SDK. Every call goes through a port the host constructs; the network check covers this package as it covers `core`, `blocks` and `vue`.
- No prompt, provider, model, key or acceptance policy: the host writes the instructions, chooses the model, and decides who may apply a suggestion (AGENTS.md principle 12).
- No audio capture and no speech recognition: the host records and transcribes; belisama inserts text.
- No dependency on `@lugos/*` while lugos is unpublished (ADR 0005, section 7); an entry `@belisama/ai/lugos` may come once it is, through an amendment of that ADR.
- No suggestion kinds other than text: a model quotes text and proposes text. Inline and block replacements stay available to the host through `@belisama/core/suggestions`.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
