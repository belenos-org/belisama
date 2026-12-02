// SPDX-License-Identifier: CECILL-C
// The end-to-end page (ADR 0007, section 4): a host of core and blocks through their public
// entries, with fake pickers and an embed policy that creates no remote resource, a slash-menu
// renderer that applies `MenuState.attributes` and `MenuItem.attributes`, the host's own strings,
// and a button before and after the editor, so that focus has somewhere to go. The editor and
// what it reports are on `window.e2e`, for the tests' assertions.
import { blocks } from '@belisama/blocks'
import {
  createEditor,
  type Editor,
  type EmbedChoice,
  type EmbedPicker,
  type EmbedPolicy,
  type Feature,
  type ImageChoice,
  type ImagePicker,
  type MenuState,
  type NodeJSON,
  type Settled,
} from '@belisama/core'
import { helpers, recordAnnouncements, textSelection } from './lib/host.ts'

/** A 1 × 1 PNG, so that no image is fetched. */
export const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/**
 * The pickers answer at once, unless `pickers.defer` is set: then each request waits until the
 * test calls `answer()`, which answers the oldest one (E2E-C3: an answer during a composition).
 */
const pickers = { defer: false, asked: [] as string[], waiting: [] as (() => void)[] }
const answerLater = <T>(name: string, value: T): Promise<T> => {
  pickers.asked.push(name)
  if (!pickers.defer) return Promise.resolve(value)
  return new Promise((resolve) => pickers.waiting.push(() => resolve(value)))
}
/**
 * Answers the oldest waiting picker; false when none waits. Resolves after a task, so that the
 * block's continuation (its insertion through the composition guard) has run.
 */
const answer = async (): Promise<boolean> => {
  const next = pickers.waiting.shift()
  next?.()
  await new Promise((done) => setTimeout(done, 0))
  return next !== undefined
}

const pickImages: ImagePicker = ({ multiple }) =>
  answerLater<ImageChoice[]>(
    multiple ? 'gallery' : 'image',
    (multiple ? ['One', 'Two'] : ['One']).map((name) => ({
      src: PIXEL,
      alt: `Picture ${name}`,
      caption: name,
      width: 1,
      height: 1,
    })),
  )
const pickEmbed: EmbedPicker = () =>
  answerLater<EmbedChoice | null>('embed', { url: 'https://example.org/videos/1', title: 'A talk' })
const embedPolicy: EmbedPolicy = (url) => {
  const dom = document.createElement('div')
  dom.className = 'player-placeholder'
  dom.textContent = `A player for ${url}`
  return { dom }
}

/**
 * A host's own command, given as a feature: puts the caret at `from`, or selects the text from
 * `from` to `to`, as a host's search or "select word" control would (E2E-C3 queues it during a
 * composition). Refused outside the document or outside text.
 */
const host: Feature = {
  name: 'e2e-host',
  commands: {
    selectText:
      (from: number, to: number = from) =>
      (state, dispatch) => {
        if (from < 0 || to > state.doc.content.size || from > to) return false
        const { $from, $to } = { $from: state.doc.resolve(from), $to: state.doc.resolve(to) }
        if (!$from.parent.inlineContent || !$to.parent.inlineContent) return false
        dispatch?.(state.tr.setSelection(textSelection().create(state.doc, from, to)))
        return true
      },
  },
}

/** The first document: one paragraph, so that the history starts empty. */
const CONTENT: NodeJSON = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Caf' }] }],
}

const mount = document.getElementById('article') as HTMLElement
const layer = document.getElementById('menu-layer') as HTMLElement
const settled: Settled[] = []
const menus: MenuState[] = []
const selected: string[] = []
/** How many transactions changed the document (onChange), for "changes once" assertions. */
const changes = { count: 0 }
let editor: Editor | undefined

/** The slash-menu renderer: a listbox of options that never takes the focus. */
function renderMenu(menu: MenuState): void {
  layer.replaceChildren()
  if (!menu.open) return
  const listbox = document.createElement('div')
  for (const [name, value] of Object.entries(menu.attributes)) listbox.setAttribute(name, value)
  for (const item of menu.items) {
    const option = document.createElement('div')
    for (const [name, value] of Object.entries(item.attributes)) option.setAttribute(name, value)
    option.textContent = item.label
    option.addEventListener('mousedown', (event) => event.preventDefault())
    option.addEventListener('click', () => {
      selected.push(item.id)
      editor?.menu.select(item.id)
    })
    listbox.append(option)
  }
  layer.append(listbox)
}

editor = createEditor({
  mount,
  content: CONTENT,
  extensions: blocks({
    pickImages,
    pickEmbed,
    embedPolicy,
    strings: { figureAltRequired: 'Texte alternatif requis.' },
  }),
  features: [host],
  strings: {
    editorLabel: 'Article',
    menuLabel: 'Blocs',
    menuOpened: (count) => `Blocs ouverts : ${count} choix`,
    menuResults: (count) => `${count} choix`,
    menuClosed: 'Blocs fermés',
  },
  onChange: () => {
    changes.count++
  },
  onSettled: (outcome) => settled.push(outcome),
  onMenu: (state) => {
    menus.push(state)
    renderMenu(state)
  },
})

const announced = recordAnnouncements(mount)
const view = editor.view

Object.assign(window, {
  e2e: {
    editor,
    view,
    settled,
    changes,
    menus,
    selected,
    announced,
    pickers,
    answer,
    ...helpers(editor),
    PIXEL,
  },
})
