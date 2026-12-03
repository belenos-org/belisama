// SPDX-License-Identifier: CECILL-C
// The outline (M6-T5): `outline(state)` lists the headings in document order, and
// `editor.focusHeading(pos)` moves the caret to the start of one, focuses the editor and announces
// it politely. A selection change: it waits for a composition, and works in read-only mode.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { type Editor, outline, type Settled } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, h, li, open, p, quote, strong, text, ul } from './support/editing.ts'

afterEach(closeAll)

const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

const article = doc(
  h(1, 'Intro'),
  p('a'),
  h(2, 'Mé', text('thode', strong)),
  quote(h(3, 'Cité')),
  ul(li(p('b'))),
  h(2),
)

const live = (editor: Editor) =>
  editor.view.dom.parentElement?.querySelector('.belisama-live')?.textContent ?? ''

describe('outline', () => {
  it('lists every heading in document order, nested ones included, with its level, text and position', () => {
    const editor = open(article)
    const entries = outline(editor.view.state)
    expect(entries.map(({ level, text }) => [level, text])).toEqual([
      [1, 'Intro'],
      [2, 'Méthode'],
      [3, 'Cité'],
      [2, ''],
    ])
    for (const entry of entries) {
      expect(editor.view.state.doc.nodeAt(entry.pos)?.type.name).toBe('heading')
    }
  })

  it('is empty for a document without headings', () => {
    expect(outline(open(doc(p('a'), ul(li(p('b'))))).view.state)).toEqual([])
  })
})

describe('focusHeading', () => {
  it('puts the caret at the start of the heading text, focuses the editor and announces the heading', () => {
    const editor = open(article)
    const second = outline(editor.view.state)[1]?.pos as number
    expect(editor.focusHeading(second)).toBe('done')
    const { selection } = editor.view.state
    expect(selection.empty).toBe(true)
    expect(selection.from).toBe(second + 1)
    expect(document.activeElement).toBe(editor.view.dom)
    expect(live(editor)).toBe('Heading 2: Méthode')
  })

  it("announces with the host's string, through onAnnounce when given", () => {
    const announced: string[] = []
    const editor = open(article, {
      strings: { headingFocused: (level, title) => `Titre ${level} : ${title}` },
      onAnnounce: (said) => announced.push(said),
    })
    editor.focusHeading(outline(editor.view.state)[0]?.pos as number)
    expect(announced).toEqual(['Titre 1 : Intro'])
  })

  it('refuses a position that is not a heading, out of the document or not a whole number', () => {
    const editor = open(article)
    const before = editor.view.state.selection
    for (const pos of [1, -1, 10_000, 0.5, Number.NaN]) {
      expect(editor.focusHeading(pos)).toBe('refused')
    }
    expect(editor.view.state.selection.eq(before)).toBe(true)
    expect(live(editor)).toBe('')
  })

  it('works in read-only mode, where reading is moving around', () => {
    const editor = open(article, { editable: false })
    const third = outline(editor.view.state)[2]?.pos as number
    expect(editor.focusHeading(third)).toBe('done')
    expect(editor.view.state.selection.from).toBe(third + 1)
    expect(live(editor)).toBe('Heading 3: Cité')
  })

  it('waits for a composition, then goes to the same heading even if text moved it', async () => {
    const settled: Settled[] = []
    const editor = open(article, { onSettled: (outcome) => settled.push(outcome) })
    const { view } = editor
    const second = outline(view.state)[1]?.pos as number
    compose(editor, 'compositionstart')
    expect(editor.focusHeading(second)).toBe('queued')
    view.dispatch(view.state.tr.insertText('composé ', 1)) // the composed text, before it
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([{ name: 'focusHeading', outcome: 'done' }])
    const moved = outline(view.state)[1]?.pos as number
    expect(moved).toBe(second + 'composé '.length)
    expect(view.state.selection.from).toBe(moved + 1)
    expect(live(editor)).toBe('Heading 2: Méthode')
  })

  it('is settled refused when the heading is gone once the composition ends', async () => {
    const settled: Settled[] = []
    const editor = open(doc(p('a'), h(2, 'Gone')), {
      onSettled: (outcome) => settled.push(outcome),
    })
    const { view } = editor
    compose(editor, 'compositionstart')
    expect(editor.focusHeading(outline(view.state)[0]?.pos as number)).toBe('queued')
    view.dispatch(view.state.tr.setNodeMarkup(3, view.state.schema.nodes.paragraph))
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([{ name: 'focusHeading', outcome: 'refused' }])
    expect(live(editor)).toBe('')
  })

  it('is refused after destroy', () => {
    const editor = open(article)
    const first = outline(editor.view.state)[0]?.pos as number
    editor.destroy()
    expect(editor.focusHeading(first)).toBe('refused')
  })
})
