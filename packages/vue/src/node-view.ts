// SPDX-License-Identifier: CECILL-C
// Vue node views (M3-T7: FR-VU7; ADR 0008, section 12). A Vue node view is a ProseMirror node
// view whose element the adapter creates; the editor component renders the Vue component into it
// through a Teleport, so that it is a child of the editor component in Vue's tree.
import type { NodeViewContext, NodeViewFactory, Outcome } from '@belisama/core'
import {
  type Component,
  defineComponent,
  h,
  type InjectionKey,
  inject,
  onMounted,
  type PropType,
  provide,
  type ShallowRef,
  shallowRef,
} from 'vue'

type Node = NodeViewContext['node']
type NodeView = ReturnType<NodeViewFactory>

/** What a node view's component receives as props. */
export type NodeViewProps = {
  /** The ProseMirror node; a new one, of the same type, when it changes. Read it, never mutate. */
  readonly node: Node
  /** Whether the node is selected as a whole. */
  readonly selected: boolean
  /** The node's position in the document, or `undefined` once it is gone. */
  readonly getPos: () => number | undefined
  /** Runs a ProseMirror command through core's composition guard. */
  readonly run: NodeViewContext['run']
  /** Merges `attrs` into the node's attributes, as one change; `'refused'` once it is gone. */
  readonly setAttrs: (attrs: Readonly<Record<string, unknown>>) => Outcome
}

/** The node view's element (`as`) and the element that holds its content (`contentAs`). */
export type VueNodeViewOptions = { readonly as?: string; readonly contentAs?: string }

const brand: unique symbol = Symbol('belisama.vueNodeView')

/** A Vue component registered as a node view, for `options.nodeViews`. */
export type VueNodeView = {
  readonly [brand]: true
  readonly component: Component
  readonly options: VueNodeViewOptions
}

/** Registers `component` as a node view: give it in `options.nodeViews` by node name. */
export function vueNodeView(component: Component, options: VueNodeViewOptions = {}): VueNodeView {
  return Object.freeze({ [brand]: true as const, component, options: { ...options } })
}

/** What `BelisamaEditor` renders for one node view. */
export type NodeViewEntry = {
  readonly key: number
  readonly target: HTMLElement
  readonly component: Component
  readonly content: { readonly element: HTMLElement; readonly as: string } | undefined
  readonly node: ShallowRef<Node>
  readonly selected: ShallowRef<boolean>
  readonly getPos: () => number | undefined
  readonly run: NodeViewContext['run']
  readonly setAttrs: NodeViewProps['setAttrs']
}

const FIELDS = 'input, textarea, select, button, [contenteditable]'
let keys = 0

/**
 * core's node-view factories for `nodeViews`: a `VueNodeView` becomes a factory that adds its
 * entry to `entries` while ProseMirror keeps the node view; a plain factory is kept as it is.
 */
export function nodeViewFactories(
  nodeViews: Readonly<Record<string, NodeViewFactory | VueNodeView>>,
  entries: ShallowRef<readonly NodeViewEntry[]>,
): Record<string, NodeViewFactory> {
  const factories: Record<string, NodeViewFactory> = {}
  for (const [name, value] of Object.entries(nodeViews)) {
    factories[name] = typeof value === 'function' ? value : factory(value, entries)
  }
  return factories
}

function factory(
  registered: VueNodeView,
  entries: ShallowRef<readonly NodeViewEntry[]>,
): NodeViewFactory {
  return ({ node: first, view, getPos, run }): NodeView => {
    const inline = first.isInline
    const dom = document.createElement(registered.options.as ?? (inline ? 'span' : 'div'))
    const as = registered.options.contentAs ?? (inline ? 'span' : 'div')
    const contentDOM = first.type.isLeaf ? undefined : document.createElement(as)
    if (contentDOM) dom.append(contentDOM) // until NodeViewContent takes it
    const node = shallowRef(first)
    const selected = shallowRef(false)
    // A node given during a composition waits for its end: nothing around the input re-renders.
    let pending: Node | undefined
    const flush = () => {
      if (pending === undefined || view.composing) return
      node.value = pending
      pending = undefined
    }
    const onCompositionEnd = () => queueMicrotask(flush)
    view.dom.addEventListener('compositionend', onCompositionEnd)
    const entry: NodeViewEntry = {
      key: keys++,
      target: dom,
      component: registered.component,
      content: contentDOM ? { element: contentDOM, as } : undefined,
      node,
      selected,
      getPos,
      run,
      setAttrs: (attrs) =>
        run('setAttrs', (state, dispatch) => {
          const pos = getPos()
          const current = pos === undefined ? null : state.doc.nodeAt(pos)
          if (pos === undefined || current?.type !== first.type) return false
          dispatch?.(state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...attrs }))
          return true
        }),
    }
    entries.value = [...entries.value, entry]
    /** The element of the component's own fields that holds `target`, outside the content. */
    const field = (target: EventTarget | null): boolean => {
      const start = target as globalThis.Node | null
      if (!start || !dom.contains(start) || contentDOM?.contains(start)) return false
      const element = start.nodeType === 1 ? (start as Element) : start.parentElement
      const found = element?.closest(FIELDS)
      return found !== null && found !== undefined && found !== dom && dom.contains(found)
    }
    return {
      dom,
      ...(contentDOM ? { contentDOM } : {}),
      update: (next: Node) => {
        if (next.type !== first.type) return false
        if (view.composing) pending = next
        else {
          pending = undefined
          node.value = next
        }
        return true
      },
      selectNode: () => {
        selected.value = true
        dom.classList.add('ProseMirror-selectednode')
      },
      deselectNode: () => {
        selected.value = false
        dom.classList.remove('ProseMirror-selectednode')
      },
      stopEvent: (event: Event) => field(event.target),
      // Everything outside the content is Vue's; the selection inside a field is the field's.
      ignoreMutation: (mutation: { type: string; target: globalThis.Node }) =>
        mutation.type === 'selection'
          ? field(mutation.target)
          : !contentDOM?.contains(mutation.target),
      destroy: () => {
        view.dom.removeEventListener('compositionend', onCompositionEnd)
        entries.value = entries.value.filter((other) => other !== entry)
      },
    }
  }
}

const contentKey: InjectionKey<NodeViewEntry['content']> = Symbol('belisama.nodeViewContent')

/** Renders one node view's component with its props; it alone re-renders when they change. */
export const NodeViewHost = defineComponent({
  name: 'BelisamaNodeView',
  props: { entry: { type: Object as PropType<NodeViewEntry>, required: true } },
  setup(props) {
    provide(contentKey, props.entry.content)
    return () => {
      const { entry } = props
      return h(entry.component, {
        node: entry.node.value,
        selected: entry.selected.value,
        getPos: entry.getPos,
        run: entry.run,
        setAttrs: entry.setAttrs,
      })
    }
  },
})

/**
 * Where a node view's component puts the node's content: an element into which the content
 * element is moved when it mounts, for the node view's life. Vue renders no child in it.
 */
export const NodeViewContent = defineComponent({
  name: 'NodeViewContent',
  setup() {
    const content = inject(contentKey, undefined)
    const holder = shallowRef<HTMLElement>()
    onMounted(() => {
      if (content && holder.value) holder.value.append(content.element)
    })
    return () => h(content?.as ?? 'div', { ref: holder })
  },
})
