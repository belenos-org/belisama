// SPDX-License-Identifier: CECILL-C
// The block handle of @belisama/core/block-actions (ADR 0009, section 5): the headless state of a
// host's handle, the drag it starts, the drop boundary, the drop indicator and the drop, which
// moves or copies the block through the block commands, and the preview of the handle's block.
// Nothing is written in the host's DOM.
import { Fragment, type Node, Slice } from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { blockDOM, coordsOf, dropBoundary, dropTarget, indicator, type Target } from './drop.ts'
import type { FeatureContext } from './editor.ts'
import type { SelectionRect } from './selection-info.ts'

export { dropBoundary } from './drop.ts'

/** What `onHandle` receives: the block a host's handle stands for, while editable. */
export type HandleState = {
  /** The block's index among the top-level nodes, from 0, and their count. */
  readonly index: number
  readonly count: number
  /** The block's box in the viewport. */
  readonly rect: SelectionRect
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  /** The handle's `id`, name, `draggable` and menu-button attributes, for the host to set. */
  readonly attributes: Readonly<Record<string, string>>
}

export type HandleOptions = {
  /** Called with the handle state when it changes, and with `null` when there is none. */
  readonly onHandle?: (state: HandleState | null) => void
  /** CSS pixels on the inline-start side of the editor where the pointer still counts; 48. */
  readonly gutter?: number
  /** Runs a state update later; `requestAnimationFrame` by default. */
  readonly schedule?: (run: () => void) => void
  /** Runs `run` after `ms` milliseconds, for `endDrag`; `setTimeout` by default. */
  readonly delay?: (run: () => void, ms: number) => void
}

/** What `blockActions(editor)` gives the host's handle. */
export type DragController = {
  /** From the handle's `dragstart`: drags its block, as ProseMirror drags content. */
  startDrag(event: DragEvent): void
  /** From the handle's `dragend`. */
  endDrag(): void
  /**
   * From the handle's `pointerenter` and `focus` (`true`), `pointerleave` and `blur` (`false`):
   * marks the handle's block with the class `belisama-block-targeted` while it is on. View state
   * only; it follows the handle and ends with the handle state, in read-only and on destroy.
   */
  preview(on: boolean): void
}

/** What the block commands give the handle. */
export type HandleDeps = {
  readonly blockIndex: (state: EditorState) => number
  readonly movable: (node: Node) => boolean
  readonly select: (index: number) => Command
  readonly move: (boundary: number) => Command
  readonly copy: (boundary: number) => Command
  /** Whether the actions menu is open: the handle's `aria-expanded`. */
  readonly expanded: (state: EditorState) => boolean
}

type Drag = { readonly slice: Slice; readonly move: boolean }
type Spec = {
  readonly deps: HandleDeps
  readonly delay: (run: () => void, ms: number) => void
  /** The handle's block when there is a state; the drag that `startDrag` started; the preview. */
  readonly runtime: { index: number | null; drag: Drag | null; preview: boolean }
}
/** The drop indicator's target and the previewed block: its position and its node. */
type Shown = { readonly target: Target; readonly preview: Previewed | null }
type Previewed = { readonly pos: number; readonly node: Node }

const KEY = new PluginKey<Shown>('belisama-block-handle')
const specOf = (state: EditorState) => KEY.get(state)?.spec as Spec | undefined
function rectOf(element: Element): SelectionRect {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
  return { left, top, right, bottom, width, height }
}

/** Shows the indicator at `target`, or removes it; view state, not an undo step. */
function indicate(view: EditorView, target: Target): void {
  const now = KEY.getState(view.state)?.target
  if (view.isDestroyed || (now?.index === target?.index && now?.after === target?.after)) return
  view.dispatch(view.state.tr.setMeta(KEY, { target }).setMeta('addToHistory', false))
}
/** Marks the handle's block while the preview is on; never during a composition. */
function mark(view: EditorView): void {
  const runtime = specOf(view.state)?.runtime
  const { doc } = view.state
  const index = runtime?.preview ? runtime.index : null
  const preview =
    index !== null && index < doc.childCount
      ? { pos: doc.resolve(0).posAtIndex(index), node: doc.child(index) }
      : null
  const shown = KEY.getState(view.state)?.preview ?? null
  if (view.isDestroyed || view.composing || shown?.pos === preview?.pos) return
  view.dispatch(view.state.tr.setMeta(KEY, { preview }).setMeta('addToHistory', false))
}
/**
 * The previewed block through a change: its position mapped, or where the change put the same
 * node (a move deletes the block and inserts it elsewhere); dropped when the block is gone.
 */
function follow(tr: Transaction, previewed: Previewed | null): Previewed | null {
  if (previewed === null || !tr.docChanged) return previewed
  const { doc } = tr
  const { pos, deleted } = tr.mapping.mapResult(previewed.pos)
  const $pos = doc.resolve(pos)
  if (!deleted) return $pos.depth === 0 && $pos.nodeAfter ? { pos, node: $pos.nodeAfter } : null
  for (let index = 0, at = 0; index < doc.childCount; at += doc.child(index++).nodeSize) {
    if (doc.child(index) === previewed.node) return { pos: at, node: previewed.node }
  }
  return null
}
/** Whether the view's drag is the one the handle started. */
const ours = (view: EditorView) => {
  const drag = specOf(view.state)?.runtime.drag
  return drag != null && view.dragging === drag
}

/** The top-level block whose band (from its top to the next one's) holds the pointer. */
function pointed(view: EditorView, [x, y]: readonly number[], gutter: number): number | null {
  const box = view.dom.getBoundingClientRect()
  const rtl = view.dom.ownerDocument.defaultView?.getComputedStyle(view.dom).direction === 'rtl'
  const left = box.left - (rtl ? 0 : gutter)
  const right = box.right + (rtl ? gutter : 0)
  if (x === undefined || y === undefined || x < left || x > right) return null
  if (y < box.top || y > box.bottom) return null
  let index = 0
  for (let next = 1; next < view.state.doc.childCount; next++) {
    const dom = blockDOM(view, next)
    if (!dom || dom.getBoundingClientRect().top > y) break
    index = next
  }
  return index
}

function stateOf(
  view: EditorView,
  context: FeatureContext,
  deps: HandleDeps,
  index: number,
): HandleState | null {
  const dom = blockDOM(view, index)
  if (!view.editable || !dom) return null
  const count = view.state.doc.childCount
  const movable = deps.movable(view.state.doc.child(index))
  return {
    index,
    count,
    rect: rectOf(dom),
    canMoveUp: movable && index > 0,
    canMoveDown: movable && index < count - 1,
    attributes: {
      id: `${context.idPrefix}-block-handle`,
      'aria-label': context.strings.blockHandle(index + 1, count),
      draggable: 'true',
      'aria-haspopup': 'menu',
      'aria-expanded': String(deps.expanded(view.state)),
      'aria-controls': `${context.idPrefix}-block-menu`,
    },
  }
}

/** Follows the pointer, scrolling, resizing and the view, and reports the handle state. */
function handleView(view: EditorView, context: FeatureContext, options: HandleOptions) {
  const { runtime, deps } = specOf(view.state) as Spec
  const onHandle = options.onHandle
  if (!onHandle) return {}
  const schedule = options.schedule ?? ((run: () => void) => requestAnimationFrame(run))
  const gutter = options.gutter ?? 48
  const doc = view.dom.ownerDocument
  const win = doc.defaultView
  let point: readonly number[] = []
  let last: string | undefined
  let pending = false
  let destroyed = false
  const report = (state: HandleState | null) => {
    runtime.index = state?.index ?? null
    const key = JSON.stringify(state)
    if (key === last) return
    last = key
    onHandle(state)
  }
  const update = () => {
    pending = false
    if (destroyed) return
    const index = pointed(view, point, gutter) ?? deps.blockIndex(view.state)
    const state = stateOf(view, context, deps, index)
    // Without a handle, the host's request ends: it asks again when its handle is entered again.
    if (!state) runtime.preview = false
    report(state)
    mark(view)
  }
  const later = () => {
    if (pending) return
    pending = true
    schedule(update)
  }
  const move = (event: PointerEvent) => {
    point = [event.clientX, event.clientY]
    later()
  }
  const passive = { passive: true, capture: true }
  doc.addEventListener('pointermove', move, passive)
  doc.addEventListener('scroll', later, passive)
  win?.addEventListener('resize', later, passive)
  view.dom.addEventListener('compositionend', later)
  later()
  return {
    update(_view: EditorView, previous: EditorState) {
      // A change may have moved or removed the handle's block: startDrag falls back to the selection's.
      if (view.state.doc !== previous.doc) runtime.index = null
      later()
    },
    destroy() {
      destroyed = true
      runtime.preview = false
      view.dom.removeEventListener('compositionend', later)
      doc.removeEventListener('pointermove', move, passive)
      doc.removeEventListener('scroll', later, passive)
      win?.removeEventListener('resize', later, passive)
      if (last !== undefined) report(null)
    },
  }
}

/** The handle's plugin: its state, the indicator's and the preview's decorations and the drop. */
export function handlePlugin(
  context: FeatureContext,
  options: HandleOptions,
  deps: HandleDeps,
): Plugin<Shown> {
  const delay = options.delay ?? ((run: () => void, ms: number) => void setTimeout(run, ms))
  return new Plugin<Shown>({
    key: KEY,
    deps,
    delay,
    runtime: { index: null, drag: null, preview: false },
    state: {
      init: () => ({ target: null, preview: null }),
      // The previewed block is followed through a change, so the mark moves with it at once.
      apply: (tr, shown) => ({
        target: tr.docChanged ? null : shown.target,
        preview: follow(tr, shown.preview),
        ...tr.getMeta(KEY),
      }),
    },
    view: (view) => handleView(view, context, options),
    props: {
      decorations(state) {
        const { target, preview } = KEY.getState(state) as Shown
        const marks = indicator(state, target)
        if (preview !== null) {
          const { pos, node } = preview
          marks.push(
            Decoration.node(pos, pos + node.nodeSize, { class: 'belisama-block-targeted' }),
          )
        }
        return marks.length ? DecorationSet.create(state.doc, marks) : null
      },
      handleDOMEvents: {
        dragover(view, event) {
          if (ours(view)) indicate(view, view.editable ? dropTarget(view, coordsOf(event)) : null)
          return false
        },
        dragleave(view, event) {
          if (!view.dom.contains(event.relatedTarget as globalThis.Node | null)) {
            indicate(view, null)
          }
          return false
        },
      },
      // ProseMirror calls it before it clears `view.dragging` (prosemirror-view 1.44.0).
      handleDrop(view, event, _slice, moved) {
        if (!ours(view)) return false
        indicate(view, null)
        const boundary = dropBoundary(view, coordsOf(event))
        if (boundary !== null)
          (moved ? deps.move : deps.copy)(boundary)(view.state, view.dispatch, view)
        return true
      },
    },
  })
}

/** `startDrag` and `endDrag` for the view of an editor with the handle's plugin. */
export function dragController(view: EditorView): DragController {
  const spec = specOf(view.state) as Spec
  const { runtime, deps } = spec
  return {
    startDrag(event) {
      const { state } = view
      // The handle's index is refreshed on the next frame; a change clears it until then.
      const shown = runtime.index
      const index = shown !== null && shown < state.doc.childCount ? shown : deps.blockIndex(state)
      const node = state.doc.child(index)
      const dom = blockDOM(view, index)
      const transfer = event.dataTransfer
      const can = view.editable && dom && transfer && deps.movable(node)
      if (!can || !deps.select(index)(state, view.dispatch, view)) {
        event.preventDefault()
        return
      }
      const slice = new Slice(Fragment.from(node), 0, 0)
      const { dom: html, text } = view.serializeForClipboard(slice)
      transfer.clearData()
      transfer.setData('text/html', html.innerHTML)
      transfer.setData('text/plain', text)
      transfer.effectAllowed = 'copyMove'
      transfer.setDragImage(dom, 0, 0)
      const drag: Drag = { slice, move: true }
      runtime.drag = drag
      view.dragging = drag
    },
    endDrag() {
      const drag = runtime.drag
      indicate(view, null)
      // As ProseMirror does for a drag that starts in the editor: the drop may come after dragend.
      spec.delay(() => {
        if (drag && view.dragging === drag) view.dragging = null
        if (runtime.drag === drag) runtime.drag = null
      }, 50)
    },
    preview(on) {
      runtime.preview = on
      mark(view)
    },
  }
}
