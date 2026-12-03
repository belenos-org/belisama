// SPDX-License-Identifier: CECILL-C
// The block handle of @belisama/core/block-actions (ADR 0009, section 5): the headless state of a
// host's handle, the drag it starts, the drop boundary, the drop indicator and the drop, which
// moves or copies the block through the block commands. Nothing is written in the host's DOM.
import { Fragment, type Node, Slice } from 'prosemirror-model'
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import type { FeatureContext } from './editor.ts'
import type { SelectionRect } from './selection-info.ts'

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
}

/** What the block commands give the handle. */
export type HandleDeps = {
  readonly blockIndex: (state: EditorState) => number
  readonly movable: (node: Node) => boolean
  readonly select: (index: number) => Command
  readonly move: (boundary: number) => Command
  readonly copy: (boundary: number) => Command
}

type Coords = { readonly left: number; readonly top: number }
/** The block next to the boundary of a drop, and its side; `null` when no drag is over it. */
type Target = { readonly index: number; readonly after: boolean } | null
type Drag = { readonly slice: Slice; readonly move: boolean }
type Spec = {
  readonly deps: HandleDeps
  readonly delay: (run: () => void, ms: number) => void
  /** The handle's block when there is a state; the drag that `startDrag` started. */
  readonly runtime: { index: number | null; drag: Drag | null }
}

const KEY = new PluginKey<Target>('belisama-block-handle')
const specOf = (state: EditorState) => KEY.get(state)?.spec as Spec | undefined
const posAt = (state: EditorState, index: number) => state.doc.resolve(0).posAtIndex(index)

function blockDOM(view: EditorView, index: number): HTMLElement | null {
  const dom = view.nodeDOM(posAt(view.state, index))
  return dom?.nodeType === 1 ? (dom as HTMLElement) : null
}
function rectOf(element: Element): SelectionRect {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
  return { left, top, right, bottom, width, height }
}

/** The top-level block under `coords` (by `posAtCoords`) and the half of it they are in. */
function dropTarget(view: EditorView, coords: Coords): Target {
  const found = view.posAtCoords(coords)
  const { doc } = view.state
  if (!found) return null
  const at = doc.resolve(found.inside >= 0 ? found.inside : found.pos)
  const index = Math.min(at.index(0), doc.childCount - 1)
  const dom = blockDOM(view, index)
  if (!dom) return null
  const { top, height } = dom.getBoundingClientRect()
  return { index, after: coords.top >= top + height / 2 }
}

/**
 * The boundary where a block dropped at `coords` goes: before the top-level block there when
 * `coords` are in its upper half, after it otherwise; `null` outside the document.
 */
export function dropBoundary(view: EditorView, coords: Coords): number | null {
  const target = dropTarget(view, coords)
  return target && target.index + (target.after ? 1 : 0)
}

/** Shows the indicator at `target`, or removes it; view state, not an undo step. */
function indicate(view: EditorView, target: Target): void {
  const now = KEY.getState(view.state)
  if (view.isDestroyed || (now?.index === target?.index && now?.after === target?.after)) return
  view.dispatch(view.state.tr.setMeta(KEY, target).setMeta('addToHistory', false))
}
/** Whether the view's drag is the one the handle started. */
const ours = (view: EditorView) => {
  const drag = specOf(view.state)?.runtime.drag
  return drag != null && view.dragging === drag
}
const coordsOf = (event: MouseEvent): Coords => ({ left: event.clientX, top: event.clientY })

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
      'aria-expanded': 'false',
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
    report(stateOf(view, context, deps, index))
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
  later()
  return {
    update: later,
    destroy() {
      destroyed = true
      doc.removeEventListener('pointermove', move, passive)
      doc.removeEventListener('scroll', later, passive)
      win?.removeEventListener('resize', later, passive)
      if (last !== undefined) report(null)
    },
  }
}

/** The handle's plugin: its state, the indicator's decoration and the drop. */
export function handlePlugin(
  context: FeatureContext,
  options: HandleOptions,
  deps: HandleDeps,
): Plugin<Target> {
  const delay = options.delay ?? ((run: () => void, ms: number) => void setTimeout(run, ms))
  return new Plugin<Target>({
    key: KEY,
    deps,
    delay,
    runtime: { index: null, drag: null },
    state: {
      init: () => null,
      apply: (tr, target) => {
        const meta: Target | undefined = tr.getMeta(KEY)
        return meta !== undefined ? meta : tr.docChanged ? null : target
      },
    },
    view: (view) => handleView(view, context, options),
    props: {
      decorations(state) {
        const target = KEY.getState(state)
        if (!target) return null
        const from = posAt(state, target.index)
        const to = from + state.doc.child(target.index).nodeSize
        const name = target.after ? 'belisama-drop-after' : 'belisama-drop-before'
        return DecorationSet.create(state.doc, [Decoration.node(from, to, { class: name })])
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
      const index = runtime.index ?? deps.blockIndex(state)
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
  }
}
