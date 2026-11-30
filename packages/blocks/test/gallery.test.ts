// SPDX-License-Identifier: CECILL-C
// The gallery (M2-T6; ADR 0004, section 7): a group of figures, possibly empty, that edits never
// fill with an invalid figure; its rendering, Markdown, paste, picker and strings.

import {
  ConfigurationError,
  createEditor,
  type Editor,
  type ImageChoice,
  type ImagePicker,
  type NodeJSON,
  nodeRefusal,
} from '@belisama/core'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { NodeSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultBlockStrings, figure, gallery } from '../src/index.ts'
import './support/dom.ts' // first: the DOM globals exist before ProseMirror
import {
  caretIn,
  closeAll,
  compose,
  doc,
  open,
  p,
  positionOf,
  press,
  settle,
  type,
} from './support/editing.ts'
import { CAT, fig, SEA } from './support/figures.ts'

afterEach(closeAll)

const group = (...figures: NodeJSON[]): NodeJSON => ({
  type: 'gallery',
  ...(figures.length > 0 && { content: figures }),
})
const withGallery = (options: Parameters<typeof gallery>[0] = {}) => ({
  extensions: [
    figure({ ...(options.pickImages && { pickImages: options.pickImages }) }),
    gallery(options),
  ],
})
const LABEL = defaultBlockStrings.galleryLabel
const GROUP_OPEN = `<div class="belisama-gallery" role="group" aria-label="${LABEL}">`
const figureHTML = (src: string, alt: string) =>
  `<figure class="belisama-figure"><img src="${src}" alt="${alt}"><figcaption><span class="belisama-figure-caption"></span></figcaption></figure>`

/** Every figure of the document is valid, and the document itself is. */
function allValid(editor: Editor): void {
  const { doc: current } = editor.view.state
  expect(nodeRefusal(current)).toBeNull()
  current.descendants((node) => {
    if (node.type.name === 'figure') {
      expect(typeof node.attrs.src).toBe('string')
      expect(String(node.attrs.alt).trim()).not.toBe('')
    }
    return true
  })
}

describe('FR-GL1: round trips', () => {
  const FILLED = doc(p('before'), group(fig(CAT, 'Tom'), fig(SEA)), p('after'))
  const EMPTY = doc(p('before'), group(), p('after'))

  for (const [name, content] of [
    ['a gallery of figures', FILLED],
    ['an empty gallery', EMPTY],
  ] as const) {
    it(`FR-GL1: ${name} is saved, rendered, exported to Markdown and pasted back exactly`, () => {
      const editor = open(content, withGallery())
      expect(editor.getJSON()).toEqual(content)
      setMarkdown(editor, getMarkdown(editor))
      expect(editor.getJSON()).toEqual(content)
      const html = renderHTML(content, withGallery())
      const pasted = open(doc(p('')), withGallery())
      pasted.view.pasteHTML(html)
      const galleries = (pasted.getJSON().content ?? []).filter((child) => child.type === 'gallery')
      expect(galleries).toEqual(content.content?.filter((child) => child.type === 'gallery'))
    })
  }

  it('FR-GL1: the HTML is div.belisama-gallery with role="group" and a name', () => {
    expect(renderHTML(doc(group(fig(CAT), fig(SEA))), withGallery())).toBe(
      `${GROUP_OPEN}${figureHTML('/cat.png', 'A cat')}${figureHTML('/sea.jpg', 'The sea')}</div>`,
    )
    expect(renderHTML(doc(group()), withGallery())).toBe(`${GROUP_OPEN}</div>`)
    const editor = open(doc(group(fig(CAT))), withGallery())
    const shown = editor.view.dom.querySelector('.belisama-gallery')
    expect(shown?.getAttribute('role')).toBe('group')
    expect(shown?.getAttribute('aria-label')).toBe(LABEL)
  })

  it('FR-GL1: a gallery needs the figure; it refuses a figure that is not valid', () => {
    const mount = document.createElement('div')
    expect(() => createEditor({ mount, extensions: [gallery()] })).toThrow(ConfigurationError)
    const editor = open(doc(p('x')), withGallery())
    expect(() =>
      editor.setJSON(doc(group({ type: 'figure', attrs: { src: '/a.png', alt: ' ' } }))),
    ).toThrow()
    expect(() => editor.setJSON(doc(group(p('x'))))).toThrow()
    expect(editor.getJSON()).toEqual(doc(p('x')))
  })
})

describe('FR-GL2: the gallery command and the picker', () => {
  function deferred() {
    const requests: Array<{ multiple: boolean; answer: (images: ImageChoice[]) => void }> = []
    const pickImages: ImagePicker = (request) =>
      new Promise((resolve) => requests.push({ multiple: request.multiple, answer: resolve }))
    return { pickImages, requests }
  }
  const choose = (editor: Editor) => {
    type(editor, '/gallery')
    return press(editor, { key: 'Enter' })
  }
  const INVALID = { src: 'javascript:alert(1)', alt: 'Bad' }

  it('FR-GL2: "Gallery" asks for several images and inserts the valid ones in one undo step', async () => {
    const { pickImages, requests } = deferred()
    const editor = open(doc(p('')), withGallery({ pickImages }))
    expect(choose(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p()))
    expect(requests.map((request) => request.multiple)).toEqual([true])
    requests[0]?.answer([{ ...CAT, caption: 'Tom' }, INVALID, { ...SEA, alt: ' ' }, SEA])
    await settle()
    expect(editor.getJSON()).toEqual(doc(group(fig(CAT, 'Tom'), fig(SEA))))
    expect(editor.view.hasFocus()).toBe(true)
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p()))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('/gallery')))
  })

  it('FR-GL2: with no image, or none valid, nothing is inserted', async () => {
    for (const answer of [[], [INVALID], [{ ...CAT, alt: '' }]]) {
      const { pickImages, requests } = deferred()
      const editor = open(doc(p('')), withGallery({ pickImages }))
      choose(editor)
      requests[0]?.answer(answer)
      await settle()
      expect(editor.getJSON()).toEqual(doc(p()))
    }
    const editor = open(doc(p('x')), withGallery())
    expect(editor.run('insertGallery', [INVALID])).toBe('refused')
    expect(editor.run('insertGallery', [])).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('x')))
  })

  it('FR-GL2: from a caption, the gallery goes after the figure; without a picker the entry is absent', () => {
    const editor = open(doc(fig(CAT, 'Tom')), withGallery())
    caretIn(editor, 'figure', 1)
    expect(editor.run('insertGallery', [SEA])).toBe('done')
    expect(editor.getJSON()).toEqual(doc(fig(CAT, 'Tom'), group(fig(SEA))))
    const bare = open(doc(p('')), withGallery())
    type(bare, '/')
    expect(bare.menu.state().items.map((item) => item.id)).not.toContain('gallery')
  })

  it('FR-B2: insertGallery during a composition waits for its end', async () => {
    const editor = open(doc(p('')), withGallery())
    compose(editor, 'compositionstart')
    expect(editor.run('insertGallery', [CAT])).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p()))
    compose(editor, 'compositionend')
    await settle()
    expect(JSON.stringify(editor.getJSON())).toContain('"gallery"')
  })
})

describe('FR-GL3: edits never make an invalid figure', () => {
  const start = () => open(doc(p('before'), group(fig(CAT), fig(SEA)), p('after')), withGallery())

  it('FR-GL3: text typed between two figures splits the gallery around a paragraph', () => {
    const editor = start()
    const { view } = editor
    view.dispatch(view.state.tr.insertText('x', positionOf(editor, 'figure', 1)))
    allValid(editor)
    expect(editor.getJSON()).toEqual(
      doc(p('before'), group(fig(CAT)), p('x'), group(fig(SEA)), p('after')),
    )
  })

  it('FR-GL3: deleting a figure keeps the others; deleting the last one removes the gallery', () => {
    const editor = start()
    const { view } = editor
    const select = (nth: number) =>
      view.dispatch(
        view.state.tr.setSelection(
          NodeSelection.create(view.state.doc, positionOf(editor, 'figure', nth)),
        ),
      )
    select(0)
    press(editor, { key: 'Backspace' })
    expect(editor.getJSON()).toEqual(doc(p('before'), group(fig(SEA)), p('after')))
    select(0)
    press(editor, { key: 'Delete' })
    expect(editor.getJSON()).toEqual(doc(p('before'), p('after')))
    allValid(editor)
  })

  it('FR-GL3: HTML pasted inside a gallery never makes a figure without its attributes', () => {
    const editor = start()
    const { view } = editor
    view.dispatch(
      view.state.tr.setSelection(
        NodeSelection.create(view.state.doc, positionOf(editor, 'figure')),
      ),
    )
    view.pasteHTML('<p>One</p><figure><figcaption>No image</figcaption></figure><p>Two</p>')
    allValid(editor)
    caretIn(editor, 'figure', 0)
    view.pasteHTML(`<p>Three</p>${figureHTML('/b.png', 'B')}`)
    allValid(editor)
    expect(JSON.stringify(editor.getJSON())).toContain('Three')
  })

  it('FR-GL3: Enter in a caption of a gallery makes a paragraph after the gallery', () => {
    const editor = start()
    caretIn(editor, 'figure', 0)
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('before'), group(fig(CAT), fig(SEA)), p(), p('after')))
    expect(editor.view.state.selection.$from.parent.type.name).toBe('paragraph')
  })
})

describe('FR-B3, FR-B5: strings and host validation', () => {
  it('FR-B3: the group name and the slash label come from the strings', () => {
    const strings = { galleryLabel: '[s1]', slashGallery: '[s2]' }
    const editor = open(doc(group(fig(CAT)), p('')), {
      extensions: [figure(), gallery({ strings, pickImages: async () => [] })],
    })
    expect(editor.view.dom.querySelector('.belisama-gallery')?.getAttribute('aria-label')).toBe(
      '[s1]',
    )
    caretIn(editor, 'paragraph', 0)
    type(editor, '/')
    const labels = editor.menu.state().items.map((item) => item.label)
    expect(labels).toContain('[s2]')
    expect(labels).not.toContain(defaultBlockStrings.slashGallery)
  })

  it('FR-B5: the host validator of the gallery runs on every path', () => {
    const extensions = [figure(), gallery({ validate: () => 'gallery: not here' })]
    const editor = open(doc(p('x')), { extensions })
    expect(() => editor.setJSON(doc(group(fig(CAT))))).toThrow(/not here/)
    expect(editor.run('insertGallery', [CAT])).toBe('refused')
    editor.view.pasteHTML(`${GROUP_OPEN}${figureHTML('/cat.png', 'A cat')}</div>`)
    expect(JSON.stringify(editor.getJSON())).not.toContain('"gallery"')
    setMarkdown(editor, getMarkdown(open(doc(group(fig(CAT))), withGallery())))
    expect(JSON.stringify(editor.getJSON())).not.toContain('"gallery"')
  })
})
