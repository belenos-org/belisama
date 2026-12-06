// SPDX-License-Identifier: CECILL-C
// BelisamaEditor, documented by its tests. Each `describe` is one thing a developer does with the
// component and opens with the code they would write; each test states one rule, with the
// criterion it holds at the end of its name: FR-VU1 to FR-VU3 and FR-VU8 (plan, M3
// specification) and L1 to L14, the lifecycle contract of ADR 0008, section 9. Server rendering
// without a DOM is in scripts/test/vue-entry.test.ts (a child process: `bun test` preloads a DOM).
// Any Vue warning fails the test that caused it (L14).
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import {
  DocumentError,
  defineNode,
  type Editor,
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
  isProxy,
  KeepAlive,
  ref,
  Suspense,
  toRaw,
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import { BelisamaEditor } from '../src/index.ts'
import {
  compose,
  emptyDocument,
  host,
  paragraphs,
  track,
  typeAtEnd,
  typeText,
  unmountAll,
} from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings, watchWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([]) // L14
  expect(vueErrors.splice(0)).toEqual([]) // an error Vue would only log is a failure too
})

describe('Mounting an editor', () => {
  // <BelisamaEditor v-model="doc" @ready="(editor) => …" />

  it('mounts an editor in its own element and gives it once with `ready` (FR-VU1, L3)', () => {
    const page = host(paragraphs('Hello'))

    expect(page.ready).toBe(1)
    expect(page.mounted.element.contains(page.editor.view.dom)).toBe(true)
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('true')
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))
  })

  it('starts with an empty document when no modelValue is given (FR-VU2)', () => {
    let editor: Editor | undefined
    track(mount(BelisamaEditor, { onReady: (value: Editor) => (editor = value) }))

    expect(editor?.getJSON().type).toBe('doc')
  })

  it('gives each editor of one Vue application its own id prefix (FR-VU1, L11)', () => {
    // Vue's ids are unique within one application only: two applications on one page each set
    // `app.config.idPrefix`, or pass `options.idPrefix`.
    const editors: Editor[] = []
    const onReady = (editor: Editor) => editors.push(editor)
    const Page = defineComponent({
      setup: () => () => [
        h(BelisamaEditor, { modelValue: paragraphs('One'), onReady }),
        h(BelisamaEditor, { modelValue: paragraphs('Two'), onReady }),
      ],
    })
    track(mount(Page))

    const [first, second] = editors
    expect(editors).toHaveLength(2)
    expect(first?.idPrefix).not.toBe(second?.idPrefix)
    expect(first?.getJSON()).toEqual(paragraphs('One'))
    expect(second?.getJSON()).toEqual(paragraphs('Two'))
  })

  it("lets an invalid document reach Vue's error handling, without `ready` (L4)", () => {
    // app.config.errorHandler = (error) => { if (error instanceof DocumentError) … }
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
      expect(() => app.unmount()).not.toThrow()
    } finally {
      element.remove()
    }
  })
})

describe('Binding the document with v-model', () => {
  // const doc = ref<NodeJSON>(saved)
  // <BelisamaEditor v-model="doc" />

  it('emits the new JSON once for each change made in the editor (FR-VU2)', async () => {
    const page = host(paragraphs('Hello'))

    typeAtEnd(page.editor, '!')
    await nextTick()

    expect(page.emitted).toEqual([paragraphs('Hello!')])
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
  })

  it('emits nothing for a transaction that leaves the document unchanged (FR-VU2)', async () => {
    const page = host(paragraphs('Hello'))

    page.editor.view.dispatch(page.editor.view.state.tr.setMeta('probe', true))
    await nextTick()

    expect(page.emitted).toEqual([])
  })

  it('replaces the document with a value set by the host, without emitting it back (FR-VU2)', async () => {
    const page = host(paragraphs('Hello'))

    page.model.value = paragraphs('Other')
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Other'))
    expect(page.emitted).toEqual([])
  })

  it('keeps the undo history and the selection when its own value comes back (FR-VU2, L5)', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    const selection = page.editor.view.state.selection.toJSON()

    await nextTick() // the host stored the emitted value and gives it back as modelValue

    // v-model's ref gives back a reactive proxy of the emitted object, not the object itself.
    expect(page.model.value).not.toBe(page.emitted[0])
    expect(toRaw(page.model.value)).toBe(page.emitted[0])
    expect(page.editor.can('undo')).toBe(true) // setJSON would have started a new history
    expect(page.editor.view.state.selection.toJSON()).toEqual(selection)
    expect(page.emitted).toHaveLength(1)
  })

  it('reads the document at most once per change, its own value coming back included (L5)', async () => {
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
    expect(reads).toBeLessThanOrEqual(1)
  })

  it('applies a value it emitted earlier once the host sets it again after another one (FR-VU2, L5)', async () => {
    // A "revert to saved" button, or the host's own undo, gives back an object emitted before.
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const saved = page.emitted[0] as NodeJSON

    page.model.value = paragraphs('Other')
    await nextTick()
    page.model.value = saved
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
    expect(page.emitted).toEqual([saved])
  })

  it('replaces nothing for a host copy equal to the current document (L5)', async () => {
    // A store that keeps copies (structuredClone, JSON round trips) does not lose the history.
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const selection = page.editor.view.state.selection.toJSON()

    page.model.value = structuredClone(toRaw(page.model.value))
    await nextTick()

    expect(page.editor.can('undo')).toBe(true)
    expect(page.editor.view.state.selection.toJSON()).toEqual(selection)
    expect(page.emitted).toHaveLength(1)
  })

  it('ignores an undefined modelValue after mount (L5)', async () => {
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!') // something was emitted: undefined is not the emitted value
    await nextTick()

    page.model.value = undefined as unknown as NodeJSON
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
    expect(page.emitted).toEqual([paragraphs('Hello!')])
  })

  it('keeps the host model equal to the editor when the writer composes while a host value waits (FR-VU2)', async () => {
    // The composed text is replaced by the host's value at the end of the composition, so the
    // component must not emit it: the host would then hold a document the writer no longer sees.
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()

    typeAtEnd(page.editor, 'あ') // the input method's text, read by ProseMirror
    await nextTick()
    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Later'))
    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
  })

  it('applies a host value set back during a composition after one that waits (FR-VU2, L5)', async () => {
    // The host sets a value, then restores the previous one, both while the writer composes.
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()

    page.model.value = paragraphs('Hello')
    await nextTick()
    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))
    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
  })

  it('applies the emitted value set back during a composition after one that waits (FR-VU2, L5)', async () => {
    // The host keeps the last emitted value, sets another, then cancels with the kept one.
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const kept = page.model.value
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()

    page.model.value = kept
    await nextTick()
    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
  })

  it('emits changes again once the waiting host value is applied (FR-VU2)', async () => {
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    typeAtEnd(page.editor, '!')
    await nextTick()

    expect(page.emitted).toEqual([paragraphs('Later!')])
  })

  // JSON that core accepts but writes back in its canonical form.
  const nonCanonical: Array<[string, NodeJSON]> = [
    ['an empty content array', { type: 'doc', content: [{ type: 'paragraph', content: [] }] }],
    [
      'an empty marks array',
      {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'X', marks: [] }] }],
      },
    ],
    [
      'empty attrs',
      {
        type: 'doc',
        content: [{ type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'X' }] }],
      },
    ],
    [
      'a heading without its level',
      { type: 'doc', content: [{ type: 'heading', content: [{ type: 'text', text: 'X' }] }] },
    ],
  ]
  for (const [label, value] of nonCanonical) {
    it(`keeps emitting after a host value with ${label} waited for a composition (FR-VU2)`, async () => {
      const page = host(paragraphs('Hello'))
      compose(page.editor, 'compositionstart')
      page.model.value = value
      await nextTick()
      compose(page.editor, 'compositionend')
      await Promise.resolve()
      await nextTick()

      typeAtEnd(page.editor, '?')
      await nextTick()

      expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
      expect(page.emitted.at(-1)).toEqual(page.editor.getJSON())
    })
  }

  it('emits the document when a change queued after the host value ran on top of it (FR-VU2)', async () => {
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    expect(page.editor.run('toggleBlockquote')).toBe('queued')

    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(JSON.stringify(page.editor.getJSON())).toContain('blockquote')
    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
  })

  it('keeps a host value set while core replays the composition queue, and emits it not back (FR-VU2, L5)', async () => {
    // A host that sets the document when a change settles: here the last of the queue, the
    // command queued after the value it set earlier, both run at the end of a composition.
    let replaying = false
    const page = host(paragraphs('Hello'), {
      onSettled: ({ name }) => {
        if (!replaying || name !== 'toggleBlockquote') return
        replaying = false
        page.model.value = paragraphs('Mine')
      },
    })
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    expect(page.editor.run('toggleBlockquote')).toBe('queued')

    replaying = true
    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(page.editor.getJSON()).toEqual(paragraphs('Mine'))
    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
    expect(page.emitted).toEqual([])
  })

  it('ends the wait even when the host onSettled throws, the error being thrown apart once (FR-VU2, L5)', async () => {
    // core catches the host's error, settles the rest of the queue, and throws it apart in a
    // microtask: caught here, as an uncaught error would be by the page.
    const thrown: unknown[] = []
    const queue = globalThis.queueMicrotask
    globalThis.queueMicrotask = (callback) =>
      queue(() => {
        try {
          callback()
        } catch (error) {
          thrown.push(error)
        }
      })
    try {
      const page = host(paragraphs('Hello'), {
        onSettled: () => {
          throw new Error('host')
        },
      })
      compose(page.editor, 'compositionstart')
      page.model.value = paragraphs('Later')
      await nextTick()
      page.editor.run('toggleBlockquote')
      compose(page.editor, 'compositionend')
      await Promise.resolve()
      await nextTick()

      expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
      typeAtEnd(page.editor, '!')
      await nextTick()
      expect(page.emitted.at(-1)).toEqual(page.editor.getJSON())
    } finally {
      globalThis.queueMicrotask = queue
    }
    expect(thrown).toEqual([new Error('host')])
  })

  it("is not misled by the host's own setJSON queued beside a v-model value (FR-VU2)", async () => {
    // A host that also calls editor.setJSON and editor.run during a composition.
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    expect(page.editor.setJSON(paragraphs('Other'))).toBe('queued')
    expect(page.editor.run('toggleBlockquote')).toBe('queued')
    page.model.value = paragraphs('Later')
    await nextTick()

    compose(page.editor, 'compositionend')
    await Promise.resolve()
    await nextTick()

    expect(toRaw(page.model.value)).toEqual(page.editor.getJSON())
  })

  it('waits for the end of an input-method composition before replacing the document (FR-VU2)', async () => {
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

describe('Passing createEditor options', () => {
  // <BelisamaEditor v-model="doc" :options="{ strings, extensions, features, onUpdate }" />

  it('passes idPrefix, strings and editable to the editor (FR-VU3)', () => {
    const page = host(paragraphs('Hello'), {
      idPrefix: 'article',
      strings: { editorLabel: 'Corps de l’article' },
      editable: false,
    })

    expect(page.editor.idPrefix).toBe('article')
    expect(page.editor.view.dom.getAttribute('aria-label')).toBe('Corps de l’article')
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('false')
  })

  it('passes extensions and features to the editor (FR-VU3)', async () => {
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

  it("still calls the host's onChange and onUpdate beside v-model (FR-VU3)", async () => {
    const calls = { change: 0, update: 0 }
    const page = host(paragraphs('Hello'), {
      onChange: () => calls.change++,
      onUpdate: () => calls.update++,
    })

    typeAtEnd(page.editor, '!')
    await nextTick()

    expect(calls).toEqual({ change: 1, update: 1 })
    expect(page.emitted).toEqual([paragraphs('Hello!')])
  })

  it("sends announcements to the host's onAnnounce instead of its own live region (FR-VU3)", () => {
    const announced: string[] = []
    const page = host(emptyDocument, { onAnnounce: (text) => announced.push(text) })

    typeText(page.editor, '/') // opening the slash menu is announced

    expect(page.mounted.element.querySelector('.belisama-live')).toBeNull()
    expect(announced).not.toEqual([])
  })

  it("gives core the host's own objects, not Vue proxies of them (L1)", () => {
    // A host may keep its options in a ref: core must still see its features and extensions,
    // whose plugins ProseMirror compares by identity, as the host made them.
    let receiver: unknown
    const probe: Feature = {
      name: 'probe',
      plugins() {
        receiver = this
        return []
      },
    }
    const options = ref({ features: [probe] }) // deep: options.value.features[0] is a proxy
    host(paragraphs('Hello'), options.value)

    expect(isProxy(receiver)).toBe(false)
  })

  it('passes onSettled and onMenu, read when called (FR-VU3, L6)', async () => {
    const seen: string[] = []
    const page = host(emptyDocument, {
      onSettled: () => seen.push('first settled'),
      onMenu: () => seen.push('first menu'),
    })
    page.options.value = {
      onSettled: ({ name, outcome }) => seen.push(`${name} ${outcome}`),
      onMenu: (menu) => seen.push(`menu ${menu.open}`),
    }
    await nextTick()

    typeText(page.editor, '/')
    compose(page.editor, 'compositionstart')
    expect(page.editor.run('undo')).toBe('queued')
    compose(page.editor, 'compositionend')
    await Promise.resolve()

    expect(seen).toContain('menu true')
    expect(seen).toContain('undo done')
    expect(seen.filter((entry) => entry.startsWith('first'))).toEqual([])
  })

  it('reads onAnnounce when called: a new one receives the announcements (FR-VU3, L6)', async () => {
    const announced = { first: 0, second: [] as string[] }
    const page = host(emptyDocument, { onAnnounce: () => announced.first++ })
    page.options.value = { onAnnounce: (text) => announced.second.push(text) }
    await nextTick()

    typeText(page.editor, '/')

    expect(announced.first).toBe(0)
    expect(announced.second).not.toEqual([])
  })

  it('makes a read-only editor editable again when new options leave editable out (L6)', async () => {
    // core's default for editable is true; an options object without it means that default.
    const page = host(paragraphs('Hello'), { editable: false })

    page.options.value = {}
    await nextTick()

    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('true')
  })

  it('keeps the same editor and its DOM for a new options object with equal values (L2, L6)', async () => {
    // An inline object literal in a template is a new object at each render.
    const page = host(paragraphs('Hello'), { idPrefix: 'article' })
    const { editor } = page
    const { dom } = editor.view

    page.options.value = { idPrefix: 'article' }
    await nextTick()

    expect(page.ready).toBe(1)
    expect(page.editor).toBe(editor)
    expect(editor.view.dom).toBe(dom)
    expect(page.mounted.element.contains(dom)).toBe(true)
    expect(editor.getJSON()).toEqual(paragraphs('Hello'))
  })

  it('applies a change of `editable` to the running editor (L6)', async () => {
    const page = host(paragraphs('Hello'), { editable: true })

    page.options.value = { editable: false }
    await nextTick()
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('false')

    page.options.value = { editable: true }
    await nextTick()
    expect(page.editor.view.dom.getAttribute('contenteditable')).toBe('true')
    expect(page.ready).toBe(1)
  })

  it('reads callbacks when they are called: a new onChange replaces the old one (L6)', async () => {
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

  it('makes a new editor with the same document when the host changes the key (L6)', async () => {
    // Options read once (strings, extensions, features…) change through a new key:
    // <BelisamaEditor :key="locale" v-model="doc" :options="{ strings: stringsFor(locale) }" />
    const page = host(paragraphs('Hello'))
    typeAtEnd(page.editor, '!')
    await nextTick()
    const old = page.editor

    page.key.value++
    await nextTick()

    expect(page.ready).toBe(2)
    expect(page.editor).not.toBe(old)
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello!'))
    expect(old.setJSON(paragraphs('After'))).toBe('refused') // the old editor is destroyed
  })
})

describe('Inside KeepAlive', () => {
  // <KeepAlive><BelisamaEditor v-if="tab === 'body'" v-model="doc" /></KeepAlive>

  it('keeps the editor and its history while hidden, and closes the slash menu (L7)', async () => {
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
    const mounted = track(mount(Page))
    const [editor] = editors
    if (!editor) throw new Error('ready was not emitted')
    typeText(editor, '/')
    expect(editor.menu.state().open).toBe(true)

    show.value = false
    await nextTick()
    expect(editor.menu.state().open).toBe(false)
    expect(editor.can('undo')).toBe(true)

    show.value = true
    await nextTick()
    expect(editors).toHaveLength(1)
    expect(mounted.element.contains(editor.view.dom)).toBe(true)
    expect(JSON.stringify(editor.getJSON())).toContain('/')
    expect(editor.can('undo')).toBe(true)
  })
})

describe('Inside Suspense', () => {
  // <Suspense><AsyncSidebar /><BelisamaEditor v-model="doc" @ready="…" /></Suspense>
  // Characterization (L10): no code of the adapter's own; Vue holds onMounted until the boundary
  // resolves, so the editor is created then, once.

  it('waits for the boundary to resolve before creating the editor and emitting ready (L10)', async () => {
    let resolve: () => void = () => {}
    const loaded = new Promise<void>((done) => {
      resolve = done
    })
    const AsyncSidebar = defineComponent({
      async setup() {
        await loaded
        return () => h('aside', 'Sidebar')
      },
    })
    const editors: Editor[] = []
    const Page = defineComponent({
      setup: () => () =>
        h(Suspense, null, {
          default: () =>
            h('div', [
              h(AsyncSidebar),
              h(BelisamaEditor, {
                modelValue: paragraphs('Hello'),
                onReady: (editor: Editor) => editors.push(editor),
              }),
            ]),
          fallback: () => h('p', 'Loading'),
        }),
    })
    const mounted = track(mount(Page))
    await nextTick()
    expect(editors).toEqual([])
    expect(mounted.element.textContent).toBe('Loading')

    resolve()
    await new Promise((done) => setTimeout(done, 0)) // the boundary resolves after its promise
    await nextTick()

    expect(editors).toHaveLength(1)
    expect(mounted.element.contains(editors[0]?.view.dom ?? null)).toBe(true)
    expect(editors[0]?.getJSON()).toEqual(paragraphs('Hello'))
  })
})

describe('When the component moves', () => {
  // <BelisamaEditor v-for="part in parts" :key="part.id" v-model="part.doc" />
  // Characterization (L12): Vue moves the element; ProseMirror keeps its state.

  it('keeps each editor, its document and its history when a keyed list is reordered (L12)', async () => {
    const order = ref<Array<'a' | 'b'>>(['a', 'b'])
    const docs: Record<'a' | 'b', NodeJSON> = { a: paragraphs('a'), b: paragraphs('b') }
    const editors = new Map<string, Editor>()
    let ready = 0
    const Page = defineComponent({
      setup: () => () =>
        h(
          'div',
          order.value.map((key) =>
            h(BelisamaEditor, {
              key,
              modelValue: docs[key],
              'onUpdate:modelValue': (value: NodeJSON) => {
                docs[key] = value
              },
              onReady: (editor: Editor) => {
                ready++
                editors.set(key, editor)
              },
            }),
          ),
        ),
    })
    const mounted = track(mount(Page))
    const a = editors.get('a')
    if (!a) throw new Error('ready was not emitted')
    typeAtEnd(a, '!')

    order.value = ['b', 'a']
    await nextTick()

    expect(ready).toBe(2) // no editor was made again
    const roots = [...(mounted.element.firstElementChild?.children ?? [])]
    expect(roots.map((root) => root.textContent)).toEqual(['b', 'a!'])
    expect(roots[1]?.contains(a.view.dom)).toBe(true)
    expect(a.can('undo')).toBe(true)
  })
})

describe('Unmounting', () => {
  it('destroys the editor: its element is emptied and its live region removed (FR-VU1, L8)', () => {
    const page = host(paragraphs('Hello'))
    const { editor } = page
    const element = editor.view.dom.parentElement
    expect(page.mounted.element.querySelector('.belisama-live')).not.toBeNull()

    page.mounted.unmount()

    expect(element?.childNodes.length).toBe(0)
    expect(document.querySelector('.belisama-live')).toBeNull()
    expect(editor.setJSON(paragraphs('After'))).toBe('refused') // only a destroyed editor refuses
  })

  it('drops a host value still waiting for a composition, and emits nothing (L8)', async () => {
    const page = host(paragraphs('Hello'))
    const { editor } = page
    compose(editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()

    page.mounted.unmount()

    expect(() => compose(editor, 'compositionend')).not.toThrow()
    await Promise.resolve()
    expect(page.emitted).toEqual([])
    expect(editor.setJSON(paragraphs('After'))).toBe('refused')
  })

  it('emits nothing when unmounted after the composition ends, before the wait does (L8)', async () => {
    const page = host(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')
    page.model.value = paragraphs('Later')
    await nextTick()
    page.editor.run('toggleBlockquote') // queued: the document will differ from the host's value
    compose(page.editor, 'compositionend')
    await Promise.resolve() // core has run the queue; the wait ends after Vue's next update

    page.mounted.unmount()
    await nextTick()

    expect(page.emitted).toEqual([])
  })

  it('leaves nothing behind after 100 mounts and unmounts, as hot reloads do (L8, L9)', () => {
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

describe('Server rendering and hydration', () => {
  // const html = await renderToString(createSSRApp(App)) on the server, then
  // createSSRApp(App).mount('#app') in the browser.

  it('renders no editor on the server, and the browser mounts it in that element, with its id (FR-VU8, L1)', async () => {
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
    const app = watchWarnings(createSSRApp(Page((value) => (editor = value))))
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
