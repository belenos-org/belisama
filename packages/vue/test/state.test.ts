// SPDX-License-Identifier: CECILL-C
// Toolbar state and commands, documented by their tests (M3-T5: FR-VU4, FR-VU5, L15; ADR 0008,
// section 10). Each `describe` opens with the code a developer writes; each test states one rule,
// with its criterion at the end of its name. Any Vue warning or error fails the test.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import { createEditor, defineNode, type Editor, type NodeJSON } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, isProxy, reactive, ref } from 'vue'
import { BelisamaEditor, toolbarState, useEditorState } from '../src/index.ts'
import {
  compose,
  emptyDocument,
  paragraphs,
  select,
  track,
  typeAtEnd,
  typeText,
  unmountAll,
} from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

const commands = {
  undo: ['undo'],
  bold: ['toggleStrong'],
  h1: ['setHeading', 1],
} as const

/**
 * A page with an editor and a toolbar that renders `toolbarState`, as a host writes it:
 *
 *   const toolbar = useEditorState((editor) => toolbarState(editor, commands))
 *   h(BelisamaEditor, { ...toolbar.bind, modelValue: doc })
 *   h('button', { disabled: !toolbar.state.value?.can.bold, onClick: () => toolbar.run('toggleStrong') })
 */
function useToolbarPage(initial: NodeJSON) {
  let renders = 0
  let toolbar: ReturnType<typeof useEditorState<ReturnType<typeof read>>> | undefined
  const read = (editor: Editor) => toolbarState(editor, commands)
  const Page = defineComponent({
    setup() {
      toolbar = useEditorState(read)
      const bar = toolbar
      const Bar = defineComponent({
        setup: () => () => {
          renders++
          return h('div', { role: 'toolbar' }, [
            h('button', { 'aria-pressed': String(bar.state.value?.marks.includes('strong')) }, 'B'),
          ])
        },
      })
      return () => [h(Bar), h(BelisamaEditor, { ...bar.bind, modelValue: initial })]
    },
  })
  const mounted = track(mount(Page))
  if (!toolbar) throw new Error('setup did not run')
  const bar = toolbar
  return {
    mounted,
    toolbar: bar,
    get editor(): Editor {
      const editor = bar.editor.value
      if (!editor) throw new Error('ready was not emitted')
      return editor
    },
    get renders() {
      return renders
    },
  }
}

describe('Showing a toolbar', () => {
  // const toolbar = useEditorState((editor) => toolbarState(editor, { bold: ['toggleStrong'] }))
  // <BelisamaEditor v-bind="toolbar.bind" v-model="doc" />
  // <button :disabled="!toolbar.state.value?.can.bold" @click="toolbar.run('toggleStrong')">

  it('has no state before the editor is mounted, then the state of the new editor (FR-VU4)', () => {
    const page = useToolbarPage(paragraphs('Hello'))

    expect(page.toolbar.editor.value).toBe(page.editor)
    expect(page.toolbar.state.value).toEqual({
      can: { undo: false, bold: true, h1: true },
      marks: [],
      link: null,
      blocks: [{ name: 'paragraph', attrs: {} }],
      selected: null,
      menu: page.editor.menu.state(),
    })
  })

  it('follows every state: a command that changes the document (FR-VU4)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    select(page.editor, { type: 'text', anchor: 1, head: 6 })

    expect(page.toolbar.run('toggleStrong')).toBe('done')
    await nextTick()

    expect(page.toolbar.state.value?.marks).toEqual(['strong'])
    expect(page.toolbar.state.value?.can.undo).toBe(true)
  })

  it('follows every state: a selection move that changes no text (FR-VU4)', async () => {
    const page = useToolbarPage({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
      ],
    })
    expect(page.toolbar.state.value?.blocks).toEqual([{ name: 'heading', attrs: { level: 1 } }])

    select(page.editor, { type: 'text', anchor: 9, head: 9 })
    await nextTick()

    expect(page.toolbar.state.value?.blocks).toEqual([{ name: 'paragraph', attrs: {} }])
  })

  it('lists the blocks around the selection, innermost first (FR-VU4)', () => {
    const page = useToolbarPage({
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          content: [
            {
              type: 'bullet_list',
              content: [
                {
                  type: 'list_item',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item' }] }],
                },
              ],
            },
          ],
        },
      ],
    })

    expect(page.toolbar.state.value?.blocks.map((block) => block.name)).toEqual([
      'paragraph',
      'list_item',
      'bullet_list',
      'blockquote',
    ])
  })

  it('names a selected node, such as a rule or an image (FR-VU4)', async () => {
    const page = useToolbarPage({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Above' }] },
        { type: 'horizontal_rule' },
      ],
    })

    select(page.editor, { type: 'node', anchor: 7 })
    await nextTick()

    expect(page.toolbar.state.value?.selected).toEqual({ name: 'horizontal_rule', attrs: {} })
    expect(page.toolbar.state.value?.blocks).toEqual([])
  })

  it("gives the slash menu's state (FR-VU4)", async () => {
    const page = useToolbarPage(emptyDocument)

    typeText(page.editor, '/')
    await nextTick()

    expect(page.toolbar.state.value?.menu.open).toBe(true)
    expect(page.toolbar.state.value?.menu).toEqual(page.editor.menu.state())
  })

  it('holds plain values only, never ProseMirror objects (FR-VU4, L1)', () => {
    const page = useToolbarPage(paragraphs('Hello'))

    expect(JSON.parse(JSON.stringify(page.toolbar.state.value))).toEqual(page.toolbar.state.value)
  })
})

describe('What the state holds', () => {
  it('copies the attributes of the blocks and of a selected node: changing one changes no node (FR-VU4, L1)', () => {
    const note = defineNode({
      name: 'note',
      spec: {
        group: 'block',
        atom: true,
        attrs: { text: { default: '' } },
        toDOM: () => ['aside'],
      },
      markdown: 'fenced',
    })
    const editor = createEditor({
      mount: document.createElement('div'),
      idPrefix: 'copies',
      extensions: [note],
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
          { type: 'note', attrs: { text: 'Remember' } },
        ],
      },
    })
    try {
      const heading = toolbarState(editor, {}).blocks[0]
      expect(heading).toEqual({ name: 'heading', attrs: { level: 2 } })
      expect(heading?.attrs).not.toBe(editor.view.state.doc.child(0).attrs)

      select(editor, { type: 'node', anchor: 7 })
      const selected = toolbarState(editor, {}).selected
      expect(selected).toEqual({ name: 'note', attrs: { text: 'Remember' } })
      expect(selected?.attrs).not.toBe(editor.view.state.doc.child(1).attrs)
    } finally {
      editor.destroy()
    }
  })

  it('keeps the editor out of Vue reactivity, even put in a reactive object (L1)', () => {
    const page = useToolbarPage(paragraphs('Hello'))

    const holder = reactive({ editor: page.toolbar.editor.value })

    expect(isProxy(holder.editor)).toBe(false)
  })
})

describe('When the editor goes away', () => {
  // <BelisamaEditor v-if="editing" v-bind="toolbar.bind" v-model="doc" />

  it('clears the state and the editor when the editor is unmounted (FR-VU4)', async () => {
    const editing = ref(true)
    let toolbar: ReturnType<typeof useEditorState<boolean>> | undefined
    const Page = defineComponent({
      setup() {
        const bar = useEditorState((editor) => editor.can('undo'))
        toolbar = bar
        return () =>
          editing.value ? h(BelisamaEditor, { ...bar.bind, modelValue: paragraphs('Hi') }) : null
      },
    })
    track(mount(Page))
    expect(toolbar?.state.value).toBe(false)

    editing.value = false
    await nextTick()

    expect(toolbar?.state.value).toBeUndefined()
    expect(toolbar?.editor.value).toBeUndefined()
    expect(toolbar?.run('undo')).toBe('refused')
  })
})

describe('When the host destroys the editor itself (a known limit)', () => {
  it('keeps the last state until the component unmounts, and refuses commands (FR-VU4, FR-VU5)', () => {
    // Unmount the component instead: the handle learns of the end through its destroy event.
    const page = useToolbarPage(paragraphs('Hello'))
    const before = page.toolbar.state.value

    page.editor.destroy()

    expect(page.toolbar.state.value).toBe(before)
    expect(page.toolbar.run('toggleStrong')).toBe('refused')
  })
})

describe('Re-rendering the toolbar', () => {
  it('re-renders once for a state that changes what it shows (L15)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    select(page.editor, { type: 'text', anchor: 1, head: 6 })
    await nextTick()
    const before = page.renders

    page.toolbar.run('toggleStrong')
    await nextTick()

    expect(page.renders - before).toBe(1)
  })

  it('does not re-render for a state that changes nothing it shows (L15)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    typeAtEnd(page.editor, '!') // undo becomes possible: the toolbar changes once
    await nextTick()
    const before = page.renders

    typeAtEnd(page.editor, '?') // same marks, same blocks, same commands
    await nextTick()

    expect(page.renders).toBe(before)
  })
})

describe('Running commands', () => {
  // toolbar.run('toggleStrong') // 'done', 'queued' during a composition, or 'refused'

  it('runs a command through editor.run and returns its outcome (FR-VU5)', () => {
    const page = useToolbarPage(paragraphs('Hello'))

    expect(page.toolbar.run('undo')).toBe('refused') // nothing to undo yet
    expect(page.toolbar.run('setHeading', 1)).toBe('done')
    expect(page.editor.getJSON().content?.[0]?.type).toBe('heading')
  })

  it('answers refused before the editor is mounted (FR-VU5)', () => {
    let outcome: string | undefined
    const Page = defineComponent({
      setup() {
        const toolbar = useEditorState((editor) => editor.can('undo'))
        outcome = toolbar.run('undo')
        return () => h(BelisamaEditor, toolbar.bind)
      },
    })
    track(mount(Page))

    expect(outcome).toBe('refused')
  })

  it('queues a command run during a composition, and applies it after (FR-VU5)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    compose(page.editor, 'compositionstart')

    expect(page.toolbar.run('setHeading', 1)).toBe('queued')
    expect(page.editor.getJSON()).toEqual(paragraphs('Hello'))

    compose(page.editor, 'compositionend')
    await Promise.resolve()
    expect(page.editor.getJSON().content?.[0]?.type).toBe('heading')
  })

  it('adds no dispatch of its own: the same inputs dispatch as often without it (FR-VU4, FR-VU5)', async () => {
    // Every EditorView's dispatch and updateState are counted from before the adapter mounts, for
    // the same writer's inputs on a bare core editor and on the adapter with a toolbar.
    const probe = createEditor({ mount: document.createElement('div'), idPrefix: 'probe' })
    const prototype = Object.getPrototypeOf(probe.view) as {
      dispatch: (...args: never[]) => void
      updateState: (...args: never[]) => void
    }
    probe.destroy()
    const calls = { dispatch: 0, updateState: 0 }
    const { dispatch, updateState } = prototype
    prototype.dispatch = function (this: unknown, ...args: never[]) {
      calls.dispatch++
      return dispatch.apply(this, args)
    }
    prototype.updateState = function (this: unknown, ...args: never[]) {
      calls.updateState++
      return updateState.apply(this, args)
    }
    const inputs = async (editor: Editor) => {
      select(editor, { type: 'text', anchor: 1, head: 6 })
      await nextTick()
      editor.run('toggleStrong')
      await nextTick()
      typeAtEnd(editor, '!')
      await nextTick()
      compose(editor, 'compositionstart')
      editor.run('setHeading', 1)
      compose(editor, 'compositionend')
      await Promise.resolve()
      await nextTick()
    }
    try {
      const element = document.createElement('div')
      element.id = 'bare'
      document.body.append(element)
      const bare = createEditor({ mount: element, content: paragraphs('Hello') })
      await inputs(bare)
      const withoutAdapter = { ...calls }
      bare.destroy()
      element.remove()
      calls.dispatch = 0
      calls.updateState = 0

      const page = useToolbarPage(paragraphs('Hello'))
      await inputs(page.editor)

      expect(calls).toEqual(withoutAdapter)
      expect(page.toolbar.state.value?.blocks[0]?.name).toBe('heading')
    } finally {
      prototype.dispatch = dispatch
      prototype.updateState = updateState
    }
  })
})
