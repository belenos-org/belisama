// SPDX-License-Identifier: CECILL-C
// The end-to-end page (ADR 0007, section 4): a host of core and blocks through their public
// entries, with fake pickers and an embed policy that creates no remote resource. The editor and
// what it reports are on `window.e2e`, for the tests' assertions.
import { blocks } from '@belisama/blocks'
import {
  createEditor,
  type EmbedPicker,
  type EmbedPolicy,
  type ImagePicker,
  type MenuState,
  type NodeJSON,
  type Settled,
} from '@belisama/core'

/** A 1 × 1 PNG, so that no image is fetched. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const pickImages: ImagePicker = async ({ multiple }) =>
  (multiple ? ['One', 'Two'] : ['One']).map((name) => ({
    src: PIXEL,
    alt: `Picture ${name}`,
    caption: name,
    width: 1,
    height: 1,
  }))
const pickEmbed: EmbedPicker = async () => ({
  url: 'https://example.org/videos/1',
  title: 'A talk',
})
const embedPolicy: EmbedPolicy = (url) => {
  const dom = document.createElement('div')
  dom.className = 'player-placeholder'
  dom.textContent = `A player for ${url}`
  return { dom }
}

/** The first document: one paragraph, so that the history starts empty. */
const CONTENT: NodeJSON = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Caf' }] }],
}

const mount = document.getElementById('article') as HTMLElement
const settled: Settled[] = []
const menus: MenuState[] = []
const editor = createEditor({
  mount,
  content: CONTENT,
  extensions: blocks({ pickImages, pickEmbed, embedPolicy }),
  strings: { editorLabel: 'Article' },
  onSettled: (outcome) => settled.push(outcome),
  onMenu: (state) => menus.push(state),
})

Object.assign(window, { e2e: { editor, settled, menus } })
