// SPDX-License-Identifier: CECILL-C
// FR-SU11, the governing rule of ADR 0005 section 3: a suggestion is never pending on text other
// than the slice it was added on. Seeded random edits, undos and redos run on two editors at once:
// one whose text repeats a few letters, so that equal text comes back where it was not, and a twin
// whose every character is new, where equal text is the same text. Typed letters never occur in a
// kept slice, so equal text in the first editor is text the history restored. Whenever the first
// holds a suggestion pending, the twin must hold it pending on the same range: a false "stale" is
// allowed, a false "pending" never is.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { closeHistory } from 'prosemirror-history'
import { afterEach, describe, it } from 'vitest'
import type { Editor } from '../src/index.ts'
import { suggestionsOf } from '../src/suggestions.ts'
import { closeAll, doc, p } from './support/editing.ts'
import { add, editorWith, state } from './support/suggestions.ts'

afterEach(closeAll)

/** A small deterministic generator (mulberry32): a whole number below `below`. */
function random(seed: number): (below: number) => number {
  let value = seed
  return (below) => {
    value = (value + 0x6d2b79f5) | 0
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
  }
}

const seen = (editor: Editor) =>
  suggestionsOf(state(editor)).map(({ id, state: is, range }) => [id, is, range.from, range.to])

function run(seed: number, rounds: number): void {
  const draw = random(seed)
  let fresh = 0x4e00 // CJK ideographs, one position each: enough for one run
  const unique = (length: number) =>
    Array.from({ length }, () => String.fromCodePoint(fresh++)).join('')
  const letters = (from: string, length: number) =>
    Array.from({ length }, () => from[draw(from.length)]).join('')
  const start = letters('ab ', 12)
  const real = editorWith(doc(p(start))).editor
  const twin = editorWith(doc(p(unique(start.length)))).editor
  const ranges = [
    [3, 7],
    [5, 5],
    [1, 13],
    [9, 10],
  ]
  ranges.forEach(([from = 1, to = 1], index) => {
    for (const editor of [real, twin]) {
      const expected = state(editor).doc.textBetween(from, to)
      add(editor, { id: `s${index}`, range: { from, to }, expected, replacement: { text: 'Z' } })
    }
  })
  let time = 0
  for (let round = 0; round < rounds; round++) {
    const size = state(real).doc.content.size - 1 // where the paragraph's content ends
    const roll = draw(14)
    const kind =
      roll < 4 ? 'undo' : roll < 5 ? 'redo' : roll < 9 ? 'delete' : roll < 12 ? 'type' : 'replace'
    const a = 1 + draw(size)
    const b = Math.min(size, a + draw(7))
    const close = draw(2) === 0
    const outside = draw(25) === 0 // a change outside the history, as a collaborator's
    const twice = draw(4) === 0 // a second step in the same transaction
    const length = 1 + draw(3)
    const typed = letters('xy', length)
    const twinTyped = unique(length)
    time += 10 // one undo group unless closed, the same in both editors
    for (const editor of [real, twin]) {
      if (kind === 'undo' || kind === 'redo') {
        editor.run(kind)
        continue
      }
      const tr = state(editor).tr.setTime(time)
      const text = editor === real ? typed : twinTyped
      if (kind === 'delete') tr.delete(a, Math.max(b, Math.min(a + 1, size)))
      else if (kind === 'type') tr.insertText(text, a)
      else tr.insertText(text, a, b)
      if (twice) tr.delete(Math.max(1, a - 2), Math.max(1, a - 1))
      if (outside) tr.setMeta('addToHistory', false)
      editor.view.dispatch(close ? closeHistory(tr) : tr)
    }
    const twinSeen = JSON.stringify(seen(twin))
    for (const held of seen(real).filter(([, is]) => is === 'pending')) {
      if (!twinSeen.includes(JSON.stringify(held))) {
        throw new Error(`seed ${seed}, round ${round}: ${JSON.stringify(held)} vs ${twinSeen}`)
      }
    }
  }
}

describe('FR-SU11: never pending on text other than its own', () => {
  // 300 seeds take about 8 s under coverage on a GitHub runner (2026-12-02), above the default
  // 5 s bound; the test is deterministic, so the bound only stops a hang.
  it('FR-SU11: seeded random edits, undos and redos never make a suggestion pending on other text', () => {
    for (let seed = 1; seed <= 300; seed++) run(seed, 80)
  }, 60_000)
})
