// SPDX-License-Identifier: CECILL-C
// FR-D7 (M5 specification): the sources of @belisama/core/dictation name no audio capture, speech
// recognition or network API (ADR 0005, section 6); the size check refuses them in its bundle.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { specifiersOf } from '../lib/deps.ts'
import { captureApis, networkApis } from '../lib/size.ts'

const src = resolve(import.meta.dirname, '../../packages/core/src')

/** The module and the core modules it imports, transitively. */
function modulesOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const specifier of specifiersOf(file, readFileSync(join(src, file), 'utf8'))) {
    if (specifier.startsWith('./')) modulesOf(specifier.slice(2), seen)
  }
  return seen
}

describe('FR-D7: the dictation entry', () => {
  it('FR-D7: is exported, and its sources name no audio capture, recogniser or network API', () => {
    const manifest = JSON.parse(readFileSync(resolve(src, '../package.json'), 'utf8'))
    expect(manifest.exports['./dictation']).toEqual({
      types: './dist/dictation.d.ts',
      default: './dist/dictation.js',
    })
    const modules = [...modulesOf('dictation.ts')]
    expect(modules).toContain('runner.ts')
    for (const file of modules) {
      const code = readFileSync(join(src, file), 'utf8')
      expect([file, captureApis(code), networkApis(code)]).toEqual([file, [], []])
    }
  })

  it('FR-D7: captureApis finds whole names only', () => {
    expect(captureApis('getUserMediaish; SpeechRecognitionResultList')).toEqual([])
    expect(captureApis('new AudioContext(); x["SpeechRecognition"]')).toEqual([
      'AudioContext',
      'SpeechRecognition',
    ])
  })
})
