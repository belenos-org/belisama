// SPDX-License-Identifier: CECILL-C
// The selection toolbar, documented by its tests (M6-T18: FR-VB5; ADR 0008, section 14; ADR 0009,
// section 6). core's `selectionInfo` says where the selection is and which marks it carries; the
// adapter shows a toolbar over a selection while the editor has the focus. Its buttons are for
// the pointer and touch: they keep the focus in the editor and are not tab stops, since the
// formatting toolbar and the shortcuts are the keyboard's path. Each test states one rule, with
// its criterion at the end of its name. Any Vue warning or error fails it.
import './support/dom.ts' // first: the DOM globals exist before Vue is evaluated (Vitest)

import type { Editor } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import {
  BelisamaEditor,
  BelisamaSelectionToolbar,
  type SelectionToolbarHandle,
  useSelectionToolbar,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { select, track, unmountAll } from './support/editing.ts'
import { mount, nextTick, vueErrors, vueWarnings } from './support/mount.ts'

afterEach(() => {
  unmountAll()
  expect(vueWarnings.splice(0)).toEqual([])
  expect(vueErrors.splice(0)).toEqual([])
})

const COMMANDS = { bold: ['toggleStrong'], italic: ['toggleEm'], h1: ['setHeading', 1] } as const
type Key = keyof typeof COMMANDS

/**
 * A page with an editor and its selection toolbar, as a host writes it:
 *
 *   const floating = useSelectionToolbar({ bold: ['toggleStrong'], italic: ['toggleEm'] })
 *   h(BelisamaEditor, { ...floating.bind })
 *   h(BelisamaSelectionToolbar, { toolbar: floating, label: 'Selection' }, {
 *     default: ({ state }) => h('button', { ...floating.buttonProps('bold'),
 *       'aria-pressed': String(state.marks.includes('strong')) }, 'Bold'),
 *   })
 *
 * The toolbar is placed by the host, from `state.rect`.
 */
function useToolbarPage(editable = true) {
  let toolbar: SelectionToolbarHandle<Key> | undefined
  let editor: Editor | undefined
  const showEditor = ref(true)
  const Page = defineComponent({
    setup() {
      const held = useSelectionToolbar(COMMANDS)
      toolbar = held
      return () => [
        showEditor.value
          ? h(BelisamaEditor, {
              ...held.bind,
              onReady: (ready: Editor) => {
                editor = ready
                held.bind.onReady(ready)
              },
              modelValue: {
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      { type: 'text', text: 'Bold', marks: [{ type: 'strong' }] },
                      { type: 'text', text: ' plain' },
                    ],
                  },
                ],
              },
              options: { editable },
            })
          : null,
        h(
          BelisamaSelectionToolbar,
          { toolbar: held, label: 'Selection' },
          {
            default: () =>
              h(
                'button',
                {
                  ...held.buttonProps('bold'),
                  'aria-pressed': String(held.state.value?.marks.includes('strong')),
                },
                'Bold',
              ),
          },
        ),
      ]
    },
  })
  const mounted = track(mount(Page))
  if (!toolbar || !editor) throw new Error('setup did not run')
  const held = toolbar
  const ready = editor
  const bar = () => mounted.element.querySelector<HTMLElement>('[role="toolbar"]')
  return { mounted, toolbar: held, editor: ready, showEditor, bar }
}

/** Selects `from` to `to` and gives the editor the focus, as a writer's drag would. */
function selectRange(editor: Editor, from: number, to: number): void {
  editor.view.focus()
  select(editor, { type: 'text', anchor: from, head: to })
}

describe('Following the selection for a toolbar', () => {
  it('holds the selection, its marks and what each command can do, while the editor has the focus and the selection is not empty (FR-VB5)', () => {
    const { toolbar, editor } = useToolbarPage()
    select(editor, { type: 'text', anchor: 1, head: 5 }) // "Bold"
    expect(toolbar.state.value).toBeNull() // no focus yet
    editor.view.focus()
    expect(toolbar.state.value).toMatchObject({
      empty: false,
      from: 1,
      to: 5,
      marks: ['strong'],
      link: null,
      can: { bold: true, italic: true, h1: true },
    })
    expect(toolbar.state.value?.rect).not.toBeNull()
  })

  it('holds nothing for a caret (FR-VB5)', () => {
    const { toolbar, editor } = useToolbarPage()
    selectRange(editor, 3, 3)
    expect(toolbar.state.value).toBeNull()
  })

  it('holds nothing once the focus leaves the editor, and the selection again when it comes back (FR-VB5)', () => {
    const { toolbar, editor } = useToolbarPage()
    selectRange(editor, 1, 5)
    editor.view.dom.blur()
    expect(toolbar.state.value).toBeNull()
    editor.view.focus()
    expect(toolbar.state.value?.marks).toEqual(['strong'])
  })

  it('keeps the same state when a new state of the editor changes nothing it holds (FR-VB5)', () => {
    const { toolbar, editor } = useToolbarPage()
    selectRange(editor, 1, 5)
    const held = toolbar.state.value
    editor.view.dispatch(editor.view.state.tr.setMeta('nothing', true))
    expect(toolbar.state.value).toBe(held)
  })

  it('forgets the editor when it is destroyed (FR-VB5)', async () => {
    const { toolbar, editor, showEditor } = useToolbarPage()
    selectRange(editor, 1, 5)
    showEditor.value = false
    await nextTick()
    expect(toolbar.state.value).toBeNull()
    expect(toolbar.editor.value).toBeUndefined()
    expect(toolbar.run('toggleEm')).toBe('refused')
  })
})

describe('The selection toolbar', () => {
  it('is a named toolbar shown only while there is a selection to act on (FR-VB5)', async () => {
    const { editor, bar } = useToolbarPage()
    expect(bar()).toBeNull()
    selectRange(editor, 1, 5)
    await nextTick()
    expect(bar()?.getAttribute('aria-label')).toBe('Selection')
    expect(bar()?.querySelector('button')?.getAttribute('aria-pressed')).toBe('true')
    editor.view.dom.blur()
    await nextTick()
    expect(bar()).toBeNull()
  })

  it('has buttons that are no tab stop and keep the focus and the selection in the editor (FR-VB5)', async () => {
    const { editor, bar } = useToolbarPage()
    selectRange(editor, 6, 11) // "plain"
    await nextTick()
    const button = bar()?.querySelector('button') as HTMLButtonElement
    expect(button.getAttribute('type')).toBe('button')
    expect(button.getAttribute('tabindex')).toBe('-1')
    expect(button.hasAttribute('aria-disabled')).toBe(false) // bold can run here
    const press = new testWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true })
    button.dispatchEvent(press as unknown as Event)
    expect(press.defaultPrevented).toBe(true)
    button.click()
    expect(editor.getJSON().content?.[0]?.content?.[1]).toEqual({
      type: 'text',
      text: ' ',
    })
    expect(document.activeElement).toBe(editor.view.dom)
  })

  it('marks a command that cannot run as unavailable, and does nothing at its click (FR-VB5)', async () => {
    const { toolbar, editor } = useToolbarPage(false) // read-only: every command is refused
    selectRange(editor, 1, 5)
    const props = toolbar.buttonProps('italic')
    expect(props['aria-disabled']).toBe('true')
    ;(props.onClick as () => void)()
    expect(editor.view.state.doc.textContent).toBe('Bold plain')
  })
})
