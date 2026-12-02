// SPDX-License-Identifier: CECILL-C
// Entry points such as @belisama/core/suggestions attach to an editor as features: plugins made
// once with the editor's schema, strings, ids and announcer, and commands run by `editor.run`
// (ADR 0005, sections 1 and 5; decisions, 2026-12-02).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { Plugin, PluginKey } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigurationError, type Feature, type FeatureContext } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, open, p } from './support/editing.ts'

afterEach(closeAll)

const COUNT = new PluginKey<number>('test-count')

/** A feature counting the transactions it sees, with a command that adds one more. */
function counter(seen: FeatureContext[] = []): Feature {
  return {
    name: 'counter',
    plugins(context) {
      seen.push(context)
      return [
        new Plugin({
          key: COUNT,
          state: { init: () => 0, apply: (tr, count) => count + (tr.getMeta(COUNT) ?? 0) },
        }),
      ]
    },
    commands: {
      bump: (by: number) => (state, dispatch) => {
        if (by <= 0) return false
        dispatch?.(state.tr.setMeta(COUNT, by))
        return true
      },
    },
  }
}

describe('features', () => {
  it("FR-SU19: an entry's commands run through editor.run and editor.can, and its plugins see the editor's context", () => {
    const seen: FeatureContext[] = []
    const announced: string[] = []
    const editor = open(doc(p('Hello')), {
      features: [counter(seen)],
      strings: { editorLabel: 'Article' },
      onAnnounce: (text) => announced.push(text),
    })
    expect(editor.can('bump', 2)).toBe(true)
    expect(editor.can('bump', 0)).toBe(false)
    expect(editor.run('bump', 2)).toBe('done')
    expect(editor.run('bump', 0)).toBe('refused')
    expect(COUNT.getState(editor.view.state)).toBe(2)
    expect(seen).toHaveLength(1)
    const [context] = seen
    expect(context?.schema).toBe(editor.view.state.schema)
    expect(context?.strings.editorLabel).toBe('Article')
    expect(context?.idPrefix).toBe('article')
    context?.announce('Hello')
    expect(announced).toEqual(['Hello'])
  })

  it("FR-SU19: setJSON keeps the features' plugins", () => {
    const editor = open(doc(p('Hello')), { features: [counter()] })
    editor.setJSON(doc(p('Other')))
    expect(COUNT.getState(editor.view.state)).toBe(0)
    expect(editor.run('bump', 1)).toBe('done')
    expect(COUNT.getState(editor.view.state)).toBe(1)
  })

  it('FR-SU14: a feature is told when editor.run queues one of its commands, with its arguments and state', () => {
    const told: Array<[string, readonly unknown[], number]> = []
    const editor = open(doc(p('Hello')), {
      features: [
        {
          ...counter(),
          onQueued: (name, args, state) => told.push([name, args, state.doc.nodeSize]),
        },
      ],
    })
    expect(editor.run('bump', 1)).toBe('done')
    editor.view.dom.dispatchEvent(
      new testWindow.CompositionEvent('compositionstart', { bubbles: true }) as unknown as Event,
    )
    expect(editor.run('bump', 2)).toBe('queued')
    expect(editor.run('toggleStrong')).not.toBe('refused') // not the feature's: it is not told
    expect(told).toEqual([['bump', [2], editor.view.state.doc.nodeSize]])
  })

  it('FR-X2: refuses a feature command named like another command, naming the feature', () => {
    const clash: Feature = {
      name: 'clash',
      commands: { toggleStrong: counter().commands?.bump as never },
    }
    expect(() => open(doc(p('Hello')), { features: [clash] })).toThrow(ConfigurationError)
    expect(() => open(doc(p('Hello')), { features: [counter(), counter()] })).toThrow(
      /counter: the command "bump" is declared twice/,
    )
  })
})
