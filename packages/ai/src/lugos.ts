// SPDX-License-Identifier: CECILL-C
// The `./lugos` entry of @belisama/ai (ADR 0005, amendment 11): lugos's ports as this package's.
// `@lugos/core` is an optional peer dependency, imported for its types only; the host builds the
// model and the recogniser (for example with `@lugos/provider-http`), so this entry opens no
// connection of its own. The main entry never imports it.
import type { ModelPort, ModelRequest, TranscriptionPort } from '@lugos/core'
import type { AskPort, TranscribePort, Transcript } from './ports.ts'

/** Sampling settings passed to the model with each request, when given. */
export type LugosAskOptions = {
  readonly maxOutputTokens?: number
  readonly temperature?: number
  readonly seed?: number
}

/**
 * A lugos `ModelPort` as an `AskPort`: the host's instructions as the system message, the
 * document's text as the user's (untrusted content never goes in the system message), the
 * answer's schema as the response format, no tools. Resolves to the streamed JSON text, which
 * `suggestFrom` parses; rejects with a stream's error, when the model stops for another reason
 * than `stop` (a cut answer), or when the stream ends without finishing.
 */
export function askFromLugos(model: ModelPort, options: LugosAskOptions = {}): AskPort {
  return async ({ instructions, text, schema, signal }) => {
    const request: ModelRequest = {
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: [{ type: 'text', text }] },
      ],
      tools: [],
      toolChoice: 'none',
      responseFormat: { type: 'json', schema },
      ...(options.maxOutputTokens !== undefined && { maxOutputTokens: options.maxOutputTokens }),
      ...(options.temperature !== undefined && { temperature: options.temperature }),
      ...(options.seed !== undefined && { seed: options.seed }),
      signal,
    }
    let answer = ''
    for await (const part of model.stream(request)) {
      if (part.type === 'text-delta') answer += part.delta
      else if (part.type === 'error') throw part.error
      else if (part.type === 'finish') {
        const reason = part.finishReason.unified
        if (reason !== 'stop') {
          throw new Error(`the model stopped before its answer was complete (${reason})`)
        }
        return answer
      }
    }
    throw new Error('the model stream ended without finishing')
  }
}

/** The recording's language and, for raw bytes, its media type. */
export type LugosTranscribeOptions = {
  readonly language?: string
  /** Required for a `Uint8Array`; a `Blob` gives its own `type`, which this replaces. */
  readonly mediaType?: string
}

/**
 * A lugos `TranscriptionPort` as a `TranscribePort` of recorded clips, a `Blob` or raw bytes.
 * Rejects with a `TypeError`, before calling the recogniser, when no media type is known.
 */
export function transcribeFromLugos(
  recogniser: TranscriptionPort,
  options: LugosTranscribeOptions = {},
): TranscribePort<Blob | Uint8Array> {
  return async (audio, { signal }): Promise<Transcript> => {
    const mediaType = options.mediaType ?? (audio instanceof Blob ? audio.type : '')
    if (mediaType === '')
      throw new TypeError('give the media type of the audio (options.mediaType)')
    return recogniser.transcribe({
      audio,
      mediaType,
      ...(options.language !== undefined && { language: options.language }),
      signal,
    })
  }
}
