// SPDX-License-Identifier: CECILL-C
// FR-VU5 (ADR 0008, section 10): the Vue adapter changes the editor only through `editor.run`,
// `editor.setJSON`, `editor.setEditable` and `editor.menu`, so that core's composition guard
// holds for it. Its sources never call ProseMirror's `dispatch` or `updateState`, nor import a
// `prosemirror-*` module (the dependency-graph check also refuses the edge).
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../../packages/vue/src')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sources(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}

describe('@belisama/vue sources', () => {
  it('FR-VU5: never call dispatch or updateState, nor import prosemirror-*', () => {
    const found = sources(SRC)
      .filter((path) => path.endsWith('.ts'))
      .flatMap((path) =>
        readFileSync(path, 'utf8')
          .split('\n')
          .map((line, index) => ({ path, line: index + 1, text: line }))
          .filter(({ text }) => /\.dispatch\(|\bupdateState\(|from ['"]prosemirror-/.test(text)),
      )
      .map(({ path, line, text }) => `${path.slice(SRC.length + 1)}:${line}: ${text.trim()}`)
    expect(found).toEqual([])
  })
})
