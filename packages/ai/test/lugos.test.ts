// SPDX-License-Identifier: CECILL-C
// The `./lugos` entry (M5-T9; ADR 0005, amendment 11): lugos's `ModelPort` as an `AskPort`, and
// its `TranscriptionPort` as a `TranscribePort`, typed against `@lugos/core` 0.9.0 itself. The
// ports are fakes: no provider, no network.
import './support/editing.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { dictation } from '@belisama/core/dictation'
import type {
  ModelPort,
  ModelRequest,
  ModelStreamPart,
  TranscriptionPort,
  TranscriptionRequest,
} from '@lugos/core'
import { afterEach, describe, expect, it } from 'vitest'
import { answerSchema, dictateFrom, requestSuggestions } from '../src/index.ts'
import { askFromLugos, transcribeFromLugos } from '../src/lugos.ts'
import { closeAll, doc, open, p } from './support/editing.ts'

afterEach(closeAll)

/** A fake lugos model that records its requests and streams `parts`. */
function fakeModel(parts: readonly ModelStreamPart[]) {
  const requests: ModelRequest[] = []
  const model: ModelPort = {
    id: 'fake:model',
    async *stream(request) {
      requests.push(request)
      for (const part of parts) {
        request.signal.throwIfAborted()
        yield part
      }
    },
  }
  return { model, requests }
}

const stop: ModelStreamPart = { type: 'finish', finishReason: { unified: 'stop' } }
const answer = JSON.stringify({ suggestions: [{ quote: 'very long', replacement: 'short' }] })
/** The answer cut in three deltas, as a model streams it. */
const deltas = (text: string): ModelStreamPart[] =>
  [text.slice(0, 5), text.slice(5, 20), text.slice(20)].map((delta) => ({
    type: 'text-delta',
    delta,
  }))

describe('askFromLugos', () => {
  it('sends the instructions as the system message, the text as the user message, the schema as the format', async () => {
    const { model, requests } = fakeModel([...deltas(answer), stop])
    const signal = new AbortController().signal
    const ask = askFromLugos(model)
    expect(
      await ask({ instructions: 'Shorter.', text: 'A text.', schema: answerSchema, signal }),
    ).toBe(answer)
    expect(requests).toEqual([
      {
        messages: [
          { role: 'system', content: 'Shorter.' },
          { role: 'user', content: [{ type: 'text', text: 'A text.' }] },
        ],
        tools: [],
        toolChoice: 'none',
        responseFormat: { type: 'json', schema: answerSchema },
        signal,
      },
    ])
    expect(requests[0]?.signal).toBe(signal)
  })

  it('passes the sampling options it is given, and only those', async () => {
    const { model, requests } = fakeModel([...deltas(answer), stop])
    const ask = askFromLugos(model, { maxOutputTokens: 800, temperature: 0 })
    await ask({
      instructions: 'i',
      text: 't',
      schema: answerSchema,
      signal: new AbortController().signal,
    })
    expect(requests[0]?.maxOutputTokens).toBe(800)
    expect(requests[0]?.temperature).toBe(0)
    expect('seed' in (requests[0] ?? {})).toBe(false)
    const seeded = fakeModel([...deltas(answer), stop])
    await askFromLugos(seeded.model, { seed: 7 })({
      instructions: 'i',
      text: 't',
      schema: answerSchema,
      signal: new AbortController().signal,
    })
    expect(seeded.requests[0]?.seed).toBe(7)
    expect(
      ['maxOutputTokens', 'temperature'].filter((key) => key in (seeded.requests[0] ?? {})),
    ).toEqual([])
  })

  it('works with requestSuggestions: the streamed answer is anchored in the document', async () => {
    const { editor } = open(doc(p('A very long sentence.')))
    const { model } = fakeModel([
      { type: 'provider-data', source: 'fake', data: {} },
      ...deltas(answer),
      stop,
    ])
    const result = await requestSuggestions({
      ask: askFromLugos(model),
      instructions: 'Make it shorter.',
      state: editor.view.state,
      idPrefix: 'l1',
    })
    expect(result.suggestions.map((s) => [s.id, s.range, s.expected])).toEqual([
      ['l1-0', { from: 3, to: 12 }, 'very long'],
    ])
  })

  it("rejects with the stream's error, and when the model stops for another reason than stop", async () => {
    const failure = new Error('provider down')
    const failing = fakeModel([...deltas(answer), { type: 'error', error: failure }])
    const request = {
      instructions: 'i',
      text: 't',
      schema: answerSchema,
      signal: new AbortController().signal,
    }
    await expect(askFromLugos(failing.model)(request)).rejects.toBe(failure)
    for (const unified of ['length', 'content-filter', 'tool-calls'] as const) {
      const cut = fakeModel([...deltas(answer), { type: 'finish', finishReason: { unified } }])
      await expect(askFromLugos(cut.model)(request)).rejects.toThrow(
        `the model stopped before its answer was complete (${unified})`,
      )
    }
  })

  it('rejects a stream that ends without finish or error, and ignores tool calls', async () => {
    const request = {
      instructions: 'i',
      text: 't',
      schema: answerSchema,
      signal: new AbortController().signal,
    }
    const unfinished = fakeModel(deltas(answer))
    await expect(askFromLugos(unfinished.model)(request)).rejects.toThrow(
      'the model stream ended without finishing',
    )
    const tools = fakeModel([
      { type: 'tool-call', callId: 'c', name: 'n', input: '{}' },
      ...deltas(answer),
      stop,
    ])
    expect(await askFromLugos(tools.model)(request)).toBe(answer)
  })

  it("rejects with the signal's reason when it is aborted", async () => {
    const controller = new AbortController()
    const reason = new Error('cancelled')
    controller.abort(reason)
    const { model } = fakeModel([...deltas(answer), stop])
    await expect(
      askFromLugos(model)({
        instructions: 'i',
        text: 't',
        schema: answerSchema,
        signal: controller.signal,
      }),
    ).rejects.toBe(reason)
  })
})

describe('transcribeFromLugos', () => {
  function fakeRecogniser(text: string) {
    const requests: TranscriptionRequest[] = []
    const recogniser: TranscriptionPort = {
      id: 'fake:speech',
      async transcribe(request) {
        requests.push(request)
        return { text, segments: [], language: 'fr' }
      },
    }
    return { recogniser, requests }
  }

  it('gives a recorded Blob with its own media type, and the dictation commits the transcript', async () => {
    const { editor } = open(doc(p('Hello')))
    const { recogniser, requests } = fakeRecogniser('Bonjour, ')
    const audio = new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' })
    const signal = new AbortController().signal
    const outcome = await dictateFrom(
      transcribeFromLugos(recogniser, { language: 'fr' }),
      audio,
      dictation(editor),
      {
        signal,
      },
    )
    expect(outcome).toBe('done')
    expect(requests).toEqual([{ audio, mediaType: 'audio/webm', language: 'fr', signal }])
    expect(editor.getJSON()).toEqual(doc(p('Bonjour, Hello')))
  })

  it('gives raw bytes with the media type of the options, and refuses raw bytes without one', async () => {
    const { recogniser, requests } = fakeRecogniser('ok')
    const audio = new Uint8Array([1, 2])
    const signal = new AbortController().signal
    await transcribeFromLugos(recogniser, { mediaType: 'audio/wav' })(audio, { signal })
    expect(requests).toEqual([{ audio, mediaType: 'audio/wav', signal }])
    await expect(transcribeFromLugos(recogniser)(audio, { signal })).rejects.toThrow(TypeError)
    expect(requests).toHaveLength(1)
  })

  it("lets the options' media type replace a Blob's, and refuses a Blob without a type", async () => {
    const { recogniser, requests } = fakeRecogniser('ok')
    const signal = new AbortController().signal
    const webm = new Blob([new Uint8Array([1])], { type: 'audio/webm' })
    await transcribeFromLugos(recogniser, { mediaType: 'audio/ogg' })(webm, { signal })
    expect(requests.map(({ mediaType }) => mediaType)).toEqual(['audio/ogg'])
    const untyped = new Blob([new Uint8Array([1])])
    await expect(transcribeFromLugos(recogniser)(untyped, { signal })).rejects.toThrow(
      'give the media type of the audio (options.mediaType)',
    )
    expect(requests).toHaveLength(1)
  })
})
