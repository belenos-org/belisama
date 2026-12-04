// SPDX-License-Identifier: CECILL-C
// The tasks entry, @belisama/core/tasks (ADR 0010, section 4): the enabled checkbox of task items,
// `toggleTask`, `setTask`, `unsetTask`, their keys and input rules, and read-only mode with the
// host's `onReadOnlyToggle`. The task state itself, `checked` on `list_item`, is core's.
import { closeHistory } from 'prosemirror-history'
import { InputRule, inputRules } from 'prosemirror-inputrules'
import { DOMSerializer, type Node, type ResolvedPos } from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import type { Feature } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { runCommand } from './runner.ts'

/** The texts of the entry; not part of core's `Strings` (ADR 0010, section 7). */
export type TaskStrings = {
  /** The accessible name of a task's checkbox, from the text of the task's first paragraph. */
  readonly taskCheckbox: (text: string) => string
  /** Announced when a toggle checks a task, and when it unchecks one. */
  readonly taskDone: string
  readonly taskNotDone: string
}

export type TasksOptions = {
  /** Texts merged over `defaultTaskStrings`. */
  readonly strings?: Partial<TaskStrings>
  /**
   * In read-only mode, makes the checkboxes enabled tab stops: a toggle calls this with the task's
   * index in document order (from 0) and the state asked for, and changes nothing. After the next
   * `setJSON`, focus returns to the checkbox of the same index, or to the editor.
   */
  readonly onReadOnlyToggle?: (index: number, checked: boolean) => void
}

export const defaultTaskStrings: Readonly<TaskStrings> = Object.freeze({
  taskCheckbox: (text: string) => (text === '' ? 'Done' : `Done: ${text}`),
  taskDone: 'Task done',
  taskNotDone: 'Task not done',
})

/** The editor's `announce`, for the commands. */
const KEY = new PluginKey<(text: string) => void>('belisama-tasks')
const BOXES = 'li[data-checked] > .belisama-task > input'

const isTask = (node: Node | null | undefined): node is Node =>
  node?.type.name === 'list_item' && node.attrs.checked !== null

/** The innermost list item holding the caret, unless code or an isolating node lies between. */
function itemAt({ selection: { $from } }: EditorState): { node: Node; pos: number } | null {
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'list_item') return { node, pos: $from.before(depth) }
    if (node.type.spec.isolating || node.type.spec.code) return null
  }
  return null
}

/** Wraps the paragraph at `$pos` in a bullet list with one unchecked task, where a list may go. */
function wrapTask(tr: Transaction, $pos: ResolvedPos): Transaction | null {
  const { bullet_list: list, list_item: item } = tr.doc.type.schema.nodes
  const range = $pos.blockRange()
  if ($pos.parent.type.name !== 'paragraph' || !list || !item || !range) return null
  if (!range.parent.canReplaceWith(range.startIndex, range.endIndex, list)) return null
  return tr.wrap(range, [{ type: list }, { type: item, attrs: { checked: false } }])
}

/** Sets the task-ness of the current list item, `false` making a task and `null` a plain item. */
const setItem =
  (checked: false | null): Command =>
  (state, dispatch) => {
    const item = itemAt(state)
    if (!item || (item.node.attrs.checked === null) === (checked === null)) return false
    dispatch?.(state.tr.setNodeAttribute(item.pos, 'checked', checked))
    return true
  }

/** Makes the current list item a task, or a paragraph a one-item task list. */
const setTask = (): Command => (state, dispatch, view) => {
  if (itemAt(state)) return setItem(false)(state, dispatch, view)
  const tr = wrapTask(state.tr, state.selection.$from)
  if (tr) dispatch?.(tr.scrollIntoView())
  return tr !== null
}

const unsetTask = (): Command => setItem(null)

/** `[ ] ` or `[x] ` at the start of a list item; `[ ] ` or `[] ` at the start of another paragraph. */
const markerRule = new InputRule(/^\[([ xX]?)\] $/, (state, match, start, end) => {
  const $start = state.doc.resolve(start)
  const mark = match[1] ?? ''
  const tr = state.tr.delete(start, end)
  if ($start.parent.type.name !== 'paragraph') return null
  if ($start.node(-1).type.name === 'list_item') {
    if (mark === '' || $start.index(-1) !== 0) return null
    return tr.setNodeAttribute($start.before(-1), 'checked', mark !== ' ')
  }
  return mark === ' ' || mark === '' ? wrapTask(tr, tr.doc.resolve(start)) : null
})

/** The checkbox's state for the view's mode: enabled while editable, or read-only with the hook. */
function arm(input: HTMLInputElement, view: EditorView, hooked: boolean): void {
  input.disabled = !view.editable && !hooked
  input.tabIndex = !view.editable && hooked ? 0 : -1
}

/**
 * The tasks feature for `createEditor({ features })`. Throws a `ConfigurationError` for strings
 * of the wrong kind or an `onReadOnlyToggle` that is not a function.
 */
export function tasksFeature(options: TasksOptions = {}): Feature {
  if (typeof options !== 'object' || options === null) {
    throw new ConfigurationError('tasksFeature: give an options object')
  }
  const strings: TaskStrings = { ...defaultTaskStrings, ...options.strings }
  for (const [key, value] of Object.entries(defaultTaskStrings)) {
    const given: unknown = strings[key as keyof TaskStrings]
    if (typeof given !== typeof value) {
      throw new ConfigurationError(`tasksFeature: strings.${key}: give a ${typeof value}`)
    }
  }
  const hook = options.onReadOnlyToggle
  if (hook !== undefined && typeof hook !== 'function') {
    throw new ConfigurationError('tasksFeature: onReadOnlyToggle must be a function')
  }

  /** Toggles the task at `pos`: one undo step, closed on both sides, announced. */
  const toggleAt =
    (pos: number | undefined): Command =>
    (state, dispatch, view) => {
      const node = pos === undefined ? null : state.doc.nodeAt(pos)
      if (pos === undefined || !isTask(node)) return false
      if (dispatch) {
        const checked = !node.attrs.checked
        dispatch(closeHistory(state.tr.setNodeAttribute(pos, 'checked', checked)))
        view?.dispatch(closeHistory(view.state.tr))
        KEY.getState(state)?.(checked ? strings.taskDone : strings.taskNotDone)
      }
      return true
    }
  const toggleTask = (): Command => (state, dispatch, view) =>
    toggleAt(itemAt(state)?.pos)(state, dispatch, view)

  return {
    name: 'tasks',
    commands: { toggleTask, setTask, unsetTask },
    keymap: {
      'Mod-Enter': toggleTask(),
      'Mod-Shift-9': (state, dispatch, view) =>
        unsetTask()(state, dispatch, view) || setTask()(state, dispatch, view),
    },
    plugins(context) {
      /** The index of the checkbox to focus after the next `setJSON`, in this editor. */
      let focus: number | null = null

      function taskView(node: Node, view: EditorView, getPos: () => number | undefined): NodeView {
        const toDOM = node.type.spec.toDOM as (
          node: Node,
        ) => Parameters<typeof DOMSerializer.renderSpec>[1]
        const { dom, contentDOM = null } = DOMSerializer.renderSpec(
          view.dom.ownerDocument,
          toDOM(node),
        )
        // A plain item is rendered as its toDOM does; becoming a task redraws it.
        if (node.attrs.checked === null) return { dom, contentDOM }
        const wrapper = dom.firstChild as HTMLElement
        const input = wrapper.firstChild as HTMLInputElement
        let current = node
        const sync = () => {
          input.checked = current.attrs.checked
          input.setAttribute(
            'aria-label',
            strings.taskCheckbox(current.firstChild?.textContent ?? ''),
          )
          ;(dom as HTMLElement).dataset.checked = String(current.attrs.checked)
        }
        sync()
        arm(input, view, hook !== undefined)
        // The selection stays where it is: a pointer press on the box does not move it.
        wrapper.addEventListener('mousedown', (event) => {
          if (view.editable) event.preventDefault()
        })
        wrapper.addEventListener('click', (event) => {
          // The hit area around the box: the box itself is clicked.
          if (event.target !== input) return input.click()
          const wanted = input.checked
          input.checked = current.attrs.checked // the document decides
          const pos = getPos()
          if (view.editable) {
            runCommand(view, 'toggleTask', (state, dispatch, v) =>
              toggleAt(getPos())(state, dispatch, v),
            )
          } else if (hook && pos !== undefined) {
            let index = 0
            view.state.doc.descendants((child, at) => {
              if (at < pos && isTask(child)) index++
            })
            focus = index
            hook(index, wanted)
          }
        })
        return {
          dom,
          contentDOM,
          update(next) {
            if (!isTask(next)) return false
            current = next
            sync()
            return true
          },
          stopEvent: (event) => wrapper.contains(event.target as globalThis.Node),
          ignoreMutation: (mutation) =>
            mutation.type !== 'selection' && !contentDOM?.contains(mutation.target),
        }
      }

      return [
        inputRules({ rules: [markerRule] }),
        new Plugin({
          key: KEY,
          state: { init: () => context.announce, apply: (_, value) => value },
          // A new plugin view comes with each new document (`setJSON`).
          view(view) {
            if (focus !== null) {
              const target = view.dom.querySelectorAll<HTMLInputElement>(BOXES)[focus]
              focus = null
              // A read-only editor is a tab stop (`tabindex=0`), which view.focus() would skip.
              ;(target ?? view.dom).focus()
            }
            let editable = view.editable
            return {
              // setEditable updates the view without redrawing the node views.
              update(view) {
                if (view.editable === editable) return
                editable = view.editable
                for (const input of view.dom.querySelectorAll<HTMLInputElement>(BOXES)) {
                  arm(input, view, hook !== undefined)
                }
              },
            }
          },
          props: { nodeViews: { list_item: taskView } },
        }),
      ]
    },
  }
}
