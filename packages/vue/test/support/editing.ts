// SPDX-License-Identifier: CECILL-C
// Test helpers for the editor component: a host page bound with `v-model`, and the editing a
// writer would do (typing, input-method composition). Agent tooling.
import type { Editor, EditorOptions, NodeJSON } from '@belisama/core'
import { defineComponent, h, type Ref, ref, type ShallowRef, shallowRef } from 'vue'
import { BelisamaEditor } from '../../src/index.ts'
import { testWindow } from './dom.ts'
import { type Mounted, mount } from './mount.ts'

export type HostOptions = Omit<EditorOptions, 'mount' | 'content'>

/** A document of one paragraph per text. */
export const paragraphs = (...texts: string[]): NodeJSON => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})

/** A document of one empty paragraph. */
export const emptyDocument: NodeJSON = { type: 'doc', content: [{ type: 'paragraph' }] }

/** A host page that binds `v-model` to a ref, as `<BelisamaEditor v-model="doc" />` would. */
export type Host = {
  mounted: Mounted
  /** The host's `v-model` ref. */
  model: Ref<NodeJSON>
  /** Every value the component emitted with `update:modelValue`, in order. */
  emitted: NodeJSON[]
  /** The editor given by `ready`; throws if `ready` was not emitted. */
  readonly editor: Editor
  /** How many times `ready` was emitted. */
  readonly ready: number
  /** The `options` prop; a new value re-renders the component with it. */
  options: ShallowRef<HostOptions | undefined>
  /** The component's `key`; a new value asks Vue for a new instance. */
  key: Ref<number>
}

const hosts: Mounted[] = []

/** Mounts a host page with `initial` as its `v-model` value and `options` as the prop. */
export function host(initial: NodeJSON, initialOptions?: HostOptions): Host {
  const model = ref(initial) as Ref<NodeJSON>
  const options = shallowRef(initialOptions)
  const key = ref(0)
  const emitted: NodeJSON[] = []
  let editor: Editor | undefined
  let ready = 0
  const Page = defineComponent({
    setup: () => () =>
      h(BelisamaEditor, {
        key: key.value,
        modelValue: model.value,
        'onUpdate:modelValue': (value: NodeJSON) => {
          emitted.push(value)
          model.value = value
        },
        ...(options.value ? { options: options.value } : {}),
        onReady: (value: Editor) => {
          editor = value
          ready++
        },
      }),
  })
  const mounted = track(mount(Page))
  return {
    mounted,
    model,
    emitted,
    get editor() {
      if (!editor) throw new Error('ready was not emitted')
      return editor
    },
    get ready() {
      return ready
    },
    options,
    key,
  }
}

/** Unmounts `mounted` at the end of the test, unless the test unmounted it. */
export function track(mounted: Mounted): Mounted {
  hosts.push(mounted)
  return mounted
}

/** Unmounts every tracked page still mounted; for `afterEach`. */
export function unmountAll(): void {
  for (const mounted of hosts.splice(0)) if (mounted.element.isConnected) mounted.unmount()
}

/** Types `text` at the end of the document's last textblock, as one transaction. */
export function typeAtEnd(editor: Editor, text: string): void {
  const { state } = editor.view
  editor.view.dispatch(state.tr.insertText(text, state.doc.content.size - 1))
}

/** Types `value` at the caret as the browser's input handling would: input rules first. */
export function typeText(editor: Editor, value: string): void {
  const { view } = editor
  for (const char of value) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, char, insert))
    if (!handled) view.dispatch(insert())
  }
}

/** Starts or ends an input-method composition on the editable area. */
export function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

/**
 * Sets the selection from its JSON form (`{ type: 'text', anchor, head }` or `{ type: 'node',
 * anchor }`), through ProseMirror's `Selection.fromJSON`, reached from the current selection's
 * class since the adapter's tests do not import prosemirror-state.
 */
export function select(
  editor: Editor,
  json: { type: 'text' | 'node'; anchor: number; head?: number },
): void {
  const { view } = editor
  const Selection = Object.getPrototypeOf(view.state.selection.constructor) as {
    fromJSON(doc: typeof view.state.doc, json: unknown): typeof view.state.selection
  }
  view.dispatch(view.state.tr.setSelection(Selection.fromJSON(view.state.doc, json)))
}

/** Presses `key` in the editable area, as a keydown event. */
export function press(editor: Editor, key: string): void {
  const event = new testWindow.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}
