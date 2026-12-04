// SPDX-License-Identifier: CECILL-C
// The figure (M2-T5; ADR 0004, sections 3, 4 and 6): an image with required alternative text, a
// caption, a credit and dimensions; its node view, keys, Markdown, paste, picker and strings.

import { DocumentError, type Editor, type ImageChoice, type ImagePicker } from '@belisama/core'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { type BlockStrings, defaultBlockStrings, figure } from '../src/index.ts'
import { testWindow } from './support/dom.ts' // first: the DOM globals exist before ProseMirror
import {
  br,
  caretIn,
  closeAll,
  compose,
  doc,
  fire,
  li,
  open,
  p,
  positionOf,
  press,
  settle,
  strong,
  text,
  type,
  ul,
} from './support/editing.ts'
import { CAT, fig } from './support/figures.ts'

afterEach(closeAll)

const FULL = fig(
  { src: '/cat.png', alt: 'A cat on a mat', credit: 'Photo: Ana', width: 640, height: 480 },
  'Tom ',
  text('the', strong),
  ' cat',
)
const FULL_HTML =
  '<figure class="belisama-figure"><img src="/cat.png" alt="A cat on a mat" width="640" height="480"><figcaption><span class="belisama-figure-caption">Tom <strong>the</strong> cat</span><small class="belisama-figure-credit">Photo: Ana</small></figcaption></figure>'

const withFigure = (options: Parameters<typeof figure>[0] = {}) => ({
  extensions: [figure(options)],
})
const fields = (editor: Editor) => {
  const inputs = [...editor.view.dom.querySelectorAll('input')] as HTMLInputElement[]
  return { alt: inputs[0] as HTMLInputElement, credit: inputs[1] as HTMLInputElement }
}
const attrsOf = (editor: Editor) =>
  editor.view.state.doc.nodeAt(positionOf(editor, 'figure'))?.attrs

describe('FR-F1: round trips', () => {
  it('FR-F1: JSON is saved as loaded, and the HTML is figure > img + figcaption with the credit', () => {
    const editor = open(doc(FULL, p('after')), withFigure())
    expect(editor.getJSON()).toEqual(doc(FULL, p('after')))
    expect(renderHTML(doc(FULL), withFigure())).toBe(FULL_HTML)
    const plain = fig(CAT)
    expect(renderHTML(doc(plain), withFigure())).toBe(
      '<figure class="belisama-figure"><img src="/cat.png" alt="A cat"><figcaption><span class="belisama-figure-caption"></span></figcaption></figure>',
    )
  })

  it('FR-F1: its own HTML pasted back gives the same figure', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(FULL_HTML)
    expect(editor.getJSON().content?.find((child) => child.type === 'figure')).toEqual(FULL)
  })

  it('FR-F1: a foreign figure, and an image alone in its block, are pasted as figures', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(
      '<figure><img src="https://example.org/a.jpg" alt="Sea" width="x"><figcaption>The <em>sea</em></figcaption></figure><p><span><img src="/b.png" alt="Sky"></span></p><img src="/c.png" alt="Cloud">',
    )
    const figures = (editor.getJSON().content ?? []).filter((child) => child.type === 'figure')
    expect(figures).toEqual([
      fig({ src: 'https://example.org/a.jpg', alt: 'Sea' }, 'The ', text('sea', { type: 'em' })),
      fig({ src: '/b.png', alt: 'Sky' }),
      fig({ src: '/c.png', alt: 'Cloud' }),
    ])
  })

  it('FR-F1: empty wrappers beside an image, and a div around it, still make a figure', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(
      '<p class="MsoNormal"><span><img src="https://example.org/a.png" alt="Cat"></span><span><o:p></o:p></span></p><p><span><img src="/b.png" alt="Bird"></span><span>&nbsp;</span></p><figure><div><img src="/c.png" alt="Cow"></div><figcaption>Cap</figcaption></figure>',
    )
    const figures = (editor.getJSON().content ?? []).filter((child) => child.type === 'figure')
    expect(figures).toEqual([
      fig({ src: 'https://example.org/a.png', alt: 'Cat' }),
      fig({ src: '/b.png', alt: 'Bird' }),
      fig({ src: '/c.png', alt: 'Cow' }, 'Cap'),
    ])
  })

  it('FR-F1: an image inside a line of text is not a figure; the line stays whole', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(
      '<p>Great news <img class="emoji" src="https://cdn.example.org/party.png" alt="party"> see you</p>',
    )
    expect(editor.getJSON()).toEqual(doc(p('Great news see you')))
  })

  it('FR-F1: a foreign figure holding more than an image and a caption is read as its parts', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(
      '<figure><img src="/a.png" alt="A"><p>Important paragraph</p><figcaption>Cap</figcaption></figure><figure><img src="/d.png" alt="D"><div>Important div</div><figcaption>Cap</figcaption></figure>',
    )
    const json = JSON.stringify(editor.getJSON())
    expect(json).toContain('Important paragraph')
    expect(json).toContain('Important div')
    expect(json).toContain('Cap')
    expect(json).toContain('"src":"/a.png"')
  })
})

describe('FR-F2: refusals', () => {
  const INVALID: Record<string, Record<string, unknown>> = {
    'no alternative text': { src: '/a.png' },
    'blank alternative text': { src: '/a.png', alt: '  ' },
    'no source': { alt: 'A' },
    'a hostile source': { src: 'javascript:alert(1)', alt: 'A' },
    'an SVG data source': { src: 'data:image/svg+xml;base64,PHN2Zy8+', alt: 'A' },
    'a credit that is not text': { src: '/a.png', alt: 'A', credit: 3 },
    'a width of zero': { src: '/a.png', alt: 'A', width: 0 },
    'a height that is not whole': { src: '/a.png', alt: 'A', height: 2.5 },
  }
  for (const [name, attrs] of Object.entries(INVALID)) {
    it(`FR-F2: refuses ${name} on JSON load and insertion`, () => {
      const editor = open(doc(p('x')), withFigure())
      expect(() => editor.setJSON(doc({ type: 'figure', attrs }, p('x')))).toThrow(DocumentError)
      expect(editor.run('insertFigure', attrs)).toBe('refused')
      expect(editor.getJSON()).toEqual(doc(p('x')))
    })
  }

  it('FR-F2: paste and Markdown drop images without alternative text or with a hostile source, keeping the text', () => {
    const editor = open(doc(p('')), withFigure())
    editor.view.pasteHTML(
      '<p>before <img src="/a.png"> after</p><figure><img src="javascript:x" alt="Bad"><figcaption>Kept caption</figcaption></figure>',
    )
    const pasted = JSON.stringify(editor.getJSON())
    expect(pasted).not.toContain('"figure"')
    expect(pasted).toContain('after')
    expect(pasted).toContain('Kept caption')
    setMarkdown(editor, '![](/a.png)\n\n![Bad](javascript:alert(1))\n\nend')
    expect(JSON.stringify(editor.getJSON())).not.toContain('"figure"')
  })
})

describe('FR-F3: the node view', () => {
  it('FR-F3: shows the image without referrer, lazily, with labelled fields from the strings', () => {
    const editor = open(doc(FULL), withFigure())
    const img = editor.view.dom.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('/cat.png')
    expect(img.getAttribute('alt')).toBe('A cat on a mat')
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('decoding')).toBe('async')
    const { alt, credit } = fields(editor)
    expect(alt.closest('label')?.textContent).toContain(defaultBlockStrings.figureAlt)
    expect(credit.closest('label')?.textContent).toContain(defaultBlockStrings.figureCredit)
    expect(alt.getAttribute('aria-required')).toBe('true')
    expect(alt.value).toBe('A cat on a mat')
    expect(credit.value).toBe('Photo: Ana')
    expect(alt.tabIndex).toBe(-1)
    // The fields sit beside the figure, whose figcaption stays its last child (WHATWG).
    const shown = editor.view.nodeDOM(0) as HTMLElement
    expect(shown.className).toContain('belisama-figure-view')
    const figureDOM = shown.querySelector('figure.belisama-figure') as HTMLElement
    expect([...figureDOM.children].map((child) => child.tagName)).toEqual(['IMG', 'FIGCAPTION'])
    expect(shown.querySelector('.belisama-figure-fields')?.parentElement).toBe(shown)
    expect([alt.className, credit.className]).toEqual([
      'belisama-figure-alt-field',
      'belisama-figure-credit-field',
    ])
    // "Required" is said once: by aria-required, the visible marker being hidden from readers.
    const marker = alt.closest('label')?.querySelector('[aria-hidden="true"]')
    expect(marker?.textContent).toBe(defaultBlockStrings.figureRequired)
  })

  it('FR-F3: each commit is one undo step; a blank text is refused and the last valid one restored', () => {
    const editor = open(doc(fig(CAT), p('after')), withFigure())
    const { alt, credit } = fields(editor)
    alt.value = 'A grey cat'
    fire(alt, 'change')
    credit.value = 'Ana'
    press(editor, { key: 'Enter' }, credit)
    expect(attrsOf(editor)).toMatchObject({ alt: 'A grey cat', credit: 'Ana' })
    const status = editor.view.dom.querySelector('[role="status"]') as HTMLElement
    expect(status.textContent).toBe('')
    alt.value = '   '
    fire(alt, 'input')
    expect(alt.getAttribute('aria-invalid')).toBe('true')
    expect(status.textContent).toBe(defaultBlockStrings.figureAltRequired)
    expect(alt.getAttribute('aria-describedby')).toBe(status.id)
    fire(alt, 'change')
    expect(attrsOf(editor)?.alt).toBe('A grey cat')
    expect(alt.value).toBe('A grey cat')
    expect(alt.hasAttribute('aria-invalid')).toBe(false)
    // The message stays to explain the restored text, until the next edit.
    expect(status.textContent).toBe(defaultBlockStrings.figureAltRequired)
    alt.value = 'A grey cat!'
    fire(alt, 'input')
    expect(status.textContent).toBe('')
    alt.value = 'A grey cat'
    fire(alt, 'input')
    editor.run('undo')
    expect(attrsOf(editor)).toMatchObject({ alt: 'A grey cat', credit: '' })
    editor.run('undo')
    expect(attrsOf(editor)).toMatchObject({ alt: 'A cat', credit: '' })
  })

  it('FR-F3: commits nothing on Enter during a composition, and keeps a focused field as typed', () => {
    const editor = open(doc(fig(CAT), p('after')), withFigure())
    const { alt, credit } = fields(editor)
    alt.focus()
    alt.value = 'A cat typed'
    press(editor, { key: 'Enter', isComposing: true }, alt)
    expect(attrsOf(editor)?.alt).toBe('A cat')
    credit.value = 'Ana'
    fire(credit, 'change')
    expect(attrsOf(editor)?.credit).toBe('Ana')
    expect(alt.value).toBe('A cat typed')
  })

  it('FR-F3: Tab from the caption or the selected figure reaches the fields; Escape returns to the caption', () => {
    const editor = open(doc(p('before'), fig(CAT, 'Caption'), p('after')), withFigure())
    const { alt, credit } = fields(editor)
    caretIn(editor, 'figure', 3)
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(document.activeElement).toBe(alt)
    fire(alt, 'focusin')
    expect(alt.tabIndex).toBe(0)
    expect(credit.tabIndex).toBe(0)
    press(editor, { key: 'Escape' }, alt)
    expect(editor.view.hasFocus()).toBe(true)
    const { $from } = editor.view.state.selection
    expect($from.parent.type.name).toBe('figure')
    expect($from.parentOffset).toBe('Caption'.length)
    caretIn(editor, 'paragraph', 0)
    expect(press(editor, { key: 'Tab' })).toBe(false)
    // A second editor that never had focus: happy-dom reads a focused node selection back as text.
    const other = open(doc(p('before'), fig(CAT, 'Caption')), withFigure())
    const { view } = other
    view.dispatch(
      view.state.tr.setSelection(NodeSelection.create(view.state.doc, positionOf(other, 'figure'))),
    )
    expect(press(other, { key: 'Tab' })).toBe(true)
    expect(document.activeElement).toBe(fields(other).alt)
  })

  it('FR-F3: a destroyed node view no longer commits', () => {
    const editor = open(doc(fig(CAT), p('after')), withFigure())
    const { alt } = fields(editor)
    editor.setJSON(doc(p('only')))
    alt.value = 'Late'
    fire(alt, 'change')
    expect(editor.getJSON()).toEqual(doc(p('only')))
    // Its listeners are gone too: a blank field is no longer marked.
    alt.value = ''
    fire(alt, 'input')
    expect(alt.getAttribute('aria-invalid')).toBeNull()
  })
})

describe('FR-F4: caption keys', () => {
  const after = (editor: Editor) => editor.view.state.selection.$from.parent

  for (const [where, offset] of [
    ['start', 0],
    ['middle', 3],
    ['end', 'end'],
  ] as const) {
    it(`FR-F4: Enter at the ${where} of a caption makes a paragraph after the figure`, () => {
      const editor = open(doc(fig(CAT, 'Caption'), p('after')), withFigure())
      caretIn(editor, 'figure', offset)
      expect(press(editor, { key: 'Enter' })).toBe(true)
      expect(editor.getJSON()).toEqual(doc(fig(CAT, 'Caption'), p(), p('after')))
      expect(after(editor).type.name).toBe('paragraph')
      expect(after(editor).content.size).toBe(0)
    })
  }

  it('FR-F4: Enter in an empty caption inside a nested list item keeps the figure', () => {
    const nested = doc(ul(li(p('outer'), ul(li(p('inner'), fig(CAT))))))
    const editor = open(nested, withFigure())
    caretIn(editor, 'figure', 0)
    press(editor, { key: 'Enter' })
    expect(JSON.stringify(editor.getJSON())).toContain('"figure"')
    expect(editor.getJSON()).toEqual(doc(ul(li(p('outer'), ul(li(p('inner'), fig(CAT), p()))))))
  })

  it('FR-F4: Shift-Enter breaks the caption; Backspace and Delete never merge it or delete the image', () => {
    const editor = open(doc(p('before'), fig(CAT, 'Caption')), withFigure())
    caretIn(editor, 'figure', 3)
    press(editor, { key: 'Enter', shift: true })
    expect(editor.getJSON()).toEqual(doc(p('before'), fig(CAT, 'Cap', br, 'tion')))
    caretIn(editor, 'figure', 0)
    press(editor, { key: 'Backspace' })
    caretIn(editor, 'paragraph', 'end')
    press(editor, { key: 'Delete' })
    expect(editor.getJSON()).toEqual(doc(p('before'), fig(CAT, 'Cap', br, 'tion')))
  })
})

describe('FR-F4: paste into a caption', () => {
  it('FR-F4: a figure or paragraphs pasted into a caption become its text; the image and credit are not copied', () => {
    const SEA = { src: '/sea.jpg', alt: 'The sea' }
    const editor = open(doc(fig(SEA, 'sea cap'), p('after')), withFigure())
    caretIn(editor, 'figure', 3)
    editor.view.pasteHTML(FULL_HTML)
    caretIn(editor, 'figure', 'end')
    editor.view.pasteHTML('<p>one</p><p>two</p>')
    expect(editor.getJSON()).toEqual(
      doc(fig(SEA, 'seaTom ', text('the', strong), ' cat capone two'), p('after')),
    )
  })
})

describe('FR-F5: Markdown', () => {
  it('FR-F5: an image alone in a paragraph becomes a figure and comes back the same', () => {
    const editor = open(doc(p('x')), withFigure())
    const alt = 'A [cat] *and* `dog` \\ & <x> !'
    const markdown = `![${alt.replace(/[\\[\]*_`<>&!]/g, '\\$&')}](</a b.png> "Tom \\"the\\" cat")`
    setMarkdown(editor, markdown)
    expect(editor.getJSON()).toEqual(doc(fig({ src: '/a%20b.png', alt }, 'Tom "the" cat')))
    expect(getMarkdown(editor)).toBe(
      `![${alt.replace(/[\\[\]*_`<>&!]/g, '\\$&')}](/a%20b.png "Tom \\"the\\" cat")`,
    )
    setMarkdown(editor, getMarkdown(editor))
    expect(editor.getJSON()).toEqual(doc(fig({ src: '/a%20b.png', alt }, 'Tom "the" cat')))
  })

  it('FR-F5: the documented losses, and only those: caption marks and breaks, credit, dimensions', () => {
    const editor = open(doc(FULL, fig(CAT, 'One', br, 'two')), withFigure())
    setMarkdown(editor, getMarkdown(editor))
    expect(editor.getJSON()).toEqual(
      doc(fig({ src: '/cat.png', alt: 'A cat on a mat' }, 'Tom the cat'), fig(CAT, 'One two')),
    )
  })

  it('FR-F5: entities, backslashes and line breaks in a source, a caption or an alternative text come back as written', () => {
    const editor = open(
      doc(
        fig({ src: '/a.png?x=1&amp;y=2', alt: 'Tom &amp; Jerry' }, '&amp; *x* \\ `y`'),
        fig({ src: '/b.png', alt: 'two\nlines' }, 'line1\n\nline2'),
        fig({ src: '/c\\_d.png', alt: 'C' }),
      ),
      withFigure(),
    )
    setMarkdown(editor, getMarkdown(editor))
    expect(editor.getJSON()).toEqual(
      doc(
        fig({ src: '/a.png?x=1&amp;y=2', alt: 'Tom &amp; Jerry' }, '&amp; *x* \\ `y`'),
        fig({ src: '/b.png', alt: 'two lines' }, 'line1 line2'),
        fig({ src: '/c%5C_d.png', alt: 'C' }),
      ),
    )
  })

  it('FR-F5: an image inside text, or with a source the schema refuses, stays text', () => {
    const editor = open(doc(p('x')), withFigure())
    setMarkdown(editor, 'see ![a cat](/a.png) here\n\n![blob](blob:https://example.org/1)')
    expect(editor.getJSON()).toEqual(doc(p('see a cat here'), p('blob')))
    const blobs = open(doc(p('x')), { ...withFigure(), imageProtocols: ['blob'] })
    setMarkdown(blobs, '![blob](blob:https://example.org/1)')
    expect(blobs.getJSON()).toEqual(doc(fig({ src: 'blob:https://example.org/1', alt: 'blob' })))
  })
})

describe('FR-F6, FR-A2: the image picker', () => {
  /** A picker whose answer the test gives later. */
  function deferred() {
    const requests: Array<{ multiple: boolean; answer: (images: ImageChoice[]) => void }> = []
    const pickImages: ImagePicker = (request) =>
      new Promise((resolve) => requests.push({ multiple: request.multiple, answer: resolve }))
    return { pickImages, requests }
  }
  const choose = (editor: Editor) => {
    type(editor, '/image')
    return press(editor, { key: 'Enter' })
  }

  it('FR-F6: "Image" removes /query at once, then inserts the chosen image as one undo step', async () => {
    const { pickImages, requests } = deferred()
    const editor = open(doc(p('')), withFigure({ pickImages }))
    expect(choose(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p()))
    expect(requests.map((r) => r.multiple)).toEqual([false])
    requests[0]?.answer([{ ...CAT, caption: 'Tom', credit: 'Ana', width: 4, height: 3 }])
    await settle()
    expect(editor.getJSON()).toEqual(
      doc(fig({ ...CAT, credit: 'Ana', width: 4, height: 3 }, 'Tom')),
    )
    expect(editor.view.hasFocus()).toBe(true)
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p()))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('/image')))
  })

  it('FR-F6: a cancel changes nothing but the removal of /query; without a picker the entry is absent', async () => {
    const { pickImages, requests } = deferred()
    const editor = open(doc(p('')), withFigure({ pickImages }))
    choose(editor)
    requests[0]?.answer([])
    await settle()
    expect(editor.getJSON()).toEqual(doc(p()))
    const bare = open(doc(p('')), withFigure())
    type(bare, '/')
    expect(bare.menu.state().items.map((item) => item.id)).not.toContain('image')
  })

  it('FR-A2: an answer during a composition waits for its end', async () => {
    const settled: unknown[] = []
    const { pickImages, requests } = deferred()
    const editor = open(doc(p('')), {
      ...withFigure({ pickImages }),
      onSettled: (s) => settled.push(s),
    })
    choose(editor)
    compose(editor, 'compositionstart')
    requests[0]?.answer([CAT])
    await settle()
    expect(editor.getJSON()).toEqual(doc(p()))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(fig(CAT)))
    expect(settled).toEqual([{ name: 'insertFigure', outcome: 'done' }])
  })

  it('FR-A2: the image lands at the selection of that moment, never inside a caption', async () => {
    const { pickImages, requests } = deferred()
    const editor = open(doc(p(''), fig(CAT, 'Caption')), withFigure({ pickImages }))
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
    choose(editor)
    caretIn(editor, 'figure', 3)
    requests[0]?.answer([{ src: '/dog.png', alt: 'A dog' }])
    await settle()
    expect(editor.getJSON()).toEqual(
      doc(p(), fig(CAT, 'Caption'), fig({ src: '/dog.png', alt: 'A dog' })),
    )
  })

  it('FR-A2: an answer after the editor was destroyed, an invalid image, or a failing picker change nothing', async () => {
    const { pickImages, requests } = deferred()
    const editor = open(doc(p('')), withFigure({ pickImages }))
    choose(editor)
    requests[0]?.answer([{ src: 'javascript:x', alt: 'Bad' }])
    await settle()
    expect(editor.getJSON()).toEqual(doc(p()))
    choose(editor)
    const before = editor.view.state.doc
    editor.destroy()
    requests[1]?.answer([CAT])
    await settle()
    expect(editor.view.state.doc).toBe(before)
    const failing = open(
      doc(p('')),
      withFigure({ pickImages: () => Promise.reject(new Error('no')) }),
    )
    choose(failing)
    await settle()
    expect(failing.getJSON()).toEqual(doc(p()))
  })
})

describe('FR-B2, FR-B3, FR-B5', () => {
  it('FR-B2: insertion and node-view commits are queued during a composition', async () => {
    const editor = open(doc(fig(CAT), p('after')), withFigure())
    compose(editor, 'compositionstart')
    expect(editor.run('insertFigure', { src: '/b.png', alt: 'B' })).toBe('queued')
    const { alt } = fields(editor)
    alt.value = 'Changed'
    fire(alt, 'change')
    expect(attrsOf(editor)?.alt).toBe('A cat')
    compose(editor, 'compositionend')
    await settle()
    expect(attrsOf(editor)?.alt).toBe('Changed')
    expect(JSON.stringify(editor.getJSON())).toContain('/b.png')
  })

  it('FR-B3: no default string of blocks appears when the host gives them all', () => {
    const strings: BlockStrings = Object.fromEntries(
      Object.entries(defaultBlockStrings).map(([key, value], index) => [
        key,
        typeof value === 'function' ? () => `[s${index}]` : `[s${index}]`,
      ]),
    ) as unknown as BlockStrings
    const editor = open(doc(fig(CAT), p('')), withFigure({ strings, pickImages: async () => [] }))
    const shown = editor.view.dom.parentElement?.textContent ?? ''
    for (const value of Object.values(defaultBlockStrings)) {
      if (typeof value === 'string') expect(shown).not.toContain(value)
    }
    caretIn(editor, 'paragraph', 0)
    type(editor, '/')
    const labels = editor.menu.state().items.map((item) => item.label)
    expect(labels).toContain(strings.slashImage)
    for (const value of Object.values(defaultBlockStrings)) expect(labels).not.toContain(value)
  })

  it("FR-B5: the host's validator runs after the block's own checks, on every path", () => {
    const seen: unknown[] = []
    const validate = (attrs: Readonly<Record<string, unknown>>) => {
      seen.push(attrs.alt)
      return String(attrs.src).startsWith('https://example.org/') ? null : 'only our images'
    }
    const editor = open(doc(p('x')), withFigure({ validate }))
    expect(() => editor.setJSON(doc(fig(CAT)))).toThrow(/figure: only our images/)
    expect(() =>
      editor.setJSON(doc({ type: 'figure', attrs: { src: '/a.png', alt: ' ' } })),
    ).toThrow(/alt/)
    expect(seen).not.toContain(' ')
    expect(editor.run('insertFigure', CAT)).toBe('refused')
    expect(editor.run('insertFigure', { ...CAT, src: 'https://example.org/c.png' })).toBe('done')
    editor.view.pasteHTML('<img src="/c.png" alt="C">')
    setMarkdown(editor, '![C](/c.png)')
    expect(JSON.stringify(editor.getJSON())).not.toContain('/c.png')
  })
})

void testWindow
