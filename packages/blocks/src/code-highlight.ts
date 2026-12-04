// SPDX-License-Identifier: CECILL-C
// Highlighting is the host's (ADR 0010, section 3): its highlighter's spans become inline
// decorations, recomputed for the code blocks a transaction changed and never during a composition.
import type { Feature } from '@belisama/core'
import type { Node } from 'prosemirror-model'
import { type Command, Plugin, PluginKey, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'

/** A span of a code block's text, `from` and `to` relative to it, and the classes to give it. */
export type HighlightSpan = {
  readonly from: number
  readonly to: number
  readonly className: string
}

/** The host's highlighter: synchronous, given a code block's text and language. */
export type Highlighter = (text: string, language: string) => ReadonlyArray<HighlightSpan>

type Highlights = {
  readonly set: DecorationSet
  /** Ranges, as `from, to` pairs, whose code blocks wait for the end of a composition. */
  readonly dirty: readonly number[]
}

const KEY = new PluginKey<Highlights>('belisama-code-highlight')
const CLASSES = /^[A-Za-z0-9_-]+( [A-Za-z0-9_-]+)*$/

/** The decorations of the code block `node` at `pos`; none when the highlighter fails. */
function decorate(highlighter: Highlighter, node: Node, pos: number): Decoration[] {
  const text = node.textContent
  const clamp = (offset: number) => Math.min(Math.max(Math.trunc(offset), 0), text.length)
  const out: Decoration[] = []
  try {
    const spans: unknown = highlighter(text, String(node.attrs.language))
    if (!Array.isArray(spans)) return []
    for (const { from, to, className } of spans as HighlightSpan[]) {
      if (typeof className !== 'string' || !CLASSES.test(className)) continue
      const [start, end] = [clamp(from), clamp(to)]
      if (end > start)
        out.push(Decoration.inline(pos + 1 + start, pos + 1 + end, { class: className }))
    }
  } catch {
    return []
  }
  return out
}

/** The ranges a transaction changed, in its new document, as `from, to` pairs. */
function changed(tr: Transaction): number[] {
  const ranges: number[] = []
  tr.mapping.maps.forEach((map, index) => {
    const rest = tr.mapping.slice(index + 1)
    map.forEach((_from, _to, from, to) => {
      ranges.push(rest.map(from, -1), rest.map(to, 1))
    })
  })
  return ranges
}

/** `set` with the code blocks touching `ranges` highlighted again. */
function recompute(
  highlighter: Highlighter,
  doc: Node,
  set: DecorationSet,
  ranges: readonly number[],
) {
  const done = new Set<number>()
  for (let index = 0; index < ranges.length; index += 2) {
    doc.nodesBetween(ranges[index] ?? 0, ranges[index + 1] ?? 0, (node, pos) => {
      if (node.type.name !== 'code_block') return true
      if (!done.has(pos)) {
        done.add(pos)
        const old = set.find(pos + 1, pos + node.nodeSize - 1)
        set = set.remove(old).add(doc, decorate(highlighter, node, pos))
      }
      return false
    })
  }
  return set
}

/** Highlights every code block again: for a host whose grammars load later. No undo step. */
const refreshHighlight: Command = (state, dispatch) => {
  dispatch?.(state.tr.setMeta(KEY, 'all').setMeta('addToHistory', false))
  return true
}

/**
 * The feature that highlights code blocks with the host's `highlighter`, for
 * `createEditor({ features })`. Command `refreshHighlight`.
 */
export function codeHighlight(highlighter: Highlighter): Feature {
  return {
    name: 'codeHighlight',
    commands: { refreshHighlight: () => refreshHighlight },
    plugins: () => {
      let editor: EditorView | undefined
      const plugin: Plugin<Highlights> = new Plugin<Highlights>({
        key: KEY,
        state: {
          init: (_, { doc }) => ({
            set: recompute(highlighter, doc, DecorationSet.empty, [0, doc.content.size]),
            dirty: [],
          }),
          apply(tr, { set, dirty }) {
            if (!tr.docChanged && dirty.length === 0 && !tr.getMeta(KEY)) return { set, dirty }
            const ranges = dirty.map((pos, index) => tr.mapping.map(pos, index % 2 ? 1 : -1))
            ranges.push(...changed(tr))
            if (tr.getMeta(KEY) === 'all') ranges.push(0, tr.doc.content.size)
            const mapped = set.map(tr.mapping, tr.doc)
            if (editor?.composing) return { set: mapped, dirty: ranges }
            return { set: recompute(highlighter, tr.doc, mapped, ranges), dirty: [] }
          },
        },
        props: { decorations: (state) => KEY.getState(state)?.set },
        view(view) {
          editor = view
          // After prosemirror-view has read the composed text (its own microtask comes first).
          const end = () =>
            queueMicrotask(() => {
              if (view.isDestroyed || view.composing) return
              if (KEY.getState(view.state)?.dirty.length) {
                view.dispatch(view.state.tr.setMeta(KEY, 'flush').setMeta('addToHistory', false))
              }
            })
          view.dom.addEventListener('compositionend', end)
          return { destroy: () => view.dom.removeEventListener('compositionend', end) }
        },
      })
      return [plugin]
    },
  }
}
