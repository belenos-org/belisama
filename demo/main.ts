// SPDX-License-Identifier: CECILL-C
// The demo page, for the manual criteria MC-1 and MC-2 (M1), MC-3 (M2) and MC-4 (M5), built by
// atomic design (maintainer's decision of 2026-11-30, 10:17): atoms.ts, molecules.ts and
// organisms.ts, assembled here into the page template. It is a host of core and blocks through
// their public entries only (M2-T9): the sample block, the four blocks with fake pickers and a
// placeholder embed policy (media.ts); the document is shown as JSON, Markdown and server HTML,
// built while their panel is open (outputs.ts). Plain DOM (D-6: the menu renderer stays in the
// demo). Since M5-T6, the suggestion and dictation panels (review.ts), fed by fake sources
// (fakes.ts). Since M6-T16, the block actions (ADR 0009): a block handle with its actions menu and
// a selection toolbar (organisms.ts), and a fake file port for dropped or pasted pictures
// (media.ts). Since M6-T28, lot 3 (ADR 0010): the code block of `blocks()` coloured by a fake
// highlighter (fakes.ts) through `codeHighlight`, with a language field (organisms.ts), the task
// list of `./tasks` and the tables of `./tables`. Since 2026-12-04 (the maintainer's option A), the
// Markdown output's code (`./markdown`) loads when its panel first opens, not at start-up.
// Offline: no request leaves the page.
import { blocks, codeHighlight } from '@belisama/blocks'
import { createEditor, type Editor, type NodeJSON } from '@belisama/core'
import {
  type BlockActionsController,
  blockActions,
  blockActionsFeature,
} from '@belisama/core/block-actions'
import { dictationFeature } from '@belisama/core/dictation'
import { filesFeature } from '@belisama/core/files'
import { renderHTML } from '@belisama/core/html'
import type { getMarkdown } from '@belisama/core/markdown'
import { type SuggestionEvent, suggestions } from '@belisama/core/suggestions'
import { tables } from '@belisama/core/tables'
import { tasksFeature } from '@belisama/core/tasks'
import { button } from './atoms.ts'
import { fakeHighlighter } from './fakes.ts'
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
  codeLanguageField,
  editorToolbar,
  linkPanel,
  selectionToolbar,
  slashMenu,
} from './organisms.ts'
import { type OutputView, outputs as outputPanels } from './outputs.ts'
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
const table = tables()
const extensions = [
  sampleBlock,
  ...blocks({
    pickImages: fakeImagePicker(pictures),
    pickEmbed: fakeEmbedPicker,
    embedPolicy: placeholderPolicy,
  }),
  ...table.definitions,
]

const item = (checked: boolean | null, value: string): NodeJSON => ({
  type: 'list_item',
  ...(checked !== null && { attrs: { checked } }),
  content: [paragraph(text(value))],
})
type Align = 'left' | 'center' | 'right'
const cell = (type: string, align: Align, ...content: NodeJSON[]): NodeJSON => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align },
  content: [paragraph(...content)],
})
const ALIGNS: readonly Align[] = ['left', 'center', 'right']
const row = (type: string, cells: ReadonlyArray<NodeJSON[]>): NodeJSON => ({
  type: type === 'table_header' ? 'table_head' : 'table_row',
  content: cells.map((content, index) => cell(type, ALIGNS[index] ?? 'left', ...content)),
})
const entry = (name: string) => [text(name, [{ type: 'code' }])]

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
    paragraph(
      text('Code, tasks and tables: type '),
      text('```ts', [{ type: 'code' }]),
      text(' and a space, '),
      text('[ ]', [{ type: 'code' }]),
      text(' and a space, or '),
      text('/table', [{ type: 'code' }]),
      text(
        '. Ctrl+Enter leaves a code block or a table; in a table, Tab and Shift-Tab move between ' +
          'cells and the arrows leave it at its edges; Escape then Tab leaves the editor.',
      ),
    ),
    {
      type: 'code_block',
      attrs: { language: 'ts' },
      content: [
        text(
          "// Greets someone\nconst greet = (name: string) => 'Hello, ' + name\nexport default greet",
        ),
      ],
    },
    {
      type: 'bullet_list',
      content: [
        item(null, 'Plain items and tasks mix in one list'),
        item(true, 'Write the demo'),
        item(false, 'Check it by keyboard'),
      ],
    },
    {
      type: 'table',
      content: [
        row('table_header', [[text('Block')], [text('Entry')], [text('In this page')]]),
        row('table_cell', [[text('Code block')], entry('@belisama/blocks'), [text('1')]]),
        row('table_cell', [[text('Task')], entry('@belisama/core/tasks'), [text('2')]]),
        row('table_cell', [[text('Table')], entry('@belisama/core/tables'), [text('1')]]),
      ],
    },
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
  'A free rich-text editor core. Type / for the insert menu. Escape marks a block; Shift+F10 or the handle beside it opens its actions. Drop or paste a picture file. Code blocks, task lists and tables are near the end.'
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
const language = codeLanguageField(() => editor)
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

// The outputs are built only while their panel is open, and follow the typing after a pause
// (outputs.ts): building them on every change was most of the cost of a key (beads belisama-i43).
const panels = (['JSON', 'Markdown', 'HTML'] as const).map((name): OutputView => {
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  summary.textContent = name
  const pre = document.createElement('pre')
  details.append(summary, pre)
  outputs.append(details)
  details.addEventListener('toggle', () => {
    if (details.open) shown.flush()
  })
  return {
    name,
    get open() {
      return details.open
    },
    // The old text stays until the next refresh; aria-busy says that it is behind the document.
    stale: () => pre.setAttribute('aria-busy', 'true'),
    show: (text) => {
      pre.textContent = text
      pre.removeAttribute('aria-busy')
    },
    // Said in the editor's polite live region too, as the review panels do (review.ts).
    loading: () => {
      pre.setAttribute('aria-busy', 'true')
      say(pre, () => `Loading the ${name} output…`)
    },
    failed: () => {
      pre.removeAttribute('aria-busy')
      say(pre, () => `The ${name} output could not be loaded.`)
    },
  }
})

// The Markdown output's code (markdown-it and prosemirror-markdown, about 47 KiB gzipped) is a
// chunk of its own, loaded when the Markdown panel first opens (maintainer, 2026-12-04, 15:40).
let toMarkdown: typeof getMarkdown | undefined
let loadingMarkdown: Promise<typeof getMarkdown> | undefined
const loadMarkdown = (): Promise<typeof getMarkdown> => {
  loadingMarkdown ??= import('@belisama/core/markdown').then(
    (module) => {
      toMarkdown = module.getMarkdown
      return module.getMarkdown
    },
    (error: unknown) => {
      // The next opening tries again.
      loadingMarkdown = undefined
      throw error
    },
  )
  return loadingMarkdown
}

const shown = outputPanels(panels, (name) => {
  if (!editor) return ''
  if (name === 'Markdown') {
    if (toMarkdown) return toMarkdown(editor)
    return loadMarkdown().then((build) => (editor ? build(editor) : ''))
  }
  const json = editor.getJSON()
  return name === 'JSON' ? JSON.stringify(json, null, 2) : renderHTML(json, { extensions })
})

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
    codeHighlight(fakeHighlighter),
    tasksFeature(),
    table.feature,
  ],
  strings: { editorLabel: 'Article body' },
  onMenu: slashMenu(layer, () => editor),
  onSettled: ({ name, outcome }) => {
    status.textContent = `${name}: ${outcome} after the composition`
    for (const panel of review) panel.settled?.(name, outcome)
  },
  onChange: () => shown.changed(),
  // The toolbar and the panels follow every state, selection moves included (ADR 0008, section 4).
  onUpdate: () => {
    toolbar?.update()
    floating.update()
    language.update()
    refresh()
  },
})
actions = blockActions(editor)
toolbar = editorToolbar(editor, link)
bar.append(toolbar.element, link.element, language.element)
const say = speaker(mount)
const suggestionReview = suggestionPanel(editor, say, events)
const dictating = dictationPanel(editor, say)
review = [suggestionReview, dictating]
const reviewArea = document.createElement('div')
reviewArea.className = 'review'
reviewArea.append(suggestionReview.element, dictating.element)
suggestionKeys(editor, refresh)
app.append(header, bar, mount, floats, layer, reviewArea, checks, outputs)
shown.flush()
// Leaving the editor brings the open panels up to date at once.
editor.view.dom.addEventListener('blur', shown.flush)
toolbar.update()
refresh()
// The suggestion panel skips its updates during a composition (review.ts); the state reported last
// may come before the composition ends, so the panels look again once it has.
editor.view.dom.addEventListener('compositionend', refresh)
