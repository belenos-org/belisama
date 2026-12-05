// SPDX-License-Identifier: CECILL-C
// M3-T4: the editor component (FR-VU1 mount, FR-VU2 content, FR-VU3 options, FR-VU8 ids shared
// between server and browser). Written by an agent before the component, test first, at the
// maintainer's request of 2026-12-04; the component itself is the maintainer's (AGENTS.md,
// *Authorship rule*). Its API shape was decided by the agent under the rule of 2026-11-30, 10:36,
// open to his veto (docs/context/decisions.md, 2026-12-04): `BelisamaEditor`, exported by the
// package's entry, with `v-model` (`modelValue`, `update:modelValue`), an `options` prop holding
// `createEditor`'s options except `mount` and `content`, and a `ready` event that gives the
// `Editor` once it is mounted. FR-VU8's import and server rendering without a DOM are checked in
// a child process: scripts/test/vue-entry.test.ts.

import {
  defineNode,
  type Editor,
  type EditorOptions,
  type Feature,
  insertNode,
  type NodeJSON,
} from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createSSRApp, defineComponent, h, type Ref, ref, toRaw } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { BelisamaEditor } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { type Mounted, mount, nextTick } from './support/mount.ts'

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
}

let hosts: Mounted[] = []

function host(initial: NodeJSON, options?: HostOptions): Host {
  const model = ref(initial) as Ref<NodeJSON>
  const emitted: NodeJSON[] = []
  let editor: Editor | undefined
  let ready = 0
  const Page = defineComponent({
    setup: () => () =>
      h(BelisamaEditor, {
        modelValue: model.value,
        'onUpdate:modelValue': (value: NodeJSON) => {
          emitted.push(value)
          model.value = value
        },
        ...(options ? { options } : {}),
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
  }
}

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
    const warnings: unknown[] = []
    const warn = console.warn
    console.warn = (...args: unknown[]) => warnings.push(args)
    let editor: Editor | undefined
    const app = createSSRApp(
      Page((value) => {
        editor = value
      }),
    )
    try {
      app.mount(container)
    } finally {
      console.warn = warn
    }
    try {
      expect(warnings.filter((args) => String(args).includes('Hydration'))).toEqual([])
      expect(container.firstElementChild).toBe(element) // hydrated, not replaced
      expect(editor?.idPrefix).toBe(id)
      expect(editor?.view.dom.parentElement).toBe(element)
    } finally {
      app.unmount()
      container.remove()
    }
  })
})
