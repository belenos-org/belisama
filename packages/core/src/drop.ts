// SPDX-License-Identifier: CECILL-C
// Where a drop goes (ADR 0009, sections 5 and 7): the top-level boundary under the pointer and
// the drop indicator's decoration, shared by the block handle and the files entry.
import type { EditorState } from 'prosemirror-state'
import { Decoration, type EditorView } from 'prosemirror-view'

export type Coords = { readonly left: number; readonly top: number }
/** The block next to the boundary of a drop, and its side; `null` when no drag is over it. */
export type Target = { readonly index: number; readonly after: boolean } | null

export const posAt = (state: EditorState, index: number) => state.doc.resolve(0).posAtIndex(index)
export const coordsOf = (event: MouseEvent): Coords => ({
  left: event.clientX,
  top: event.clientY,
})

export function blockDOM(view: EditorView, index: number): HTMLElement | null {
  const dom = view.nodeDOM(posAt(view.state, index))
  return dom?.nodeType === 1 ? (dom as HTMLElement) : null
}

/** The top-level block under `coords` (by `posAtCoords`) and the half of it they are in. */
export function dropTarget(view: EditorView, coords: Coords): Target {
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

/** The drop indicator at `target`: a class on the block beside the boundary. */
export function indicator(state: EditorState, target: Target): Decoration[] {
  if (!target || target.index >= state.doc.childCount) return []
  const from = posAt(state, target.index)
  const to = from + state.doc.child(target.index).nodeSize
  const name = target.after ? 'belisama-drop-after' : 'belisama-drop-before'
  return [Decoration.node(from, to, { class: name })]
}
