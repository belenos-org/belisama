// SPDX-License-Identifier: CECILL-C
// The demo page, for the manual criteria MC-1 and MC-2 (M1), MC-3 (M2) and MC-4 (M5), built by atomic design
// (maintainer's decision of 2026-11-30, 10:17): atoms.ts, molecules.ts and organisms.ts, assembled
// here into the page template. It is a host of core and blocks through their public entries only
// (M2-T9): the sample block, the four blocks with fake pickers and a placeholder embed policy
// (media.ts); the document is shown as JSON, Markdown and server HTML. Plain DOM (D-6: the menu
// renderer stays in the demo). Since M5-T6, the suggestion and dictation panels (review.ts), fed by
// fake sources (fakes.ts). Since M6-T16, the block actions (ADR 0009): a block handle with its
// actions menu and a selection toolbar (organisms.ts), and a fake file port for dropped or pasted
// pictures (media.ts). Offline: no request leaves the page.
import { blocks } from '@belisama/blocks'
import { createEditor, type Editor, type NodeJSON } from '@belisama/core'
import {
  type BlockActionsController,
  blockActions,
  blockActionsFeature,
} from '@belisama/core/block-actions'
import { dictationFeature } from '@belisama/core/dictation'
import { filesFeature } from '@belisama/core/files'
import { renderHTML } from '@belisama/core/html'
import { getMarkdown } from '@belisama/core/markdown'
import { type SuggestionEvent, suggestions } from '@belisama/core/suggestions'
import { button } from './atoms.ts'
import {
  fakeEmbedPicker,
  fakeFilePort,
  fakeImagePicker,
  PICTURE_TYPES,
  placeholderPolicy,
  type Sample,
  samples,
} from './media.ts'
import { selectField } from './molecules.ts'
import {
  blockControls,
  editorToolbar,
  linkPanel,
  selectionToolbar,
  slashMenu,
} from './organisms.ts'
import { dictationPanel, type Panel, speaker, suggestionKeys, suggestionPanel } from './review.ts'
import { sampleBlock } from './sample-block.ts'

const LONG_URL =
  'https://example.org/a/very/long/address/that/must/wrap/on/a/narrow/screen/without/scrolling/sideways?with=a&long=query&string=included'

const text = (value: string, marks?: NodeJSON['marks']): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
})
const paragraph = (...content: NodeJSON[]): NodeJSON => ({ type: 'paragraph', content })

const pictures = samples()
const figure = (sample: Sample): NodeJSON => {
  const { src, alt, caption, credit, width, height } = sample
  return {
    type: 'figure',
    attrs: { src, alt, credit, width, height },
    ...(caption && { content: [text(caption)] }),
  }
}
const [sea, forest, dunes] = pictures
const extensions = [
  sampleBlock,
  ...blocks({
    pickImages: fakeImagePicker(pictures),
    pickEmbed: fakeEmbedPicker,
    embedPolicy: placeholderPolicy,
  }),
]

const CONTENT: NodeJSON = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [text('belisama demo')] },
    paragraph(
      text('Type '),
      text('/', [{ type: 'code' }]),
      text(' at the start of a line or after a space to open the insert menu. '),
      text('Bold', [{ type: 'strong' }]),
      text(', '),
      text('emphasis', [{ type: 'em' }]),
      text(' and '),
      text('inline code', [{ type: 'code' }]),
      text(' have their usual shortcuts.'),
    ),
    paragraph(
      text('A long address: '),
      text(LONG_URL, [{ type: 'link', attrs: { href: LONG_URL, title: null } }]),
    ),
    {
      type: 'bullet_list',
      content: [
        { type: 'list_item', content: [paragraph(text('A list item'))] },
        { type: 'list_item', content: [paragraph(text('Tab nests, Shift-Tab lifts'))] },
      ],
    },
    { type: 'blockquote', content: [paragraph(text('A quote.'))] },
    paragraph(
      text(
        'Suggestions: the fake model utilises plain rules in order to find a number of wordy ' +
          'phrases and a repeated repeated word. Ask it from the Suggestions panel.',
      ),
    ),
    { type: 'test_block', attrs: { title: 'The test block', tone: 'plain' } },
    paragraph(
      text('The blocks: type '),
      text('/image', [{ type: 'code' }]),
      text(', '),
      text('/gallery', [{ type: 'code' }]),
      text(', '),
      text('/quote', [{ type: 'code' }]),
      text(' or '),
      text('/embed', [{ type: 'code' }]),
      text('. Tab from a caption reaches its fields; Escape comes back.'),
    ),
    ...(sea ? [figure(sea)] : []),
    { type: 'gallery', content: [forest, dunes].flatMap((one) => (one ? [figure(one)] : [])) },
    {
      type: 'quote',
      content: [
        {
          type: 'quote_body',
          attrs: { cite: 'https://example.org/speech' },
          content: [paragraph(text('Free software is a matter of liberty, not price.'))],
        },
        { type: 'quote_attribution', content: [text('— A familiar saying')] },
      ],
    },
    { type: 'embed', attrs: { url: 'https://example.org/videos/1', title: 'A talk (a link)' } },
    paragraph(),
  ].map((node) => (node.content?.length === 0 ? { type: node.type } : node)),
}

const app = document.getElementById('app') as HTMLElement
let editor: Editor | undefined

const header = document.createElement('header')
header.className = 'page-header'
const title = document.createElement('h1')
title.textContent = 'belisama'
const intro = document.createElement('p')
intro.className = 'page-intro'
intro.textContent =
  'A free rich-text editor core. Type / for the insert menu. Escape marks a block; Shift+F10 or the handle beside it opens its actions. Drop or paste a picture file.'
header.append(title, intro)

// Theme switcher: a brand sets belisama's tokens on <html>; the scheme sets `color-scheme`.
const themes = document.createElement('div')
themes.className = 'themes'
const brand = selectField('brand', 'Brand', [
  ['', 'belisama (defaults)'],
  ['atelier', 'Atelier'],
  ['signal', 'Signal'],
])
const scheme = selectField('scheme', 'Colour scheme', [
  ['light dark', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
])
brand.select.addEventListener('change', () => {
  if (brand.select.value) document.documentElement.dataset.brand = brand.select.value
  else delete document.documentElement.dataset.brand
})
scheme.select.addEventListener('change', () => {
  document.documentElement.style.colorScheme = scheme.select.value
})
themes.append(brand.element, scheme.element)
header.append(themes)

const link = linkPanel(() => editor)
const mount = document.createElement('div')
mount.id = 'article'
mount.className = 'surface'
const layer = document.createElement('div')
layer.className = 'menu-layer'
const bar = document.createElement('div')
bar.className = 'bar'
// The block handle, its actions menu and the selection toolbar, after the editor in the tab order.
let actions: BlockActionsController | undefined
const block = blockControls(
  () => editor,
  () => actions,
)
const floating = selectionToolbar(() => editor, mount, bar)
const floats = document.createElement('div')
floats.className = 'float-layer'
floats.append(block.handle, block.menu, floating.element)
const outputs = document.createElement('section')
outputs.className = 'outputs'
outputs.setAttribute('aria-label', 'Document')

const panels = (['JSON', 'Markdown', 'HTML'] as const).map((name) => {
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  summary.textContent = name
  const pre = document.createElement('pre')
  details.append(summary, pre)
  outputs.append(details)
  return { name, pre }
})

function showOutputs(current: Editor): void {
  const json = current.getJSON()
  for (const { name, pre } of panels) {
    pre.textContent =
      name === 'JSON'
        ? JSON.stringify(json, null, 2)
        : name === 'Markdown'
          ? getMarkdown(current)
          : renderHTML(json, { extensions })
  }
}

// Manual check MC-1 (composition): a programmatic command that fires during a composition is
// queued, and runs once the composition ends.
const checks = document.createElement('section')
checks.className = 'checks'
checks.setAttribute('aria-label', 'Manual checks')
const delayed = button({ label: 'Bold in 3 s', variant: 'plain' })
delayed.classList.add('checks-button')
const status = document.createElement('p')
status.className = 'checks-status'
status.setAttribute('role', 'status')
checks.append(delayed, status)
delayed.addEventListener('click', () => {
  status.textContent = 'Bold in 3 s: start composing now.'
  editor?.view.focus()
  setTimeout(() => {
    const outcome = editor?.run('toggleStrong')
    status.textContent = `toggleStrong: ${outcome}`
  }, 3000)
})

let toolbar: ReturnType<typeof editorToolbar> | undefined
// The suggestion events of the last action, for the panel's message; and the panels to refresh.
const events: SuggestionEvent[] = []
let review: Panel[] = []
const refresh = () => {
  for (const panel of review) panel.update()
}
editor = createEditor({
  mount,
  content: CONTENT,
  extensions,
  features: [
    suggestions({
      onEvent: (event) => {
        events.push(event)
        // After the view update that reported it, never inside it.
        queueMicrotask(refresh)
      },
    }),
    dictationFeature(),
    blockActionsFeature({ onHandle: block.onHandle, onMenu: block.onMenu }),
    filesFeature({ accept: PICTURE_TYPES, maxSize: 5_000_000, onFiles: fakeFilePort }),
  ],
  strings: { editorLabel: 'Article body' },
  onMenu: slashMenu(layer, () => editor),
  onSettled: ({ name, outcome }) => {
    status.textContent = `${name}: ${outcome} after the composition`
    for (const panel of review) panel.settled?.(name, outcome)
  },
  onChange: showOutputs,
  // The toolbar and the panels follow every state, selection moves included (ADR 0008, section 4).
  onUpdate: () => {
    toolbar?.update()
    floating.update()
    refresh()
  },
})
actions = blockActions(editor)
toolbar = editorToolbar(editor, link)
bar.append(toolbar.element, link.element)
const say = speaker(mount)
const suggestionReview = suggestionPanel(editor, say, events)
const dictating = dictationPanel(editor, say)
review = [suggestionReview, dictating]
const reviewArea = document.createElement('div')
reviewArea.className = 'review'
reviewArea.append(suggestionReview.element, dictating.element)
suggestionKeys(editor, refresh)
app.append(header, bar, mount, floats, layer, reviewArea, checks, outputs)
showOutputs(editor)
toolbar.update()
refresh()
// The suggestion panel skips its updates during a composition (review.ts); the state reported last
// may come before the composition ends, so the panels look again once it has.
editor.view.dom.addEventListener('compositionend', refresh)
