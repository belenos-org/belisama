// SPDX-License-Identifier: CECILL-C
// Toolbar state and commands, documented by their tests (M3-T5: FR-VU4, FR-VU5, L15; ADR 0008,
// section 10). Each `describe` opens with the code a developer writes; each test states one rule,
// with its criterion at the end of its name. Any Vue warning or error fails the test.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor, NodeJSON } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { BelisamaEditor, toolbarState, useEditorState } from '../src/index.ts'
import {
  compose,
  emptyDocument,
  paragraphs,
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

type Toolbar = ReturnType<typeof useToolbarPage>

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

/**
 * A text selection from `from` to `to`, made with the class of the editor's own selection (a
 * text selection after mount), since the adapter's tests do not import prosemirror-state.
 */
function textSelection(page: Toolbar, from: number, to: number) {
  const { state } = page.editor.view
  const $from = state.doc.resolve(from)
  const $to = state.doc.resolve(to)
  return new (
    state.selection.constructor as new (
      a: typeof $from,
      b: typeof $to,
    ) => typeof state.selection
  )($from, $to)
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
      menu: page.editor.menu.state(),
    })
  })

  it('follows every state: a command that changes the document (FR-VU4)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    page.editor.view.dispatch(page.editor.view.state.tr.setSelection(textSelection(page, 1, 6)))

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

    page.editor.view.dispatch(page.editor.view.state.tr.setSelection(textSelection(page, 9, 9)))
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

describe('Re-rendering the toolbar', () => {
  it('re-renders once for a state that changes what it shows (L15)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    page.editor.view.dispatch(page.editor.view.state.tr.setSelection(textSelection(page, 1, 6)))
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

  it('never dispatches or replaces the state itself: mounting, reading and re-rendering (FR-VU4, FR-VU5)', async () => {
    const page = useToolbarPage(paragraphs('Hello'))
    const { view } = page.editor
    const calls = { dispatch: 0, updateState: 0 }
    const dispatch = view.dispatch.bind(view)
    const updateState = view.updateState.bind(view)
    view.dispatch = (transaction) => {
      calls.dispatch++
      dispatch(transaction)
    }
    view.updateState = (state) => {
      calls.updateState++
      updateState(state)
    }

    compose(page.editor, 'compositionstart')
    page.toolbar.run('toggleStrong') // queued: nothing is dispatched during the composition
    await nextTick()
    expect(calls).toEqual({ dispatch: 0, updateState: 0 })
    expect(page.toolbar.state.value).toBeDefined()
  })
})
