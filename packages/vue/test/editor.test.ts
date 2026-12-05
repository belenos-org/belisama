// SPDX-License-Identifier: CECILL-C
// M3-T4: the editor component (FR-VU1 mount, FR-VU2 content, FR-VU3 options, FR-VU8 ids shared
// between server and browser). Written by an agent before the component, test first, at the
// maintainer's request of 2026-12-04; the component itself is the maintainer's (AGENTS.md,
// *Authorship rule*). Its API shape was decided by the agent under the rule of 2026-11-30, 10:36,
// open to his veto (docs/context/decisions.md, 2026-12-05 07:49): `BelisamaEditor`, exported by the
// package's entry, with `v-model` (`modelValue`, `update:modelValue`), an `options` prop holding
// `createEditor`'s options except `mount` and `content`, and a `ready` event that gives the
// `Editor` once it is mounted. FR-VU8's import and server rendering without a DOM are checked in
// a child process: scripts/test/vue-entry.test.ts. The lifecycle cases L1 to L14 of ADR 0008,
// section 9 (2026-12-05 09:03) have their tests here too; Vue warnings fail every test (L14).
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import {
  DocumentError,
  defineNode,
  type Editor,
  type EditorOptions,
  type Feature,
  insertNode,
  type NodeJSON,
} from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  KeepAlive,
  type Ref,
  ref,
  type ShallowRef,
  shallowRef,
  toRaw,
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import { BelisamaEditor } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { type Mounted, mount, nextTick, vueWarnings, watchWarnings } from './support/mount.ts'

type HostOptions = Omit<EditorOptions, 'mount' | 'content'>

const paragraphs = (...texts: string[]): NodeJSON => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})

/** A host page that binds `v-model` to a ref, as `<BelisamaEditor v-model="doc" />` would. */
type Host = {
  mounted: Mounted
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

let hosts: Mounted[] = []

function host(initial: NodeJSON, initialOptions?: HostOptions): Host {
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
  const mounted = mount(Page)
  hosts.push(mounted)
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

/** Types `value` as the browser's input handling would: input rules first, then insertion. */
function typeText(editor: Editor, value: string): void {
  const { view } = editor
  for (const char of value) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    const handled = view.someProp('handleTextInput', (f) => f(view, from, to, char, insert))
    if (!handled) view.dispatch(insert())
  }
}

const emptyDocument: NodeJSON = { type: 'doc', content: [{ type: 'paragraph' }] }

/** Types `text` at the end of the document's last textblock, as one transaction. */
function typeAtEnd(editor: Editor, text: string): void {
  const { state } = editor.view
  editor.view.dispatch(state.tr.insertText(text, state.doc.content.size - 1))
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

afterEach(() => {
  for (const mounted of hosts) mounted.unmount()
  hosts = []
  expect(vueWarnings.splice(0)).toEqual([]) // L14: a Vue warning is a failure
})

describe('BelisamaEditor: mount and unmount (FR-VU1)', () => {
  it('mounts an editor in its own element on mount and emits ready once', () => {
    const page = host(paragraphs('Hello'))
    expect(page.ready).toBe(1)
    expect(page.mounted.element.contains(page.editor.view.dom)).toBe(true)
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('true')
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))
  })

  it('gives each component of one application its own editor and its own id prefix', () => {
    // Vue's ids are unique within one application; two applications on one page need
    // `app.config.idPrefix` or the `idPrefix` option (to be said in the README, FR-VU3).
    const editors: Editor[] = []
    const onReady = (editor: Editor) => editors.push(editor)
    const Page = defineComponent({
      setup: () => () => [
        h(BelisamaEditor, { modelValue: paragraphs('One'), onReady }),
        h(BelisamaEditor, { modelValue: paragraphs('Two'), onReady }),
      ],
    })
    hosts.push(mount(Page))
    const [first, second] = editors
    expect(editors).toHaveLength(2)
    expect(first?.idPrefix).not.toBe(second?.idPrefix)
    expect(first?.getJSON()).toEqual(paragraphs('One'))
    expect(second?.getJSON()).toEqual(paragraphs('Two'))
  })

  it('destroys the editor on unmount: its element is emptied and its live region is gone', () => {
    const page = host(paragraphs('Hello'))
    const { editor } = page
    const element = editor.view.dom.parentElement
    expect(element).not.toBeNull()
    expect(page.mounted.element.querySelector('.belisama-live')).not.toBeNull()
    page.mounted.unmount()
    hosts = hosts.filter((mounted) => mounted !== page.mounted)
    expect(element?.childNodes.length).toBe(0)
    expect(document.querySelector('.belisama-live')).toBeNull()
    expect(editor.setJSON(paragraphs('After'))).toBe('refused') // only a destroyed editor refuses
  })

  it('starts with an empty document when no modelValue is given', () => {
    let editor: Editor | undefined
    const mounted = mount(BelisamaEditor, {
      onReady: (value: Editor) => {
        editor = value
      },
    })
    hosts.push(mounted)
    expect(editor?.getJSON().type).toBe('doc')
  })
})

describe('BelisamaEditor: the document as v-model (FR-VU2)', () => {
  it('emits the new JSON once for a change made in the editor', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    expect(page.emitted).toEqual([paragraphs('Hello!')])
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
  })

  it('emits nothing for a transaction that does not change the document', async () => {
    const page = host(paragraphs('Hello'))
    page.editor.view.dispatch(page.editor.view.state.tr.setMeta('probe', true))
    await nextTick()
    expect(page.emitted).toEqual([])
  })

  it('replaces the document with a new host value, without emitting it back', async () => {
    const page = host(paragraphs('Hello'))
    page.model.value = paragraphs('Other')
    await nextTick()
    expect(page.editor.getJSON()).toEqual(paragraphs('Other'))
    expect(page.emitted).toEqual([])
  })

  it('does not reload its own emitted value: undo history and selection are kept', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    const selection = page.editor.view.state.selection.toJSON()
    await nextTick() // the host stored the emitted value and gives it back as modelValue
    // v-model's ref wraps the emitted object in a reactive proxy: the prop is not the same object
    expect(page.model.value).not.toBe(page.emitted[0])
    expect(toRaw(page.model.value)).toBe(page.emitted[0])
    expect(page.editor.can('undo')).toBe(true) // setJSON would have started a new history
    expect(page.editor.view.state.selection.toJSON()).toEqual(selection)
    expect(page.emitted).toHaveLength(1)
  })

  it('waits for the end of a composition before replacing the document', async () => {
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))
    compose(page.editor, 'compositionend')
    await Promise.resolve() // core's queue runs in a microtask after compositionend
    await nextTick()
    expect(page.editor.getJSON()).toEqual(paragraphs('Later'))
    expect(page.emitted).toEqual([])
  })
})

describe('BelisamaEditor: createEditor options (FR-VU3)', () => {
  it('passes idPrefix, strings and editable to the editor', () => {
    const page = host(paragraphs('Hello'), {
      idPrefix: 'article',
      strings: { editorLabel: 'Corps de l’article' },
      editable: false,
    })
    expect(page.editor.idPrefix).toBe('article')
    expect(page.editor.view.dom.getAttribute('aria-label')).toBe('Corps de l’article')
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('false')
  })

  it('passes extensions and features to the editor', async () => {
    const note = defineNode({
      name: 'note',
      spec: {
        group: 'block',
        atom: true,
        attrs: { text: { default: '' } },
        toDOM: (node) => ['aside', { class: 'note' }, node.attrs.text],
      },
      markdown: 'fenced',
      commands: { insertNote: (text: string) => insertNode('note', { text }) },
    })
    const probe: Feature = { name: 'probe', commands: { probe: () => () => true } }
    const page = host(paragraphs('Hello'), { extensions: [note], features: [probe] })
    expect(page.editor.can('probe')).toBe(true)
    expect(page.editor.run('insertNote', 'Remember')).toBe('done')
    await nextTick()
    expect(page.emitted).toHaveLength(1)
    expect(JSON.stringify(page.emitted[0])).toContain('"note"')
  })

  it("still calls the host's onChange and onUpdate, and v-model still works", async () => {
    const calls = { change: 0, update: 0 }
    const page = host(paragraphs('Hello'), {
      onChange: () => calls.change++,
      onUpdate: () => calls.update++,
    })
    typeAtEnd(page.editor, '!')
    await nextTick()
    expect(calls.change).toBe(1)
    expect(calls.update).toBe(1)
    expect(page.emitted).toEqual([paragraphs('Hello!')])
  })

  it("uses the host's onAnnounce instead of creating a live region", () => {
    const announced: string[] = []
    const page = host(paragraphs('Hello'), { onAnnounce: (text) => announced.push(text) })
    expect(page.mounted.element.querySelector('.belisama-live')).toBeNull()
  })
})

describe('BelisamaEditor: server rendering and hydration (FR-VU8)', () => {
  it('renders on the server without an editor, and the browser mount reuses its id', async () => {
    const Page = (onReady?: (editor: Editor) => void) =>
      defineComponent({
        setup: () => () =>
          h(BelisamaEditor, { modelValue: paragraphs('Hello'), ...(onReady ? { onReady } : {}) }),
      })
    const html = await renderToString(createSSRApp(Page()))
    expect(html).not.toContain('contenteditable')
    const id = /\sid="([^"]+)"/.exec(html)?.[1]
    expect(id).toBeTruthy()

    const container = document.createElement('div')
    container.innerHTML = html
    document.body.append(container)
    const element = container.firstElementChild
    const logged: unknown[] = []
    const { warn, error } = console
    console.warn = (...args: unknown[]) => logged.push(args)
    console.error = (...args: unknown[]) => logged.push(args)
    let editor: Editor | undefined
    const app = watchWarnings(
      createSSRApp(
        Page((value) => {
          editor = value
        }),
      ),
    )
    try {
      app.mount(container)
    } finally {
      console.warn = warn
      console.error = error
    }
    try {
      expect(logged).toEqual([]) // hydration mismatches are logged, not thrown
      expect(container.firstElementChild).toBe(element) // hydrated, not replaced
      expect(editor?.idPrefix).toBe(id)
      expect(editor?.view.dom.parentElement).toBe(element)
    } finally {
      app.unmount()
      container.remove()
    }
  })
})

describe('BelisamaEditor: lifecycle contract (ADR 0008, section 9)', () => {
  it('L2, L6: a new options object with the same values keeps the editor and its DOM', async () => {
    const page = host(paragraphs('Hello'), { idPrefix: 'article' })
    const { editor } = page
    const { dom } = editor.view
    page.options.value = { idPrefix: 'article' } // re-renders the component
    await nextTick()
    expect(page.ready).toBe(1)
    expect(page.editor).toBe(editor)
    expect(editor.view.dom).toBe(dom)
    expect(page.mounted.element.contains(dom)).toBe(true)
    expect(editor.getJSON()).toEqual(paragraphs('Hello'))
  })

  it("L4: an invalid document reaches Vue's error handling; no ready, nothing mounted", () => {
    const element = document.createElement('div')
    document.body.append(element)
    const errors: unknown[] = []
    let ready = 0
    const invalid = { type: 'doc', content: [{ type: 'no_such_node' }] } as NodeJSON
    const app = watchWarnings(
      createApp(BelisamaEditor, { modelValue: invalid, onReady: () => ready++ }),
    )
    app.config.errorHandler = (error) => {
      errors.push(error)
    }
    try {
      app.mount(element)
      expect(errors).toHaveLength(1)
      expect(errors[0]).toBeInstanceOf(DocumentError)
      expect(ready).toBe(0)
      expect(element.querySelector('[contenteditable]')).toBeNull()
      expect(() => app.unmount()).not.toThrow() // unmounting without an editor does nothing
    } finally {
      element.remove()
    }
  })

  it('L5: a host copy equal to the current document replaces nothing', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const selection = page.editor.view.state.selection.toJSON()
    page.model.value = structuredClone(toRaw(page.model.value)) // a store that keeps copies
    await nextTick()
    expect(page.editor.can('undo')).toBe(true)
    expect(page.editor.view.state.selection.toJSON()).toEqual(selection)
    expect(page.emitted).toHaveLength(1)
  })

  it('L5: its own value given back costs no second reading of the document', async () => {
    // The structural comparison is paid only for a host's own value, not on each keystroke.
    const page = host(paragraphs('Hello'))
    const { editor } = page
    const getJSON = editor.getJSON.bind(editor)
    let reads = 0
    editor.getJSON = () => {
      reads++
      return getJSON()
    }
    typeAtEnd(editor, '!')
    await nextTick()
    expect(page.emitted).toEqual([paragraphs('Hello!')])
    expect(reads).toBeLessThanOrEqual(1) // at most the reading that the emitted value needs
  })

  it('L5: an undefined modelValue after mount changes nothing', async () => {
    const page = host(paragraphs('Hello'))
    page.model.value = undefined as unknown as NodeJSON
    await nextTick()
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))
    expect(page.emitted).toEqual([])
  })

  it('L6: editable is applied to the running editor', async () => {
    const page = host(paragraphs('Hello'), { editable: true })
    page.options.value = { editable: false }
    await nextTick()
    expect(page.ready).toBe(1)
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('false')
    page.options.value = { editable: true }
    await nextTick()
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('true')
  })

  it('L6: callbacks are read when called: a new onChange replaces the old one', async () => {
    const calls = { first: 0, second: 0 }
    const page = host(paragraphs('Hello'), { onChange: () => calls.first++ })
    page.options.value = { onChange: () => calls.second++ }
    await nextTick()
    typeAtEnd(page.editor, '!')
    await nextTick()
    expect(calls).toEqual({ first: 0, second: 1 })
    expect(page.ready).toBe(1)
    expect(page.emitted).toEqual([paragraphs('Hello!')])
  })

  it('L6: a new key gives a new editor with the same document; the old one is destroyed', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const old = page.editor
    page.key.value++
    await nextTick()
    expect(page.ready).toBe(2)
    expect(page.editor).not.toBe(old)
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
    expect(old.setJSON(paragraphs('After'))).toBe('refused')
  })

  it('L7: KeepAlive keeps the editor and its history, and closes the slash menu', async () => {
    const show = ref(true)
    const editors: Editor[] = []
    const Page = defineComponent({
      setup: () => () =>
        h(KeepAlive, null, {
          default: () =>
            show.value
              ? h(BelisamaEditor, {
                  modelValue: emptyDocument,
                  onReady: (editor: Editor) => editors.push(editor),
                })
              : h('p', 'Another tab'),
        }),
    })
    const mounted = mount(Page)
    hosts.push(mounted)
    const [editor] = editors
    if (!editor) throw new Error('ready was not emitted')
    typeText(editor, '/')
    expect(editor.menu.state().open).toBe(true) // precondition
    show.value = false
    await nextTick()
    expect(editor.menu.state().open).toBe(false)
    expect(editor.can('undo')).toBe(true) // not destroyed
    show.value = true
    await nextTick()
    expect(editors).toHaveLength(1)
    expect(mounted.element.contains(editor.view.dom)).toBe(true)
    expect(JSON.stringify(editor.getJSON())).toContain('/')
    expect(editor.can('undo')).toBe(true)
  })

  it('L8: unmounting during a composition drops the queued host value and emits nothing', async () => {
    const page = host(paragraphs('Hello'))
    const { editor } = page
    compose(editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    page.mounted.unmount()
    hosts = hosts.filter((mounted) => mounted !== page.mounted)
    expect(() => compose(editor, 'compositionend')).not.toThrow()
    await Promise.resolve()
    expect(page.emitted).toEqual([])
    expect(editor.setJSON(paragraphs('After'))).toBe('refused')
  })

  it('L8, L9: 100 mounts and unmounts destroy every editor and leave nothing behind', () => {
    const before = document.body.children.length
    const editors: Editor[] = []
    for (let index = 0; index < 100; index++) {
      const mounted = mount(BelisamaEditor, {
        modelValue: paragraphs(`Draft ${index}`),
        onReady: (editor: Editor) => editors.push(editor),
      })
      mounted.unmount()
    }
    expect(editors).toHaveLength(100)
    expect(editors.every((editor) => editor.setJSON(paragraphs('x')) === 'refused')).toBe(true)
    expect(document.body.children.length).toBe(before)
    expect(document.querySelector('.belisama-live, [contenteditable]')).toBeNull()
  })
})
