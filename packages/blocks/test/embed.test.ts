// SPDX-License-Identifier: CECILL-C
// The embed (M2-T8; ADR 0004, section 9): a link to a page, which belisama always renders as a
// link; in the editor only, a host's embed policy may show its own element above the link.

import {
  DocumentError,
  type EmbedChoice,
  type EmbedPicker,
  type EmbedPolicy,
  type NodeJSON,
} from '@belisama/core'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import { NodeSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultBlockStrings, embed } from '../src/index.ts'
import { testWindow } from './support/dom.ts' // first: the DOM globals exist before ProseMirror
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

afterEach(closeAll)

const URL_A = 'https://example.org/videos/1'
const URL_B = 'https://example.org/videos/2'
const em = (url: string, title = ''): NodeJSON => ({ type: 'embed', attrs: { url, title } })
const withEmbed = (options: Parameters<typeof embed>[0] = {}) => ({ extensions: [embed(options)] })
/** The links that core's link check refuses (FR-P2's list), and values that are not text. */
const HOSTILE: unknown[] = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  '  javascript:alert(1)',
  'java\tscript:alert(1)',
  '\u0000javascript:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
  'file:///etc/passwd',
  '',
  'https://example.org/\uFFFD',
  '%6Aavascript:alert(1)',
  null,
  3,
]

/** A pasted embed, its address escaped for the attribute. */
const embedHTML = (url: string, text: string) =>
  `<figure class="belisama-embed"><a class="belisama-embed-link" href="${url.replace(/"/g, '&quot;')}">${text}</a></figure>`

const selectEmbed = (editor: ReturnType<typeof open>) => {
  const { view } = editor
  view.dispatch(
    view.state.tr.setSelection(NodeSelection.create(view.state.doc, positionOf(editor, 'embed'))),
  )
}

/** A policy that records its calls and the elements it gave and saw destroyed. */
function recording(answer: (url: string) => boolean = () => true) {
  const calls: string[] = []
  const destroyed: string[] = []
  const policy: EmbedPolicy = (url) => {
    calls.push(url)
    if (!answer(url)) return null
    const dom = document.createElement('div')
    dom.className = 'host-player'
    dom.dataset.url = url
    const button = document.createElement('button')
    button.textContent = 'Play'
    dom.append(button)
    return { dom, destroy: () => destroyed.push(url) }
  }
  return { policy, calls, destroyed }
}

describe('FR-E1: an embed is a link', () => {
  it('FR-E1: the renderer writes a link, with the title or else the address', () => {
    expect(renderHTML(doc(em(URL_A, 'A talk')), withEmbed())).toBe(
      `<figure class="belisama-embed"><a class="belisama-embed-link" href="${URL_A}">A talk</a></figure>`,
    )
    expect(renderHTML(doc(em(URL_A)), withEmbed())).toBe(
      `<figure class="belisama-embed"><a class="belisama-embed-link" href="${URL_A}">${URL_A}</a></figure>`,
    )
  })

  it('FR-E1: without a policy the editor shows the link only, and nothing that loads', () => {
    const editor = open(doc(em(URL_A, 'A talk'), p('after')), withEmbed())
    const shown = editor.view.dom.querySelector('.belisama-embed')
    const link = shown?.querySelector('a')
    expect(link?.getAttribute('href')).toBe(URL_A)
    expect(link?.textContent).toBe('A talk')
    expect(
      editor.view.dom.querySelectorAll('iframe, video, audio, img, object, [src]').length,
    ).toBe(0)
  })

  it('FR-E1: a plain click on the link in the editor does not leave the page; a modified click is left to the browser', () => {
    const editor = open(doc(em(URL_A, 'A talk')), withEmbed())
    const link = editor.view.dom.querySelector('.belisama-embed a') as HTMLElement
    const click = (init: Record<string, unknown>) => {
      const event = new testWindow.MouseEvent('click', { bubbles: true, cancelable: true, ...init })
      link.dispatchEvent(event as unknown as Event)
      return event.defaultPrevented
    }
    expect(click({ button: 0 })).toBe(true)
    for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
      expect(click({ button: 0, [modifier]: true }), modifier).toBe(false)
    }
    expect(click({ button: 1 })).toBe(false)
  })

  it('FR-E1: JSON, Markdown and pasted HTML come back exactly', () => {
    const content = doc(p('before'), em(URL_A, 'A talk'), em(URL_B), p('after'))
    const editor = open(content, withEmbed())
    expect(editor.getJSON()).toEqual(content)
    setMarkdown(editor, getMarkdown(editor))
    expect(editor.getJSON()).toEqual(content)
    const pasted = open(doc(p('')), withEmbed())
    pasted.view.pasteHTML(renderHTML(content, withEmbed()))
    expect(pasted.getJSON().content?.filter((child) => child.type === 'embed')).toEqual([
      em(URL_A, 'A talk'),
      em(URL_B),
    ])
  })
})

describe('FR-E2: the embed policy', () => {
  it('FR-E2: shows the host element above the link, runs again when the address changes, and destroys what goes', () => {
    const { policy, calls, destroyed } = recording()
    const editor = open(doc(em(URL_A, 'A talk'), p('after')), withEmbed({ embedPolicy: policy }))
    const shown = () => editor.view.dom.querySelector('.belisama-embed') as HTMLElement
    expect(calls).toEqual([URL_A])
    const [frame, link] = [...shown().children]
    expect(frame?.querySelector('.host-player')?.getAttribute('data-url')).toBe(URL_A)
    expect(link?.tagName).toBe('A')
    selectEmbed(editor)
    expect(editor.run('setEmbed', { url: URL_A, title: 'Renamed' })).toBe('done')
    expect(calls).toEqual([URL_A])
    expect(shown().querySelector('a')?.textContent).toBe('Renamed')
    selectEmbed(editor)
    expect(editor.run('setEmbed', { url: URL_B })).toBe('done')
    expect(calls).toEqual([URL_A, URL_B])
    expect(destroyed).toEqual([URL_A])
    expect(shown().querySelector('.host-player')?.getAttribute('data-url')).toBe(URL_B)
    expect(shown().querySelectorAll('.host-player').length).toBe(1)
    editor.setJSON(doc(p('gone')))
    expect(destroyed).toEqual([URL_A, URL_B])
  })

  it('FR-E2: a policy that gives null, or fails, leaves the link alone', () => {
    const { policy, calls } = recording(() => false)
    const editor = open(doc(em(URL_A)), withEmbed({ embedPolicy: policy }))
    expect(calls).toEqual([URL_A])
    expect(editor.view.dom.querySelector('.belisama-embed')?.children.length).toBe(1)
    const failing = open(doc(em(URL_A)), {
      ...withEmbed({
        embedPolicy: () => {
          throw new Error('host failure')
        },
      }),
    })
    expect(failing.view.dom.querySelector('.belisama-embed a')?.getAttribute('href')).toBe(URL_A)
  })

  it('FR-E2: the policy only ever receives checked addresses', () => {
    const { policy, calls } = recording()
    const editor = open(doc(em(URL_A), p('x')), withEmbed({ embedPolicy: policy }))
    for (const url of HOSTILE) {
      selectEmbed(editor)
      editor.run('setEmbed', { url })
      caretIn(editor, 'paragraph', 0)
      editor.run('insertEmbed', { url })
      // Only text travels through a paste.
      if (typeof url === 'string') editor.view.pasteHTML(embedHTML(url, 'x'))
    }
    expect(calls.every((url) => url === URL_A)).toBe(true)
  })

  it("FR-E2: the editor leaves the host element's events to it", () => {
    const { policy } = recording()
    const editor = open(doc(em(URL_A), p('after')), withEmbed({ embedPolicy: policy }))
    selectEmbed(editor)
    const button = editor.view.dom.querySelector('.host-player button') as HTMLElement
    expect(press(editor, { key: 'Backspace' }, button)).toBe(false)
    expect(editor.getJSON()).toEqual(doc(em(URL_A), p('after')))
    expect(press(editor, { key: 'Backspace' })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('after')))
  })
})

describe('FR-E3: hostile addresses', () => {
  for (const url of HOSTILE) {
    it(`FR-E3: refuses ${JSON.stringify(url)} on every path`, () => {
      const editor = open(doc(em(URL_A), p('x')), withEmbed())
      const before = editor.getJSON()
      expect(() => editor.setJSON(doc(em(url as string)))).toThrow(DocumentError)
      expect(editor.run('insertEmbed', { url })).toBe('refused')
      selectEmbed(editor)
      expect(editor.run('setEmbed', { url })).toBe('refused')
      expect(editor.getJSON()).toEqual(before)
      caretIn(editor, 'paragraph', 0)
      if (typeof url === 'string') editor.view.pasteHTML(embedHTML(url, 'Kept text'))
      expect(editor.getJSON().content?.filter((child) => child.type === 'embed')).toEqual([
        em(URL_A),
      ])
      // Dropped as a link is: its text stays.
      if (typeof url === 'string') expect(JSON.stringify(editor.getJSON())).toContain('Kept text')
      setMarkdown(editor, `\`\`\`belisama:embed\n${JSON.stringify({ attrs: { url } })}\n\`\`\``)
      expect(JSON.stringify(editor.getJSON())).not.toContain('"embed"')
      expect(() => renderHTML(doc(em(url as string)), withEmbed())).toThrow(DocumentError)
    })
  }

  it('FR-E3: a title that is not text is refused', () => {
    const editor = open(doc(p('x')), withEmbed())
    expect(() => editor.setJSON(doc({ type: 'embed', attrs: { url: URL_A, title: 3 } }))).toThrow(
      DocumentError,
    )
    expect(editor.run('insertEmbed', { url: URL_A, title: 3 })).toBe('refused')
  })
})

describe('The embed picker, FR-B2, FR-B3, FR-B5', () => {
  function deferred() {
    const answers: Array<(choice: EmbedChoice | null) => void> = []
    const pickEmbed: EmbedPicker = () => new Promise((resolve) => answers.push(resolve))
    return { pickEmbed, answers }
  }
  const choose = (editor: ReturnType<typeof open>) => {
    type(editor, '/embed')
    return press(editor, { key: 'Enter' })
  }

  it('FR-E1: "Embed" removes /query at once, then inserts the chosen page as one undo step; a cancel inserts nothing', async () => {
    const { pickEmbed, answers } = deferred()
    const editor = open(doc(p('')), withEmbed({ pickEmbed }))
    expect(choose(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p()))
    answers[0]?.({ url: URL_A, title: 'A talk' })
    await settle()
    expect(editor.getJSON()).toEqual(doc(em(URL_A, 'A talk')))
    expect(editor.view.hasFocus()).toBe(true)
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p()))
    const { pickEmbed: second, answers: later } = deferred()
    const cancelled = open(doc(p('')), withEmbed({ pickEmbed: second }))
    choose(cancelled)
    later[0]?.(null)
    await settle()
    expect(cancelled.getJSON()).toEqual(doc(p()))
    expect(cancelled.view.hasFocus()).toBe(true)
    const throwing = open(doc(p('')), {
      ...withEmbed({
        pickEmbed: () => {
          throw new Error('no dialog')
        },
      }),
    })
    choose(throwing)
    await settle()
    expect(throwing.getJSON()).toEqual(doc(p()))
    expect(throwing.view.hasFocus()).toBe(true)
    const bare = open(doc(p('')), withEmbed())
    type(bare, '/')
    expect(bare.menu.state().items.map((item) => item.id)).not.toContain('embed')
  })

  it('FR-B2: insertEmbed and setEmbed during a composition wait for its end', async () => {
    const editor = open(doc(p('')), withEmbed())
    compose(editor, 'compositionstart')
    expect(editor.run('insertEmbed', { url: URL_A })).toBe('queued')
    expect(editor.getJSON()).toEqual(doc(p()))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(em(URL_A)))
  })

  it('FR-B3: the slash label comes from the strings', () => {
    const editor = open(
      doc(p('')),
      withEmbed({ strings: { slashEmbed: '[s1]' }, pickEmbed: async () => null }),
    )
    type(editor, '/')
    const labels = editor.menu.state().items.map((item) => item.label)
    expect(labels).toContain('[s1]')
    expect(labels).not.toContain(defaultBlockStrings.slashEmbed)
  })

  it('FR-B5: the host validator runs after the link check, on every path', () => {
    const validate = (attrs: Readonly<Record<string, unknown>>) =>
      String(attrs.url).startsWith('https://example.org/') ? null : 'embed: example.org only'
    const editor = open(doc(p('x')), withEmbed({ validate }))
    const other = 'https://other.example/v'
    expect(() => editor.setJSON(doc(em(other)))).toThrow(/example.org only/)
    expect(editor.run('insertEmbed', { url: other })).toBe('refused')
    expect(editor.run('insertEmbed', { url: URL_A })).toBe('done')
    editor.view.pasteHTML(renderHTML(doc(em(other)), withEmbed()))
    const embeds = (editor.getJSON().content ?? []).filter((child) => child.type === 'embed')
    expect(embeds).toEqual([em(URL_A)])
  })
})
