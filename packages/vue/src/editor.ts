// SPDX-License-Identifier: CECILL-C
// The editor component (M3-T4: FR-VU1 to FR-VU3, FR-VU8). Its behaviour at each moment of its
// life is ADR 0008, section 9 (L1 to L14); the comments below name the case each part serves.
import { createEditor, type Editor, type EditorOptions, type NodeJSON } from '@belisama/core'
import {
  defineComponent,
  h,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  type PropType,
  shallowRef,
  toRaw,
  useId,
  watch,
} from 'vue'

/**
 * What `BelisamaEditor` passes to `createEditor`: every option except `mount` (the component's
 * own element) and `content` (its `modelValue`). Only `editable` and the callbacks follow later
 * changes; the others are read once, when the editor is created.
 */
export type BelisamaEditorOptions = Omit<EditorOptions, 'mount' | 'content'>

/**
 * Mounts a belisama editor in its own element, with the document as `v-model`.
 *
 * - `modelValue`: the document as canonical JSON; without it the editor starts empty.
 * - `update:modelValue`: the new JSON, once per change made in the editor; a value given by the
 *   host is never emitted back.
 * - `options`: `createEditor`'s options except `mount` and `content`.
 * - `ready`: the `Editor`, once, when it is mounted (in the browser only).
 */
export const BelisamaEditor = defineComponent({
  name: 'BelisamaEditor',
  props: {
    modelValue: { type: Object as PropType<NodeJSON>, default: undefined },
    options: { type: Object as PropType<BelisamaEditorOptions>, default: undefined },
  },
  emits: {
    'update:modelValue': (value: NodeJSON) => typeof value === 'object',
    ready: (editor: Editor) => typeof editor === 'object',
  },
  setup(props, { emit }) {
    const id = useId() // L1: the same on the server and in the browser
    const element = shallowRef<HTMLElement>()
    // L1: outside Vue's reactivity, which would wrap ProseMirror's objects in proxies.
    let editor: Editor | undefined
    let emitted: NodeJSON | undefined
    const options = (): BelisamaEditorOptions => props.options ?? {}

    // L3: the DOM exists only from here, and never on a server. L4: an error thrown by
    // createEditor is left to Vue's error handling; `ready` is then not emitted.
    onMounted(() => {
      const mount = element.value
      if (!mount) return
      const initial = options()
      const content = props.modelValue === undefined ? undefined : toRaw(props.modelValue)
      editor = createEditor({
        ...initial,
        mount,
        ...(content === undefined ? {} : { content }),
        // L6: callbacks are read when called, so that the host's latest ones run.
        onChange: (current) => {
          emitted = current.getJSON()
          options().onChange?.(current)
          emit('update:modelValue', emitted)
        },
        onUpdate: (current) => options().onUpdate?.(current),
        onSettled: (settled) => options().onSettled?.(settled),
        onMenu: (state) => options().onMenu?.(state),
        // Whether onAnnounce is given decides at creation if core makes its own live region.
        ...(initial.onAnnounce ? { onAnnounce: (text) => options().onAnnounce?.(text) } : {}),
      })
      emit('ready', editor)
    })

    // L5: a host value replaces the document, unless it is the value just emitted (v-model gives
    // it back as a reactive proxy, hence toRaw) or equal to the current document (a host that
    // stores copies); setJSON waits for the end of a composition by itself.
    watch(
      () => props.modelValue,
      (value) => {
        if (!editor || value === undefined) return
        const raw = toRaw(value)
        if (raw === emitted || sameJSON(raw, editor.getJSON())) return
        editor.setJSON(raw)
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
      editor?.destroy()
      editor = undefined
    })

    // L2: no Vue children; ProseMirror owns everything inside the element.
    return () => h('div', { ref: element, id })
  },
})

/** Structural equality of two JSON values (L5). */
function sameJSON(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJSON(left[key], right[key]))
  )
}
