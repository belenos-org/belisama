// SPDX-License-Identifier: CECILL-C
// The host's ports (ADR 0005, section 7): a model that answers a request, and a recogniser that
// transcribes audio. The package declares them and never implements them: it opens no connection,
// and every call goes through what the host constructs (typically a call to its back end).
import type { Outcome } from '@belisama/core'
import type { DictationController } from '@belisama/core/dictation'
import {
  type Anchored,
  type AnchorOptions,
  answerSchema,
  blocksOf,
  type EditorState,
  type JsonSchema,
  own,
  rangeIn,
  suggestFrom,
} from './answer.ts'

/** What a model is asked. The instructions are the host's; the text is the document's. */
export type SuggestionRequest = {
  readonly instructions: string
  /** The textblocks to work on, separated by a blank line; an inline leaf reads as U+FFFC. */
  readonly text: string
  /** The JSON Schema the answer must follow: `answerSchema`. */
  readonly schema: JsonSchema
  readonly signal: AbortSignal
}
/**
 * The host's model: resolves to its complete answer, an object or JSON text (a streaming model is
 * collected by the host or its adapter). Rejects as the model fails.
 */
export type AskPort = (request: SuggestionRequest) => Promise<unknown>

export type RequestOptions = AnchorOptions & {
  readonly ask: AskPort
  readonly instructions: string
  /** The state whose text is sent; the answer is anchored on it. */
  readonly state: EditorState
  /** Passed to the port; when it is aborted, the request rejects with its reason. */
  readonly signal?: AbortSignal
}

/**
 * Asks the host's model for suggestions on the text of `state` (inside `range`, if given), then
 * anchors its answer with `suggestFrom`. Throws a `RangeError` for a range outside the document.
 */
export async function requestSuggestions(options: RequestOptions): Promise<Anchored> {
  const { ask, instructions, state } = options
  const range = rangeIn(state, options.range)
  const text = blocksOf(state, range)
    .map((block) => block.text)
    .join('\n\n')
  const signal = options.signal ?? new AbortController().signal
  const answer = await ask({ instructions, text, schema: answerSchema, signal })
  signal.throwIfAborted()
  return suggestFrom(answer, state, { ...options, range })
}

/** What a recogniser heard: its text, read as an own data property; other fields are ignored. */
export type Transcript = { readonly text: string }
/** The host's recogniser: resolves to the transcript of `audio`, of a type the host chooses. */
export type TranscribePort<Audio> = (
  audio: Audio,
  options: { readonly signal: AbortSignal },
) => Promise<Transcript>

/**
 * Transcribes `audio` through the host's port and commits the text to a dictation controller of
 * `@belisama/core/dictation`: its outcome, or `refused` for a result without text (an own
 * data property, never a getter). Rejects as the port does, or with the signal's reason when it
 * is aborted meanwhile.
 */
export async function dictateFrom<Audio>(
  transcribe: TranscribePort<Audio>,
  audio: Audio,
  controller: DictationController,
  options: { readonly signal?: AbortSignal } = {},
): Promise<Outcome> {
  const signal = options.signal ?? new AbortController().signal
  const transcript: unknown = await transcribe(audio, { signal })
  signal.throwIfAborted()
  const text = own(transcript, 'text')
  return typeof text === 'string' ? controller.commit(text) : 'refused'
}
