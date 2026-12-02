// SPDX-License-Identifier: CECILL-C
// FR-AI3 and FR-AI4 (M5 specification; ADR 0005, section 7): requests to a model and transcripts
// go through ports that the host supplies — fakes here, offline. The package opens no connection.
import './support/editing.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { dictation } from '@belisama/core/dictation'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type AskPort,
  answerSchema,
  dictateFrom,
  requestSuggestions,
  type SuggestionRequest,
  type TranscribePort,
} from '../src/index.ts'
import { closeAll, doc, icon, open, p } from './support/editing.ts'

afterEach(closeAll)

/** A fake model that records what it is asked and answers `answer`. */
function fakeModel(answer: unknown) {
  const asked: SuggestionRequest[] = []
  const ask: AskPort = async (request) => {
    asked.push(request)
    return answer
  }
  return { ask, asked }
}

describe('FR-AI3: requestSuggestions', () => {
  it('FR-AI3: asks with the host instructions, the text and answerSchema, and anchors the answer', async () => {
    const { editor } = open(doc(p('A very long sentence.'), p('Look ', icon, ' here.')))
    const { ask, asked } = fakeModel({
      suggestions: [{ quote: 'very long', replacement: 'short' }],
    })
    const signal = new AbortController().signal
    const result = await requestSuggestions({
      ask,
      instructions: 'Make it shorter.',
      state: editor.view.state,
      signal,
      idPrefix: 'r1',
    })
    expect(asked).toEqual([
      {
        instructions: 'Make it shorter.',
        text: 'A very long sentence.\n\nLook \ufffc here.',
        schema: answerSchema,
        signal,
      },
    ])
    expect(asked[0]?.schema).toBe(answerSchema)
    expect(asked[0]?.signal).toBe(signal)
    expect(result.suggestions.map((s) => [s.id, s.range, s.expected])).toEqual([
      ['r1-0', { from: 3, to: 12 }, 'very long'],
    ])
    expect(result.refused).toEqual([])
  })

  it('FR-AI3: with a range, sends and anchors only the text inside it', async () => {
    const { editor } = open(doc(p('the cat'), p('the dog'), p('the end')))
    const { ask, asked } = fakeModel('{"suggestions":[{"quote":"the","replacement":"a"}]}')
    const result = await requestSuggestions({
      ask,
      instructions: 'Use articles.',
      state: editor.view.state,
      range: { from: 12, to: 17 },
    })
    expect(asked[0]?.text).toBe('e dog')
    expect(asked[0]?.signal).toBeInstanceOf(AbortSignal) // one is made when the host gives none
    expect(result.refused).toEqual([{ index: 0, reason: 'anchor' }])
  })

  it('FR-AI3: refuses a range outside the document before asking', async () => {
    const { editor } = open(doc(p('Hello')))
    const { ask, asked } = fakeModel({ suggestions: [] })
    for (const range of [
      { from: -1, to: 2 },
      { from: 3, to: 2 },
      { from: 0, to: 99 },
      { from: 0.5, to: 2 },
    ]) {
      await expect(
        requestSuggestions({ ask, instructions: '', state: editor.view.state, range }),
      ).rejects.toThrow(RangeError)
    }
    expect(asked).toEqual([])
  })

  it('FR-AI3: an aborted request rejects with the reason, and a failing port rejects as it does', async () => {
    const { editor } = open(doc(p('Hello')))
    const controller = new AbortController()
    const ask: AskPort = async () => {
      controller.abort(new Error('closed by the host'))
      return { suggestions: [{ quote: 'Hello', replacement: 'Hi' }] }
    }
    const state = editor.view.state
    const request = { instructions: '', state, signal: controller.signal }
    await expect(requestSuggestions({ ask, ...request })).rejects.toThrow('closed by the host')
    const failing: AskPort = async () => {
      throw new Error('model unavailable')
    }
    await expect(requestSuggestions({ ask: failing, instructions: '', state })).rejects.toThrow(
      'model unavailable',
    )
  })
})

describe('FR-AI4: dictateFrom', () => {
  it('FR-AI4: gives the audio to the port and commits the text of its result', async () => {
    const { editor } = open(doc(p('Hello')))
    const controller = dictation(editor) // the caret is at the start
    const heard: Array<[Uint8Array, AbortSignal]> = []
    const transcribe: TranscribePort<Uint8Array> = async (audio, { signal }) => {
      heard.push([audio, signal])
      return { text: 'Well, ', segments: [], language: 'en' }
    }
    const audio = new Uint8Array([1, 2, 3])
    const signal = new AbortController().signal
    expect(await dictateFrom(transcribe, audio, controller, { signal })).toBe('done')
    expect(heard).toEqual([[audio, signal]])
    expect(heard[0]?.[0]).toBe(audio)
    expect(editor.getJSON()).toEqual(doc(p('Well, Hello')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
  })

  it('FR-AI4: refuses a result without text, and rejects when aborted or when the port fails', async () => {
    const { editor } = open(doc(p('Hello')))
    const controller = dictation(editor)
    for (const result of [null, {}, { text: 42 }, { text: 'two\nlines' }]) {
      const transcribe = async () => result as { text: string }
      expect(await dictateFrom(transcribe, 'clip', controller)).toBe('refused')
    }
    const aborting = new AbortController()
    const late: TranscribePort<string> = async () => {
      aborting.abort(new Error('stopped'))
      return { text: 'too late' }
    }
    await expect(
      dictateFrom(late, 'clip', controller, { signal: aborting.signal }),
    ).rejects.toThrow('stopped')
    const failing: TranscribePort<string> = async () => {
      throw new Error('recogniser unavailable')
    }
    await expect(dictateFrom(failing, 'clip', controller)).rejects.toThrow('recogniser unavailable')
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
  })

  it('FR-AI4: reads the text as an own data property only, never through a getter', async () => {
    const { editor } = open(doc(p('Hello')))
    const controller = dictation(editor)
    let read = 0
    const getter = {
      get text() {
        read++
        return 'Hi '
      },
    }
    for (const result of [getter, Object.create({ text: 'Hi ' })]) {
      const transcribe = async () => result as { text: string }
      expect(await dictateFrom(transcribe, 'clip', controller)).toBe('refused')
    }
    expect(read).toBe(0)
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
  })
})
