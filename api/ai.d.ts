// SPDX-License-Identifier: CECILL-C
// answer.d.ts
import type { Editor } from '@belisama/core';
import type { Suggestion } from '@belisama/core/suggestions';
/** A JSON value, as a schema holds it. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};
export type JsonSchema = {
    readonly [key: string]: JsonValue;
};
/** An editor state, as `editor.view.state` gives it. */
export type EditorState = Editor['view']['state'];
/** Positions of an editor state, `from` before `to`. */
export type Span = {
    readonly from: number;
    readonly to: number;
};
/** Why an item of an answer, or the whole answer (`index: null`), is refused. */
export type AnswerRefusal = {
    /** The item's index in `suggestions`, or `null` for the answer as a whole. */
    readonly index: number | null;
    /** `shape`: not what `answerSchema` describes; `anchor`: the quote is found zero or several times. */
    readonly reason: 'shape' | 'anchor';
};
export type Anchored = {
    /** Suggestions for core's `addSuggestions`, which checks them again. */
    readonly suggestions: Suggestion[];
    readonly refused: AnswerRefusal[];
};
export type AnchorOptions = {
    /** Quotes are looked for inside this range only; the whole document by default. */
    readonly range?: Span;
    /** Ids are `<idPrefix>-<index>`; `ai` by default. Give each request its own prefix. */
    readonly idPrefix?: string;
};
/** The JSON Schema of the answer `suggestFrom` expects from a model. */
export declare const answerSchema: JsonSchema;
/** An own data property, never a getter nor an inherited one; nothing from a throwing proxy. */
export declare function own(value: unknown, key: string): unknown;
/** The text of one textblock inside a range, with the position of each UTF-16 unit. */
export type Block = {
    readonly text: string;
    readonly at: readonly number[];
};
/** The textblocks of `range`, each as text: text nodes as they are, inline leaves as U+FFFC. */
export declare function blocksOf(state: EditorState, { from, to }: Span): Block[];
/** The whole document, or `range` when it is whole positions inside it, in order. */
export declare function rangeIn(state: EditorState, range?: Span): Span;
/**
 * Turns a model's answer — an object or JSON text, untrusted — into suggestions on `state`. Each
 * quote must be found exactly once, after NFC normalisation, inside one textblock (refused with
 * `anchor` otherwise); a malformed item is refused with `shape`, a malformed answer as a whole
 * with the index `null`. Positions or other fields given by the model are ignored.
 */
export declare function suggestFrom(answer: unknown, state: EditorState, options?: AnchorOptions): Anchored;
// index.d.ts
/** The npm name of this package. */
export declare const packageName = "@belisama/ai";
export { type Anchored, type AnchorOptions, type AnswerRefusal, answerSchema, type EditorState, type JsonSchema, type JsonValue, type Span, suggestFrom, } from './answer.ts';
export { type AskPort, dictateFrom, type RequestOptions, requestSuggestions, type SuggestionRequest, type TranscribePort, type Transcript, } from './ports.ts';
// lugos.d.ts
import type { ModelPort, TranscriptionPort } from '@lugos/core';
import type { AskPort, TranscribePort } from './ports.ts';
/** Sampling settings passed to the model with each request, when given. */
export type LugosAskOptions = {
    readonly maxOutputTokens?: number;
    readonly temperature?: number;
    readonly seed?: number;
};
/**
 * A lugos `ModelPort` as an `AskPort`: the host's instructions as the system message, the
 * document's text as the user's (untrusted content never goes in the system message), the
 * answer's schema as the response format, no tools. Resolves to the streamed JSON text, which
 * `suggestFrom` parses; rejects with a stream's error, when the model stops for another reason
 * than `stop` (a cut answer), or when the stream ends without finishing.
 */
export declare function askFromLugos(model: ModelPort, options?: LugosAskOptions): AskPort;
/** The recording's language and, for raw bytes, its media type. */
export type LugosTranscribeOptions = {
    readonly language?: string;
    /** Required for a `Uint8Array`; a `Blob` gives its own `type`, which this replaces. */
    readonly mediaType?: string;
};
/**
 * A lugos `TranscriptionPort` as a `TranscribePort` of recorded clips, a `Blob` or raw bytes.
 * Rejects with a `TypeError`, before calling the recogniser, when no media type is known.
 */
export declare function transcribeFromLugos(recogniser: TranscriptionPort, options?: LugosTranscribeOptions): TranscribePort<Blob | Uint8Array>;
// ports.d.ts
import type { Outcome } from '@belisama/core';
import type { DictationController } from '@belisama/core/dictation';
import { type Anchored, type AnchorOptions, type EditorState, type JsonSchema } from './answer.ts';
/** What a model is asked. The instructions are the host's; the text is the document's. */
export type SuggestionRequest = {
    readonly instructions: string;
    /** The textblocks to work on, separated by a blank line; an inline leaf reads as U+FFFC. */
    readonly text: string;
    /** The JSON Schema the answer must follow: `answerSchema`. */
    readonly schema: JsonSchema;
    readonly signal: AbortSignal;
};
/**
 * The host's model: resolves to its complete answer, an object or JSON text (a streaming model is
 * collected by the host or its adapter). Rejects as the model fails.
 */
export type AskPort = (request: SuggestionRequest) => Promise<unknown>;
export type RequestOptions = AnchorOptions & {
    readonly ask: AskPort;
    readonly instructions: string;
    /** The state whose text is sent; the answer is anchored on it. */
    readonly state: EditorState;
    /** Passed to the port; when it is aborted, the request rejects with its reason. */
    readonly signal?: AbortSignal;
};
/**
 * Asks the host's model for suggestions on the text of `state` (inside `range`, if given), then
 * anchors its answer with `suggestFrom`. Throws a `RangeError` for a range outside the document.
 */
export declare function requestSuggestions(options: RequestOptions): Promise<Anchored>;
/** What a recogniser heard: its text, read as an own data property; other fields are ignored. */
export type Transcript = {
    readonly text: string;
};
/** The host's recogniser: resolves to the transcript of `audio`, of a type the host chooses. */
export type TranscribePort<Audio> = (audio: Audio, options: {
    readonly signal: AbortSignal;
}) => Promise<Transcript>;
/**
 * Transcribes `audio` through the host's port and commits the text to a dictation controller of
 * `@belisama/core/dictation`: its outcome, or `refused` for a result without text (an own
 * data property, never a getter). Rejects as the port does, or with the signal's reason when it
 * is aborted meanwhile.
 */
export declare function dictateFrom<Audio>(transcribe: TranscribePort<Audio>, audio: Audio, controller: DictationController, options?: {
    readonly signal?: AbortSignal;
}): Promise<Outcome>;
