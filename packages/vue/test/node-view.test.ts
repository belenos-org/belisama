// SPDX-License-Identifier: CECILL-C
// Vue components as node views, documented by their tests (M3-T7: FR-VU7; ADR 0008, section 12).
// Each `describe` opens with the code a developer writes; each test states one rule, with its
// criterion at the end of its name. Any Vue warning or error fails the test.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import { defineNode, type NodeJSON } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import {
  defineAsyncComponent,
  defineComponent,
  h,
  inject,
  onUnmounted,
  type PropType,
  provide,
  ref,
} from 'vue'
import { BelisamaEditor, NodeViewContent, type NodeViewProps, vueNodeView } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { compose, host, select, track, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

// Two blocks of a host's own, defined with core's public API: an atom card with a title field,
// and a callout whose text is edited in the editor.
const card = defineNode({
  name: 'card',
  spec: {
    group: 'block',
    atom: true,
    attrs: { title: { default: '' } },
    toDOM: (node) => ['div', { class: 'card' }, String(node.attrs.title)],
  },
  markdown: 'fenced',
  validate: ({ title }) => (typeof title === 'string' ? null : 'title must be a string'),
})
const callout = defineNode({
  name: 'callout',
  spec: {
    group: 'block',
    content: 'inline*',
    attrs: { tone: { default: 'info', validate: 'string' } }, // ProseMirror's own check
    toDOM: () => ['div', { class: 'callout' }, 0],
  },
  markdown: 'fenced',
})

const nodeViewProps = {
  node: { type: Object as PropType<NodeViewProps['node']>, required: true },
  selected: { type: Boolean, required: true },
  getPos: { type: Function as PropType<NodeViewProps['getPos']>, required: true },
  run: { type: Function as PropType<NodeViewProps['run']>, required: true },
  setAttrs: { type: Function as PropType<NodeViewProps['setAttrs']>, required: true },
} as const

/** What the components below saw: their props at each render, and their unmounts. */
const seen = { cards: [] as NodeViewProps[], callouts: [] as NodeViewProps[], unmounted: 0 }

/** A card: its title in a field the writer edits, saved through setAttrs. */
const Card = defineComponent({
  props: nodeViewProps,
  setup(props) {
    onUnmounted(() => seen.unmounted++)
    return () => {
      seen.cards.push({ ...props })
      return h('label', [
        'Title ',
        h('input', {
          value: String(props.node.attrs.title),
          onChange: (event: Event) =>
            props.setAttrs({ title: (event.target as HTMLInputElement).value }),
        }),
      ])
    }
  },
})

/** A callout: a tone switch of its own above the content, which the editor owns. */
const Callout = defineComponent({
  props: nodeViewProps,
  setup(props) {
    const open = ref(false) // state of the component's own, outside the content
    return () => {
      seen.callouts.push({ ...props })
      return h('div', { 'data-tone': String(props.node.attrs.tone) }, [
        h(
          'button',
          { type: 'button', onClick: () => (open.value = !open.value) },
          open.value ? 'Less' : 'More',
        ),
        h(NodeViewContent, { class: 'callout-text' }),
      ])
    }
  },
})

const cardDocument: NodeJSON = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] },
    { type: 'card', attrs: { title: 'Sunflowers' } },
  ],
}
const calloutDocument: NodeJSON = {
  type: 'doc',
  content: [
    { type: 'callout', attrs: { tone: 'info' }, content: [{ type: 'text', text: 'Note' }] },
  ],
}

/** An editor with the two blocks shown by Vue components. */
async function editorWith(doc: NodeJSON) {
  seen.cards.length = 0
  seen.callouts.length = 0
  seen.unmounted = 0
  const page = host(doc, {
    extensions: [card, callout],
    nodeViews: { card: vueNodeView(Card), callout: vueNodeView(Callout) },
  })
  await nextTick() // node views' components mount on the render after ProseMirror makes them
  return page
}

describe('Registering a Vue component as a node view', () => {
  // const ArtworkCard = defineComponent({ props: { node, selected, getPos, run, setAttrs }, … })
  // <BelisamaEditor v-model="doc" :options="{ extensions: [artwork],
  //   nodeViews: { artwork: vueNodeView(ArtworkCard) } }" />

  it("renders the component inside the node's element, with the node (FR-VU7)", async () => {
    const page = await editorWith(cardDocument)

    const element = page.editor.view.nodeDOM(8) as HTMLElement
    expect(element.querySelector('input')?.value).toBe('Sunflowers')
    expect(seen.cards.at(-1)?.node.attrs).toEqual({ title: 'Sunflowers' })
    expect(seen.cards.at(-1)?.getPos()).toBe(8)
    expect(seen.cards.at(-1)?.selected).toBe(false)
  })

  it('renders the node view in the element named by `as` (FR-VU7)', async () => {
    const page = host(cardDocument, {
      extensions: [card],
      nodeViews: { card: vueNodeView(Card, { as: 'section' }) },
    })
    await nextTick()

    expect((page.editor.view.nodeDOM(8) as HTMLElement).tagName).toBe('SECTION')
  })

  it('sees what the host provides above the editor component (FR-VU7)', async () => {
    const Price = defineComponent({
      props: nodeViewProps,
      setup: () => {
        const currency = inject<string>('currency', 'none')
        return () => h('span', { class: 'currency' }, currency)
      },
    })
    const Page = defineComponent({
      setup() {
        provide('currency', 'EUR')
        return () =>
          h(BelisamaEditor, {
            modelValue: cardDocument,
            options: { extensions: [card], nodeViews: { card: vueNodeView(Price) } },
          })
      },
    })
    const mounted = track(mount(Page))
    await nextTick()

    expect(mounted.element.querySelector('.currency')?.textContent).toBe('EUR')
  })

  it("keeps the editor component's root element, with the host's attributes on it (FR-VU7, L2)", async () => {
    const Page = defineComponent({
      setup: () => () =>
        h(BelisamaEditor, {
          class: 'article-body',
          modelValue: cardDocument,
          options: { extensions: [card], nodeViews: { card: vueNodeView(Card) } },
        }),
    })
    const mounted = track(mount(Page))
    await nextTick()

    const roots = [...mounted.element.children]
    expect(roots).toHaveLength(1)
    expect(roots[0]?.classList.contains('article-body')).toBe(true)
    expect(roots[0]?.querySelector('.belisama-editor')).not.toBeNull()
  })

  it('gives a component only the props it declares: the others never become attributes (FR-VU7)', async () => {
    const Title = defineComponent({
      props: { node: nodeViewProps.node },
      setup: (props) => () => h('p', { class: 'title' }, String(props.node.attrs.title)),
    })
    const page = host(cardDocument, { extensions: [card], nodeViews: { card: vueNodeView(Title) } })
    await nextTick()

    const title = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('.title')
    expect(title?.textContent).toBe('Sunflowers')
    expect(title?.getAttributeNames()).toEqual(['class'])
  })

  it('gives a component that declares no props none of them (FR-VU7)', async () => {
    const Static = defineComponent({ setup: () => () => h('p', { class: 'static' }, 'Card') })
    const page = host(cardDocument, {
      extensions: [card],
      nodeViews: { card: vueNodeView(Static) },
    })
    await nextTick()

    const paragraph = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('.static')
    expect(paragraph?.getAttributeNames()).toEqual(['class'])
  })

  it('gives a functional component every prop, as Vue does for one without declared props (FR-VU7)', async () => {
    const Line = (props: Record<string, unknown>) =>
      h('p', { class: 'line' }, Object.keys(props).sort().join(' '))
    const page = host(cardDocument, { extensions: [card], nodeViews: { card: vueNodeView(Line) } })
    await nextTick()

    const line = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('.line')
    expect(line?.textContent).toBe('getPos node run selected setAttrs')
  })

  it('gives an async component the props its loaded component declares (FR-VU7)', async () => {
    const Title = defineComponent({
      props: { node: nodeViewProps.node },
      setup: (props) => () => h('p', { class: 'title' }, String(props.node.attrs.title)),
    })
    const Lazy = defineAsyncComponent(() => Promise.resolve(Title))
    const page = host(cardDocument, { extensions: [card], nodeViews: { card: vueNodeView(Lazy) } })
    await nextTick()
    await new Promise((done) => setTimeout(done, 0)) // the loader resolves

    const title = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('.title')
    expect(title?.textContent).toBe('Sunflowers')
    expect(title?.getAttributeNames()).toEqual(['class'])
  })

  it('reads props declared in kebab case, as an object, or inherited through extends and mixins (FR-VU7)', async () => {
    const Base = defineComponent({ props: { node: nodeViewProps.node } })
    const Selectable = { props: { 'get-pos': Function } }
    const Saver = defineComponent({
      extends: Base,
      mixins: [Selectable],
      props: ['set-attrs'],
      setup: (props) => () => {
        // Vue camel-cases 'set-attrs' and 'get-pos'
        const { setAttrs, node, getPos } = props as Record<string, unknown>
        return h('p', { class: 'saver' }, `${typeof setAttrs} ${typeof node} ${typeof getPos}`)
      },
    })
    const page = host(cardDocument, { extensions: [card], nodeViews: { card: vueNodeView(Saver) } })
    await nextTick()

    expect((page.editor.view.nodeDOM(8) as HTMLElement).querySelector('.saver')?.textContent).toBe(
      'function object function',
    )
  })

  it("keeps the host's own id on the root element (FR-VU7, L2)", async () => {
    const Page = defineComponent({
      setup: () => () =>
        h(BelisamaEditor, {
          id: 'article',
          modelValue: calloutDocument,
          options: { extensions: [callout] },
        }),
    })
    const mounted = track(mount(Page))

    expect(mounted.element.firstElementChild?.id).toBe('article')
  })

  it('leaves a plain node-view factory as it is (FR-VU7)', async () => {
    const page = host(cardDocument, {
      extensions: [card],
      nodeViews: {
        card: () => {
          const dom = document.createElement('figure')
          return { dom }
        },
      },
    })
    await nextTick()

    expect((page.editor.view.nodeDOM(8) as HTMLElement).tagName).toBe('FIGURE')
  })
})

describe("Following the node's changes", () => {
  it('re-renders the component with the new node when its attributes change (FR-VU7)', async () => {
    const page = await editorWith(cardDocument)
    const element = page.editor.view.nodeDOM(8)

    expect(seen.cards.at(-1)?.setAttrs({ title: 'Irises' })).toBe('done')
    await nextTick()

    expect(page.editor.getJSON().content?.[1]).toEqual({ type: 'card', attrs: { title: 'Irises' } })
    expect(page.editor.view.nodeDOM(8)).toBe(element) // the same node view
    expect((element as HTMLElement).querySelector('input')?.value).toBe('Irises')
  })

  it("refuses attributes that the node's validator refuses, and changes nothing (FR-VU7)", async () => {
    // As core's insertNode does: a node the definition refuses never enters the document.
    const page = await editorWith(cardDocument)
    const before = page.editor.getJSON()

    expect(seen.cards.at(-1)?.setAttrs({ title: 42 })).toBe('refused')

    expect(page.editor.getJSON()).toEqual(before)
  })

  it("refuses attributes that the schema's own attribute check refuses, without throwing (FR-VU7)", async () => {
    const page = await editorWith(calloutDocument)
    const before = page.editor.getJSON()

    expect(seen.callouts.at(-1)?.setAttrs({ tone: 7 })).toBe('refused')

    expect(page.editor.getJSON()).toEqual(before)
  })

  it('tells the component when its node is selected as a whole (FR-VU7)', async () => {
    const page = await editorWith(cardDocument)

    select(page.editor, { type: 'node', anchor: 8 })
    await nextTick()
    expect(seen.cards.at(-1)?.selected).toBe(true)
    expect(
      (page.editor.view.nodeDOM(8) as HTMLElement).classList.contains('ProseMirror-selectednode'),
    ).toBe(true)

    select(page.editor, { type: 'text', anchor: 1, head: 1 })
    await nextTick()
    expect(seen.cards.at(-1)?.selected).toBe(false)
    expect(
      (page.editor.view.nodeDOM(8) as HTMLElement).classList.contains('ProseMirror-selectednode'),
    ).toBe(false)
  })

  it("makes a new node view when the node's type changes (FR-VU7)", async () => {
    const page = await editorWith(calloutDocument)
    const { view } = page.editor
    const element = view.nodeDOM(0)

    view.dispatch(
      view.state.tr.replaceWith(
        0,
        view.state.doc.content.size,
        view.state.schema.nodes.card?.create({ title: 'Was a callout' }) ?? [],
      ),
    )
    await nextTick()

    expect(view.nodeDOM(0)).not.toBe(element)
    expect((view.nodeDOM(0) as HTMLElement).querySelector('input')?.value).toBe('Was a callout')
  })

  it('unmounts the component when its node is deleted (FR-VU7)', async () => {
    const page = await editorWith(cardDocument)
    const { view } = page.editor

    view.dispatch(view.state.tr.delete(8, 9))
    await nextTick()

    expect(seen.unmounted).toBe(1)
    expect(seen.cards.at(-1)?.setAttrs({ title: 'Gone' })).toBe('refused')
  })

  it('unmounts the component with the editor component (FR-VU7)', async () => {
    const page = await editorWith(cardDocument)

    page.mounted.unmount()

    expect(seen.unmounted).toBe(1)
  })
})

describe("The node's content", () => {
  // h('div', [h(MyControls), h(NodeViewContent, { class: 'text' })])

  it('places the content where the component puts NodeViewContent (FR-VU7)', async () => {
    const page = await editorWith(calloutDocument)

    const element = page.editor.view.nodeDOM(0) as HTMLElement
    expect(element.querySelector('.callout-text')?.textContent).toBe('Note')
    expect(element.querySelector('button')?.textContent).toBe('More')
  })

  it('keeps the same content element, the node view and the selection across re-renders (FR-VU7)', async () => {
    const page = await editorWith(calloutDocument)
    const { view } = page.editor
    const element = view.nodeDOM(0) as HTMLElement
    const content = element.querySelector('.callout-text')?.firstElementChild
    select(page.editor, { type: 'text', anchor: 3, head: 3 })

    element.querySelector('button')?.click() // the component re-renders its own part
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0)) // ProseMirror reads DOM mutations

    expect(element.querySelector('button')?.textContent).toBe('Less')
    expect(view.nodeDOM(0)).toBe(element)
    expect(element.querySelector('.callout-text')?.firstElementChild).toBe(content)
    expect(view.state.selection.toJSON()).toEqual({ type: 'text', anchor: 3, head: 3 })
    expect(page.editor.getJSON()).toEqual(calloutDocument)
  })

  it('does not re-render during a composition, and catches up when it ends (FR-VU7)', async () => {
    const page = await editorWith(calloutDocument)
    const { view } = page.editor
    const renders = seen.callouts.length

    compose(page.editor, 'compositionstart')
    view.dispatch(view.state.tr.insertText('s', 5).setNodeMarkup(0, undefined, { tone: 'warning' }))
    await nextTick()
    expect(seen.callouts.length).toBe(renders)

    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()
    expect(seen.callouts.length).toBe(renders + 1)
    expect(seen.callouts.at(-1)?.node.attrs.tone).toBe('warning')
    expect(seen.callouts.at(-1)?.node.textContent).toBe('Notes')
  })
})

describe('When a composition ends without compositionend', () => {
  // ProseMirror also ends a composition on a key pressed outside it, a click or a tap.
  for (const [exit, event] of [
    [
      'a key',
      () =>
        new testWindow.KeyboardEvent('keydown', { key: 'a', bubbles: true, isComposing: false }),
    ],
    ['a click', () => new testWindow.MouseEvent('mousedown', { bubbles: true })],
  ] as const) {
    it(`catches up with the latest node after ${exit} ends it (FR-VU7)`, async () => {
      const page = await editorWith(calloutDocument)
      const { view } = page.editor
      compose(page.editor, 'compositionstart')
      view.dispatch(view.state.tr.setNodeMarkup(0, undefined, { tone: 'warning' }))
      await nextTick()
      expect(seen.callouts.at(-1)?.node.attrs.tone).toBe('info')

      view.dom.dispatchEvent(event() as unknown as Event)
      await Promise.resolve()
      await nextTick()

      expect(view.composing).toBe(false)
      expect(seen.callouts.at(-1)?.node.attrs.tone).toBe('warning')
    })
  }
})

describe('When an event does not end the composition', () => {
  it('keeps waiting after a key that belongs to the composition (FR-VU7)', async () => {
    const page = await editorWith(calloutDocument)
    const { view } = page.editor
    compose(page.editor, 'compositionstart')
    view.dispatch(view.state.tr.setNodeMarkup(0, undefined, { tone: 'warning' }))
    await nextTick()

    // The input method's own key: ProseMirror leaves it to the composition, which goes on.
    const key = new testWindow.KeyboardEvent('keydown', {
      key: 'e',
      bubbles: true,
      isComposing: true,
    })
    view.dom.dispatchEvent(key as unknown as Event)
    await Promise.resolve()
    await nextTick()

    expect(view.composing).toBe(true)
    expect(seen.callouts.at(-1)?.node.attrs.tone).toBe('info')
  })
})

describe('When the node view goes', () => {
  it("removes every listener it added to the editor's element (FR-VU7)", async () => {
    const page = await editorWith(cardDocument)
    const { view } = page.editor
    const added: [string, unknown][] = []
    const removed: [string, unknown][] = []
    const add = view.dom.addEventListener.bind(view.dom)
    const remove = view.dom.removeEventListener.bind(view.dom)
    view.dom.addEventListener = (type: string, listener: EventListenerOrEventListenerObject) => {
      added.push([type, listener])
      add(type, listener)
    }
    view.dom.removeEventListener = (type: string, listener: EventListenerOrEventListenerObject) => {
      removed.push([type, listener])
      remove(type, listener)
    }

    view.dispatch(view.state.tr.insert(8, view.state.schema.node('card', { title: 'New' })))
    await nextTick()
    expect(added.length).toBeGreaterThan(0)
    view.dispatch(view.state.tr.delete(8, 9))
    await nextTick()

    expect(removed).toEqual(expect.arrayContaining(added))
  })
})

describe("The component's own fields", () => {
  it("keeps the editor's keys out of its fields: Enter in a field does not split a block (FR-VU7)", async () => {
    const page = await editorWith(cardDocument)
    const input = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('input')
    if (!input) throw new Error('no field')
    select(page.editor, { type: 'text', anchor: 3, head: 3 })

    const event = new testWindow.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(event as unknown as Event)

    expect(page.editor.getJSON()).toEqual(cardDocument)
  })

  it("leaves the editor its keys outside the fields, also on an atom's element (FR-VU7)", async () => {
    const page = await editorWith(cardDocument)
    const label = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('label')
    if (!label) throw new Error('no label')
    select(page.editor, { type: 'text', anchor: 3, head: 3 })

    const event = new testWindow.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    label.dispatchEvent(event as unknown as Event)

    expect(page.editor.getJSON().content?.slice(0, 2)).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Be' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'fore' }] },
    ])
  })

  it("leaves ProseMirror the selection of the content, and keeps the field's own to the field (FR-VU7)", async () => {
    // ProseMirror asks each node view, through its view descriptor, about the DOM changes it sees.
    const page = await editorWith(cardDocument)
    const element = page.editor.view.nodeDOM(8) as HTMLElement & {
      pmViewDesc: { ignoreMutation(mutation: { type: string; target: Node }): boolean }
    }
    const input = element.querySelector('input') as HTMLInputElement
    const label = element.querySelector('label') as HTMLLabelElement
    const asks = (type: string, target: Node) => element.pmViewDesc.ignoreMutation({ type, target })

    expect(asks('selection', input)).toBe(true) // the caret in the field is the field's
    expect(asks('selection', label)).toBe(false) // around it, ProseMirror reads the selection
    expect(asks('childList', label)).toBe(true) // Vue's own rendering
  })

  it("leaves ProseMirror every change inside the node's content (FR-VU7)", async () => {
    const page = await editorWith(calloutDocument)
    const element = page.editor.view.nodeDOM(0) as HTMLElement & {
      pmViewDesc: { ignoreMutation(mutation: { type: string; target: Node }): boolean }
    }
    const content = element.querySelector('.callout-text > *') as HTMLElement
    const button = element.querySelector('button') as HTMLButtonElement
    const asks = (type: string, target: Node) => element.pmViewDesc.ignoreMutation({ type, target })

    expect(asks('characterData', content.firstChild as Node)).toBe(false)
    expect(asks('selection', content)).toBe(false)
    expect(asks('childList', button)).toBe(true)
  })

  it('saves a field through setAttrs, as one change of the document (FR-VU7)', async () => {
    const page = await editorWith(cardDocument)
    const input = (page.editor.view.nodeDOM(8) as HTMLElement).querySelector('input')
    if (!input) throw new Error('no field')

    input.value = 'Starry night'
    input.dispatchEvent(new testWindow.Event('change', { bubbles: true }) as unknown as Event)
    await nextTick()

    expect(page.editor.getJSON().content?.[1]).toEqual({
      type: 'card',
      attrs: { title: 'Starry night' },
    })
    expect(page.emitted.at(-1)?.content?.[1]).toEqual({
      type: 'card',
      attrs: { title: 'Starry night' },
    })
  })
})
