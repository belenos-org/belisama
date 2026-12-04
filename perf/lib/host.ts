// SPDX-License-Identifier: CECILL-C
// What the minimal hosts of the load and interaction baseline share (scripts/perf.ts; not a page
// itself: scripts/build-perf.ts bundles only the files at the top of perf/): one article, the same
// on every page, as JSON and as Markdown, a bare slash-menu renderer, and the mount point. Each
// page adds only its entry, so that the difference between two pages is the cost of that entry.
import type { MenuState, NodeJSON } from '@belisama/core'

const SENTENCES = [
  'A free editor should load quickly on a modest phone over a slow network.',
  'Every byte of script is downloaded, parsed and compiled before the first keystroke counts.',
  'The article below is plain prose, long enough to fill a screen and give the page some weight.',
  'Each paragraph repeats a few sentences, so that the pages stay comparable with one another.',
]
const PARAGRAPHS = 12

/** The text of the article's paragraphs, the same on every page. */
export const paragraphs = (): string[] =>
  Array.from({ length: PARAGRAPHS }, (_, index) =>
    [0, 1, 2, 3].map((offset) => SENTENCES[(index + offset) % SENTENCES.length]).join(' '),
  )

const text = (value: string): NodeJSON => ({ type: 'text', text: value })
const paragraph = (value?: string): NodeJSON =>
  value === undefined ? { type: 'paragraph' } : { type: 'paragraph', content: [text(value)] }

/**
 * The article as JSON: a heading, the paragraphs, a list, the page's own `extra` blocks, then an
 * empty paragraph where the measured typing happens.
 */
export const article = (extra: readonly NodeJSON[] = []): NodeJSON => ({
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [text('A baseline article')] },
    ...paragraphs().map(paragraph),
    {
      type: 'bullet_list',
      content: ['First point', 'Second point'].map((value) => ({
        type: 'list_item',
        content: [paragraph(value)],
      })),
    },
    ...extra,
    paragraph(),
  ],
})

/** The same article as Markdown, for the page that loads it through `setMarkdown`. */
export const articleMarkdown = (): string =>
  ['# A baseline article', ...paragraphs(), '- First point\n- Second point', ''].join('\n\n')

/** The editor's mount point and the layer of its slash menu, appended to the page. */
export function mountPoints(): { readonly mount: HTMLElement; readonly layer: HTMLElement } {
  const app = document.getElementById('app') as HTMLElement
  const mount = document.createElement('div')
  mount.id = 'article'
  const layer = document.createElement('div')
  app.append(mount, layer)
  return { mount, layer }
}

/** A bare slash-menu renderer: the listbox and its options, as core describes them. */
export const menuRenderer =
  (layer: HTMLElement) =>
  (state: MenuState): void => {
    layer.replaceChildren()
    if (!state.open) return
    const listbox = document.createElement('ul')
    for (const [name, value] of Object.entries(state.attributes)) listbox.setAttribute(name, value)
    for (const item of state.items) {
      const option = document.createElement('li')
      for (const [name, value] of Object.entries(item.attributes)) option.setAttribute(name, value)
      option.textContent = item.label
      listbox.append(option)
    }
    layer.append(listbox)
  }
