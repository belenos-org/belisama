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

  it("NFR-VS1: the main entry never reaches the suggestion or dictation controls, nor core's entries for them", () => {
    const seen = new Set<string>()
    const reached: string[] = []
    const visit = (path: string) => {
      if (seen.has(path)) return
      seen.add(path)
      for (const [, target] of readFileSync(path, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)) {
        if (!target) continue
        if (target.startsWith('.')) visit(resolve(path, '..', target))
        else reached.push(target)
      }
    }
    visit(join(SRC, 'index.ts'))
    const files = [...seen].map((path) => path.slice(SRC.length + 1))
    expect(files).not.toContain('suggestions.ts')
    expect(files).not.toContain('dictation.ts')
    expect(
      reached.filter((target) => /^@belisama\/core\/(suggestions|dictation)$/.test(target)),
    ).toEqual([])
  })

  it("FR-VU7: waits for the end of a composition on core's own list of events", () => {
    // core does not export its list; the node views keep a copy, which must not drift from it.
    const list = (path: string) => {
      const text = readFileSync(resolve(import.meta.dirname, path), 'utf8')
      const body = /const COMPOSITION_EXITS = \[([^\]]*)\]/.exec(text)?.[1] ?? ''
      return [...body.matchAll(/'([a-z]+)'/g)].map((match) => match[1])
    }
    const core = list('../../packages/core/src/composition.ts')

    expect(core.length).toBeGreaterThan(0)
    expect(list('../../packages/vue/src/node-view.ts')).toEqual(core)
  })
})
