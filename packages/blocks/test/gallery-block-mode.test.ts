// SPDX-License-Identifier: CECILL-C
// The gallery beside core's block mode (M6-T12; ADR 0009, section 3): Delete and Backspace on a
// selected figure keep the gallery's own meaning, deleteLastFigure included; in block mode, they
// delete the whole gallery block.

import type { Editor, NodeJSON } from '@belisama/core'
import { blockActionsFeature } from '@belisama/core/block-actions'
import { NodeSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { figure, gallery } from '../src/index.ts'
import './support/dom.ts' // first: the DOM globals exist before ProseMirror
import { closeAll, doc, open, p, positionOf, press } from './support/editing.ts'
import { CAT, fig, SEA } from './support/figures.ts'

afterEach(closeAll)

const group = (...figures: NodeJSON[]): NodeJSON => ({ type: 'gallery', content: figures })
const start = (content: NodeJSON) =>
  open(content, {
    extensions: [figure(), gallery()],
    features: [blockActionsFeature()],
    onAnnounce: () => {},
  })
const selectFigure = (editor: Editor, nth = 0) => {
  const { view } = editor
  view.dispatch(
    view.state.tr.setSelection(
      NodeSelection.create(view.state.doc, positionOf(editor, 'figure', nth)),
    ),
  )
}

describe('M6-T12-5: the gallery and block mode', () => {
  it('M6-T12-5: without block mode, Backspace and Delete on a selected figure act as before: the last one removes the gallery', () => {
    const editor = start(doc(p('before'), group(fig(CAT), fig(SEA)), p('after')))
    selectFigure(editor)
    expect(press(editor, { key: 'Backspace' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('before'), group(fig(SEA)), p('after')))
    selectFigure(editor)
    expect(press(editor, { key: 'Delete' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('before'), p('after')))
  })

  it('M6-T12-5: in block mode, Delete and Backspace delete the whole gallery block', () => {
    for (const key of ['Delete', 'Backspace']) {
      const editor = start(doc(p('before'), group(fig(CAT), fig(SEA)), p('after')))
      selectFigure(editor, 1)
      expect(press(editor, { key: 'Escape' })).toBe(true)
      expect(editor.view.state.selection).toBeInstanceOf(NodeSelection)
      expect(press(editor, { key })).toBe(true)
      expect([key, editor.getJSON()]).toEqual([key, doc(p('before'), p('after'))])
      closeAll()
    }
  })
})
