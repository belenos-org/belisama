// SPDX-License-Identifier: CECILL-C
// The editor component (M3-T4: FR-VU1 to FR-VU3, FR-VU8). Its behaviour at each moment of its
// life is ADR 0008, section 9 (L1 to L14); the comments below name the case each part serves.
import {
  createEditor,
  type Editor,
  type EditorOptions,
  type MenuState,
  type NodeJSON,
  type NodeViewFactory,
} from '@belisama/core'
import {
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  type PropType,
  shallowRef,
  Teleport,
  toRaw,
  useId,
  watch,
} from 'vue'
import { sameJSON } from './json.ts'
import {
  type NodeViewEntry,
  NodeViewHost,
  nodeViewFactories,
  type VueNodeView,
} from './node-view.ts'

/**
 * What `BelisamaEditor` passes to `createEditor`: every option except `mount` (the component's
 * own element) and `content` (its `modelValue`). Only `editable` and the callbacks follow later
 * changes; the others are read once, when the editor is created.
 */
export type BelisamaEditorOptions = Omit<EditorOptions, 'mount' | 'content' | 'nodeViews'> & {
  /** Node views by node name: core's factories, or Vue components through `vueNodeView`. */
  readonly nodeViews?: Readonly<Record<string, NodeViewFactory | VueNodeView>>
}

/**
 * Mounts a belisama editor in its own element, with the document as `v-model`.
 *
 * - `modelValue`: the document as canonical JSON; without it the editor starts empty.
 * - `update:modelValue`: the new JSON, once per change made in the editor; a value given by the
 *   host is never emitted back.
 * - `options`: `createEditor`'s options except `mount` and `content`.
 * - `ready`: the `Editor`, once, when it is mounted (in the browser only).
 * - `update`: the `Editor`, once for each state its view takes (core's `onUpdate`).
 * - `menu`: the slash menu's `MenuState`, each time it changes (core's `onMenu`).
 * - `destroy`: once, just before the editor is destroyed (when the component unmounts).
 */
export const BelisamaEditor = defineComponent({
  name: 'BelisamaEditor',
  inheritAttrs: false, // the root is a fragment (the element and the node views' teleports)
  props: {
    modelValue: { type: Object as PropType<NodeJSON>, default: undefined },
    options: { type: Object as PropType<BelisamaEditorOptions>, default: undefined },
  },
  emits: {
    'update:modelValue': (value: NodeJSON) => typeof value === 'object',
    ready: (editor: Editor) => typeof editor === 'object',
    update: (editor: Editor) => typeof editor === 'object',
    menu: (state: MenuState) => typeof state === 'object',
    destroy: () => true,
  },
  setup(props, { attrs, emit }) {
    const id = useId() // L1: the same on the server and in the browser, unless the host gives one
    const element = shallowRef<HTMLElement>()
    // The Vue node views ProseMirror keeps, each rendered into its element (section 12).
    const nodeViews = shallowRef<readonly NodeViewEntry[]>([])
    // L1: outside Vue's reactivity, which would wrap ProseMirror's objects in proxies.
    let editor: Editor | undefined
    let emitted: NodeJSON | undefined
    // L5: the last host value that core queued during a composition. The wait ends once core has
    // run the composition's queue; only then do the editor's own changes reach the host again.
    let waiting: NodeJSON | undefined
    let settles = 0 // only the wait's last settle ends it
    const endWait = () => {
      if (!editor || waiting === undefined) return
      const value = waiting
      waiting = undefined
      // The document may differ from the host's value: core writes JSON in its canonical form,
      // and changes queued after the value ran on top of it. The host then receives the document.
      const current = editor.getJSON()
      if (!sameJSON(current, value)) {
        emitted = current
        emit('update:modelValue', current)
      }
    }
    // L1: the host's own objects, not Vue's proxies of them (a host may keep options in a ref).
    const options = (): BelisamaEditorOptions => toRaw(props.options) ?? {}

    // L3: the DOM exists only from here, and never on a server. L4: an error thrown by
    // createEditor is left to Vue's error handling; `ready` is then not emitted.
    onMounted(() => {
      const mount = element.value as HTMLElement // set by the render below before mounting
      const initial = options()
      const content = props.modelValue === undefined ? undefined : toRaw(props.modelValue)
      const { nodeViews: registered, ...rest } = initial
      editor = createEditor({
        ...rest,
        ...(registered ? { nodeViews: nodeViewFactories(registered, nodeViews) } : {}),
        mount,
        ...(content === undefined ? {} : { content }),
        // L6: callbacks are read when called, so that the host's latest ones run.
        onChange: (current) => {
          options().onChange?.(current)
          // A change made while a host value waits is replaced by it at the composition's end:
          // emitting it would leave the host with a document the writer no longer sees.
          if (waiting !== undefined) return
          emitted = current.getJSON()
          emit('update:modelValue', emitted)
        },
        onUpdate: (current) => {
          options().onUpdate?.(current)
          emit('update', current)
        },
        onSettled: (settled) => {
          try {
            options().onSettled?.(settled)
          } finally {
            // core runs a composition's whole queue at once, settling each change. The wait
            // ends after the last one, once Vue has applied what the host set meanwhile (from
            // onChange or onSettled, which may throw): nextTick runs after that update. A value
            // applied then ends the wait.
            if (waiting !== undefined) {
              const settle = ++settles
              void nextTick().then(() => {
                if (settle === settles) endWait()
              })
            }
          }
        },
        onMenu: (state) => {
          options().onMenu?.(state)
          emit('menu', state)
        },
        // Whether onAnnounce is given decides at creation if core makes its own live region.
        ...(initial.onAnnounce ? { onAnnounce: (text) => options().onAnnounce?.(text) } : {}),
      })
      emit('ready', editor)
    })

    // L5: a host value replaces the document, unless it is the value just emitted (v-model gives
    // it back as a reactive proxy, hence toRaw) or equal to the document the editor will hold: the
    // current one, or the last host value still waiting for a composition to end (a host that
    // stores copies, or sets a value back). setJSON waits for the composition by itself.
    watch(
      () => props.modelValue,
      (value) => {
        if (!editor || value === undefined) return
        const raw = toRaw(value)
        // Its own value is the current document, unless a host value waits to replace it.
        if (waiting === undefined && raw === emitted) return
        if (sameJSON(raw, waiting ?? editor.getJSON())) return
        // The document becomes the host's: a value emitted before it is no longer the current one.
        emitted = undefined
        // A value applied at once ends any wait: it replaces the document the wait was for.
        waiting = editor.setJSON(raw) === 'queued' ? raw : undefined
      },
    )

    // L6: the only creation option that follows changes.
    watch(
      () => props.options?.editable,
      (editable) => {
        editor?.setEditable(editable ?? true)
      },
    )

    // L7: KeepAlive keeps the editor; a menu left open would stay on screen.
    onDeactivated(() => {
      editor?.menu.close()
    })

    // L8: before Vue removes the element, so that core tears down the DOM it built.
    onBeforeUnmount(() => {
      if (editor) emit('destroy')
      editor?.destroy()
      editor = undefined
    })

    // L2: no Vue children; ProseMirror owns everything inside the element. The node views'
    // components are the component's children in Vue's tree, rendered into their elements.
    return () => [
      h('div', { id, ...attrs, key: 'editor', ref: element }),
      ...nodeViews.value.map((entry) =>
        h(Teleport, { key: entry.key, to: entry.target }, [h(NodeViewHost, { entry })]),
      ),
    ]
  },
})
