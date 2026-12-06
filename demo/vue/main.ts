// SPDX-License-Identifier: CECILL-C
// The Vue demo page (M3-T7, FR-VU9; MC-6): the editor mounted through @belisama/vue, with the
// generic blocks of @belisama/blocks (fake pickers, placeholder embed policy, media.ts), a toolbar
// from `toolbarState`, the default slash menu, and the demo's host-defined block shown by a Vue
// node view (test-block-view.ts), and a review panel for suggestions and dictation (review.ts,
// M5-T7). The document is `v-model`, shown as JSON. Render functions, no
// template compiler (the page's Content-Security-Policy forbids it, ADR 0008). Offline.
import { blocks } from '@belisama/blocks'
import type { NodeJSON } from '@belisama/core'
import { dictationFeature } from '@belisama/core/dictation'
import { suggestions } from '@belisama/core/suggestions'
import {
  BelisamaEditor,
  BelisamaSlashMenu,
  type EditorStateHandle,
  type MenuAnchor,
  type SlashMenuHandle,
  type ToolbarState,
  toolbarState,
  useEditorState,
  useSlashMenu,
  vueNodeView,
} from '@belisama/vue'
import { useDictation } from '@belisama/vue/dictation'
import { useSuggestions } from '@belisama/vue/suggestions'
import {
  createApp,
  defineComponent,
  h,
  mergeProps,
  onBeforeUnmount,
  onMounted,
  type PropType,
  provide,
  ref,
  shallowRef,
  Teleport,
  watch,
} from 'vue'
import { fakeEmbedPicker, fakeImagePicker, placeholderPolicy, samples } from '../media.ts'
import { sampleBlock } from '../sample-block.ts'
import { CalloutView, callout } from './callout.ts'
import { ReviewPanel } from './review.ts'
import { TestBlockView, tonesKey } from './test-block-view.ts'

const pictures = samples()
const extensions = [
  sampleBlock,
  callout,
  ...blocks({
    pickImages: fakeImagePicker(pictures),
    pickEmbed: fakeEmbedPicker,
    embedPolicy: placeholderPolicy,
  }),
]

const text = (value: string, marks?: NodeJSON['marks']): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
})
const paragraph = (...content: NodeJSON[]): NodeJSON => ({ type: 'paragraph', content })
const [sea] = pictures

const CONTENT: NodeJSON = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [text('belisama in Vue')] },
    paragraph(
      text('Type '),
      text('/', [{ type: 'code' }]),
      text(' at the start of a line or after a space to open the insert menu: '),
      text('/image', [{ type: 'code' }]),
      text(' and '),
      text('/gallery', [{ type: 'code' }]),
      text(' open the fake picker. '),
      text('Bold', [{ type: 'strong' }]),
      text(' and '),
      text('emphasis', [{ type: 'em' }]),
      text(' have their usual shortcuts.'),
    ),
    {
      type: 'bullet_list',
      content: [
        { type: 'list_item', content: [paragraph(text('A list item'))] },
        { type: 'list_item', content: [paragraph(text('Tab nests, Shift-Tab lifts'))] },
      ],
    },
    { type: 'blockquote', content: [paragraph(text('A quote.'))] },
    { type: 'test_block', attrs: { title: 'A block of the host, shown by Vue', tone: 'plain' } },
    {
      type: 'callout',
      attrs: { tone: 'info' },
      content: [text('A callout: its text is edited in the editor, its tone by Vue.')],
    },
    ...(sea
      ? [
          {
            type: 'figure',
            attrs: {
              src: sea.src,
              alt: sea.alt,
              credit: sea.credit,
              width: sea.width,
              height: sea.height,
            },
            ...(sea.caption && { content: [text(sea.caption)] }),
          } satisfies NodeJSON,
        ]
      : []),
    paragraph(),
  ],
}

const COMMANDS = {
  undo: ['undo'],
  redo: ['redo'],
  bold: ['toggleStrong'],
  italic: ['toggleEm'],
  h1: ['setHeading', 1],
  h2: ['setHeading', 2],
  quote: ['toggleBlockquote'],
  bullets: ['toggleBulletList'],
} as const
type Key = keyof typeof COMMANDS
type State = ToolbarState<Key>

const within = (state: State, name: string, level?: number) =>
  state.blocks.some(
    (block) => block.name === name && (level === undefined || block.attrs.level === level),
  )
/** The toolbar's buttons: a label and, for a toggle, whether it is on. */
const BUTTONS: ReadonlyArray<readonly [Key, string, ((state: State) => boolean) | null]> = [
  ['undo', 'Undo', null],
  ['redo', 'Redo', null],
  ['bold', 'Bold', (state) => state.marks.includes('strong')],
  ['italic', 'Italic', (state) => state.marks.includes('em')],
  ['h1', 'Heading 1', (state) => within(state, 'heading', 1)],
  ['h2', 'Heading 2', (state) => within(state, 'heading', 2)],
  ['quote', 'Quote', (state) => within(state, 'blockquote')],
  ['bullets', 'Bulleted list', (state) => within(state, 'bullet_list')],
]

/** A toolbar with one tab stop; the arrows, Home and End move between its buttons (APG). */
const Toolbar = defineComponent({
  name: 'DemoToolbar',
  props: { toolbar: { type: Object as PropType<EditorStateHandle<State>>, required: true } },
  setup(props) {
    const current = ref(0)
    const buttons: HTMLButtonElement[] = []
    const move = (event: KeyboardEvent) => {
      const keys: Record<string, number> = {
        ArrowRight: current.value + 1,
        ArrowLeft: current.value - 1,
        Home: 0,
        End: BUTTONS.length - 1,
      }
      const next = keys[event.key]
      if (next === undefined) return
      event.preventDefault()
      current.value = (next + BUTTONS.length) % BUTTONS.length
      buttons[current.value]?.focus()
    }
    return () => {
      const state = props.toolbar.state.value
      return h(
        'div',
        { class: 'toolbar', role: 'toolbar', 'aria-label': 'Formatting', onKeydown: move },
        BUTTONS.map(([key, label, pressed], index) => {
          const [name, ...args] = COMMANDS[key]
          return h(
            'button',
            {
              ref: (element: unknown) => {
                if (element) buttons[index] = element as HTMLButtonElement
              },
              type: 'button',
              class: 'button',
              tabindex: index === current.value ? 0 : -1,
              // aria-disabled, not disabled: a button that becomes unavailable keeps the focus,
              // and the toolbar keeps its Tab stop (as in the DOM demo, organisms.ts).
              'aria-disabled': state?.can[key] ? undefined : 'true',
              'aria-pressed': pressed && state ? String(pressed(state)) : undefined,
              onFocus: () => (current.value = index),
              onMousedown: (event: MouseEvent) => event.preventDefault(), // the editor keeps the focus
              onClick: () => {
                if (props.toolbar.state.value?.can[key]) props.toolbar.run(name, ...args)
              },
            },
            label,
          )
        }),
      )
    }
  },
})

/**
 * The slash menu under the `/`, or above it when there is no room below, kept inside the viewport
 * (as the DOM demo's, organisms.ts): placed once Vue has rendered it, from its measured size.
 */
const MenuLayer = defineComponent({
  name: 'DemoMenuLayer',
  props: { menu: { type: Object as PropType<SlashMenuHandle>, required: true } },
  setup(props) {
    const layer = shallowRef<HTMLElement>()
    const place = (caret: MenuAnchor | null) => {
      const element = layer.value
      if (!element || !caret) return
      const { offsetWidth: width, offsetHeight: height } = element
      const below = caret.bottom + 4 + height <= window.innerHeight || caret.top - 4 - height < 0
      const top = below ? caret.bottom + 4 : caret.top - 4 - height
      const left = Math.max(8, Math.min(caret.left, window.innerWidth - width - 8))
      element.style.top = `${top + window.scrollY}px`
      element.style.left = `${left + window.scrollX}px`
    }
    watch(
      () => [props.menu.anchor.value, props.menu.state.value],
      () => place(props.menu.anchor.value),
      { flush: 'post' },
    )
    // `anchor` is measured after each state of the editor; a resize moves the text without one,
    // so the slash is measured again here.
    const resized = () => {
      const from = props.menu.state.value?.from
      const view = props.menu.editor.value?.view
      if (view && from !== undefined && from !== null) place(view.coordsAtPos(from))
    }
    onMounted(() => window.addEventListener('resize', resized))
    onBeforeUnmount(() => window.removeEventListener('resize', resized))
    return () =>
      props.menu.anchor.value
        ? h('div', { class: 'menu-layer', ref: layer }, [
            h('div', { class: 'menu-panel' }, [
              h(
                BelisamaSlashMenu,
                { menu: props.menu },
                { empty: () => h('p', { class: 'menu-empty' }, 'No result') },
              ),
            ]),
          ])
        : null
  },
})

const Page = defineComponent({
  name: 'DemoPage',
  setup() {
    provide(tonesKey, [
      ['plain', 'Plain'],
      ['loud', 'Loud'],
    ])
    const doc = shallowRef<NodeJSON>(CONTENT)
    const toolbar = useEditorState((editor) => toolbarState(editor, COMMANDS))
    const menu = useSlashMenu()
    const review = useSuggestions()
    const voice = useDictation()
    const options = {
      strings: { editorLabel: 'Article body' },
      extensions,
      features: [suggestions(), dictationFeature()],
      nodeViews: { test_block: vueNodeView(TestBlockView), callout: vueNodeView(CalloutView) },
    }
    return () => [
      h('header', { class: 'page-header' }, [
        h('h1', 'belisama, Vue'),
        h('p', { class: 'page-intro' }, [
          'The editor through @belisama/vue: a toolbar from toolbarState, the default slash menu, and a block of the host shown by a Vue component. ',
          h('a', { href: '../' }, 'The plain DOM demo'),
          '.',
        ]),
      ]),
      h('div', { class: 'bar' }, [h(Toolbar, { toolbar })]), // sticky, as in the DOM demo
      h(
        BelisamaEditor,
        mergeProps(toolbar.bind, menu.bind, review.bind, voice.bind, {
          class: 'surface',
          modelValue: doc.value,
          'onUpdate:modelValue': (value: NodeJSON) => (doc.value = value),
          options,
        }),
      ),
      h(Teleport, { to: 'body' }, [h(MenuLayer, { menu })]),
      h(ReviewPanel, { review, voice }),
      h('section', { class: 'outputs' }, [
        h('details', [
          h('summary', 'Document (v-model, JSON)'),
          h('pre', { 'data-output': 'json' }, JSON.stringify(doc.value, null, 2)),
        ]),
      ]),
    ]
  },
})

createApp(Page).mount('#app')
