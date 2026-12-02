// SPDX-License-Identifier: CECILL-C
// The entry of @belisama/ai (ADR 0005, section 7): optional adapters between a model or a
// recogniser, supplied by the host as ports, and core's suggestions and dictation.

/** The npm name of this package. */
export const packageName = '@belisama/ai'

export {
  type Anchored,
  type AnchorOptions,
  type AnswerRefusal,
  answerSchema,
  type EditorState,
  type JsonSchema,
  type JsonValue,
  type Span,
  suggestFrom,
} from './answer.ts'
export {
  type AskPort,
  dictateFrom,
  type RequestOptions,
  requestSuggestions,
  type SuggestionRequest,
  type TranscribePort,
  type Transcript,
} from './ports.ts'
