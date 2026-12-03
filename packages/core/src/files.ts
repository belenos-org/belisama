// SPDX-License-Identifier: CECILL-C
// The files entry, @belisama/core/files (ADR 0009, section 7): every drop or paste that carries
// files is taken; the accepted files go to the host's port, whose blocks are inserted, parsed
// through the schema, at a placeholder's top-level boundary mapped through every transaction, as
// one undo step through the composition guard. core never reads, fetches or stores a file.
import type { Node } from 'prosemirror-model'
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { coordsOf, dropBoundary, dropTarget, indicator, type Target } from './drop.ts'
import type { Feature, FeatureContext } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { fragmentFromJSON, type NodeJSON } from './json.ts'
import { runCommand } from './runner.ts'

/** What the port receives besides the files. */
export type FilesContext = {
  readonly source: 'drop' | 'paste'
  /** Aborted when the editor is destroyed or its document replaced (`setJSON`). */
  readonly signal: AbortSignal
}

export type FilesOptions = {
  /** MIME types or `type/*` patterns that reach the port; an empty list refuses every file. */
  readonly accept: readonly string[]
  /** The largest size in bytes that reaches the port; no limit by default. */
  readonly maxSize?: number
  /** Whether files win over the HTML that a paste or a drop also carries; `false` by default. */
  readonly preferFiles?: boolean
  /**
   * The host's port: uploads or reads the files and resolves to the blocks to insert, or to `[]`.
   * The blocks are untrusted: parsed through the schema, refused ones dropped and counted.
   */
  readonly onFiles: (files: readonly File[], context: FilesContext) => Promise<readonly NodeJSON[]>
}

/** A placeholder: its boundary, mapped; whether it replaces the empty paragraph after it. */
type Pending = { readonly id: number; readonly pos: number; readonly fill: boolean; n: number }
type Value = { readonly pending: readonly Pending[]; readonly target: Target }
type Meta = { add?: Pending; remove?: number; target?: Target }

const KEY = new PluginKey<Value>('belisama-files')

/** The top-level boundary at or after `pos`. */
function boundary(state: EditorState, pos: number): number {
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size))
  return $pos.depth === 0 ? $pos.pos : $pos.after(1)
}

const send = (view: EditorView, meta: Meta) =>
  view.dispatch(view.state.tr.setMeta(KEY, meta).setMeta('addToHistory', false))

/** Shows the drop indicator at `target`, or removes it, when it changes. */
function indicate(view: EditorView, target: Target): void {
  const now = KEY.getState(view.state)?.target
  if (view.isDestroyed || (now?.index === target?.index && now?.after === target?.after)) return
  send(view, { target })
}

/** Where pasted blocks go: after the selection's top-level block, or in place of an empty paragraph. */
function pasteBoundary(state: EditorState): { pos: number; fill: boolean } {
  const { doc, selection } = state
  const index = Math.min(selection.$from.index(0), doc.childCount - 1)
  const pos = doc.resolve(0).posAtIndex(index)
  const node = doc.child(index)
  const fill = node.type.name === 'paragraph' && node.content.size === 0
  return { pos: fill ? pos : pos + node.nodeSize, fill }
}

/** The answer's blocks that the schema and the validators accept, and the count of the others. */
function parse(state: EditorState, json: unknown): { nodes: Node[]; refused: number } {
  const nodes: Node[] = []
  let refused = 0
  for (const item of Array.isArray(json) ? json : []) {
    try {
      const node = fragmentFromJSON(state.schema, [item]).firstChild
      if (node?.isBlock) nodes.push(node)
      else refused++
    } catch {
      refused++
    }
  }
  return { nodes, refused }
}

function plugin(context: FeatureContext, options: FilesOptions): Plugin<Value> {
  const { strings, announce } = context
  const aborts = new Set<AbortController>()
  let next = 0
  const say = (...texts: string[]) => announce(texts.filter((text) => text !== '').join(' '))
  const refusedText = (count: number) => (count > 0 ? strings.filesRefused(count) : '')
  const accept = options.accept.map((type) => type.toLowerCase())
  const accepted = (file: File) => {
    const type = file.type.toLowerCase()
    const sized = options.maxSize === undefined || file.size <= options.maxSize
    return (
      sized && accept.some((a) => (a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : a === type))
    )
  }

  /** Inserts the answer (`null` when the port failed) at the placeholder `id`, or removes it. */
  function finish(view: EditorView, id: number, json: unknown, files: number): void {
    const { nodes, refused } =
      json === null ? { nodes: [], refused: files } : parse(view.state, json)
    /** The placeholder goes, and the refusal is announced; once. */
    const giveUp = () => {
      if (view.isDestroyed || !KEY.getState(view.state)?.pending.some((p) => p.id === id)) return
      send(view, { remove: id })
      say(refusedText(nodes.length + refused))
    }
    const insert: Command = (state, dispatch, current) => {
      const entry = KEY.getState(state)?.pending.find((p) => p.id === id)
      if (!entry) return false
      const at = boundary(state, entry.pos)
      const after = state.doc.nodeAt(at)
      const fill = entry.fill && after?.type.name === 'paragraph' && after.content.size === 0
      const index = state.doc.resolve(at).index(0)
      const fits = nodes.filter((node) => state.doc.canReplaceWith(index, index, node.type))
      // Nothing fits, or read-only since (a queued insertion): nothing is inserted.
      if (fits.length === 0 || current?.editable === false) {
        if (dispatch) giveUp()
        return false
      }
      if (dispatch) {
        const tr = state.tr.setMeta(KEY, { remove: id })
        dispatch(fill ? tr.replaceWith(at, at + (after?.nodeSize ?? 0), fits) : tr.insert(at, fits))
        say(strings.filesInserted(fits.length), refusedText(refused + nodes.length - fits.length))
      }
      return true
    }
    if (runCommand(view, 'insertFiles', insert) === 'refused') giveUp()
  }

  /** Takes the files of a drop or a paste, unless HTML wins; `false` lets ProseMirror have it. */
  function take(
    view: EditorView,
    event: Event,
    transfer: DataTransfer | null,
    source: FilesContext['source'],
  ) {
    const files = [...(transfer?.files ?? [])]
    if (files.length === 0 || (!options.preferFiles && transfer?.getData('text/html'))) return false
    event.preventDefault()
    const taken = view.editable ? files.filter(accepted) : []
    const refused = refusedText(files.length - taken.length)
    if (taken.length === 0) {
      say(refused)
      return true
    }
    const dropped = source === 'drop' ? dropBoundary(view, coordsOf(event as DragEvent)) : null
    const place =
      dropped === null
        ? pasteBoundary(view.state)
        : { pos: view.state.doc.resolve(0).posAtIndex(dropped), fill: false }
    const id = next++
    send(view, { add: { id, ...place, n: taken.length } })
    say(strings.filesPending(taken.length), refused)
    const abort = new AbortController()
    aborts.add(abort)
    const settle = (json: unknown) => {
      if (abort.signal.aborted) return
      aborts.delete(abort)
      finish(view, id, json, taken.length)
    }
    // Called at once; a port that throws is a failed one.
    new Promise((resolve) =>
      resolve(options.onFiles(taken, { source, signal: abort.signal })),
    ).then(settle, () => settle(null))
    return true
  }

  const fileDrag = (view: EditorView, event: DragEvent) =>
    !view.dragging &&
    event.dataTransfer?.types.includes('Files') === true &&
    (options.preferFiles || !event.dataTransfer.types.includes('text/html'))

  return new Plugin<Value>({
    key: KEY,
    state: {
      init: () => ({ pending: [], target: null }),
      apply(tr, value) {
        const meta: Meta | undefined = tr.getMeta(KEY)
        let pending = tr.docChanged
          ? value.pending.map((p) => ({ ...p, pos: tr.mapping.map(p.pos) }))
          : value.pending
        if (meta?.add) pending = [...pending, meta.add]
        if (meta?.remove !== undefined) pending = pending.filter((p) => p.id !== meta.remove)
        const target =
          meta && 'target' in meta ? (meta.target ?? null) : tr.docChanged ? null : value.target
        return { pending, target }
      },
    },
    // A new document (setJSON) or a destroyed editor: every pending answer is dropped.
    view: () => ({
      destroy() {
        for (const abort of aborts) abort.abort()
        aborts.clear()
      },
    }),
    props: {
      decorations(state) {
        const { pending, target } = KEY.getState(state) as Value
        if (pending.length === 0 && !target) return null
        const widgets = pending.map(({ id, pos, n }) =>
          Decoration.widget(
            boundary(state, pos),
            (view) => {
              const div = view.dom.ownerDocument.createElement('div')
              div.className = 'belisama-files-pending'
              div.textContent = strings.filesPending(n)
              return div
            },
            { key: `files:${id}` },
          ),
        )
        return DecorationSet.create(state.doc, [...indicator(state, target), ...widgets])
      },
      handleDOMEvents: {
        dragover(view, event) {
          if (!fileDrag(view, event)) return false
          event.preventDefault()
          indicate(view, view.editable ? dropTarget(view, coordsOf(event)) : null)
          return true
        },
        dragleave(view, event) {
          if (!view.dom.contains(event.relatedTarget as globalThis.Node | null))
            indicate(view, null)
          return false
        },
        drop(view, event) {
          if (view.dragging) return false // an internal move is the editor's own
          indicate(view, null)
          return take(view, event, event.dataTransfer, 'drop')
        },
        paste: (view, event) => take(view, event, event.clipboardData, 'paste'),
      },
    },
  })
}

/**
 * The files feature for `createEditor({ features })`: hands the files dropped or pasted on the
 * editor to `onFiles` and inserts the blocks it resolves to. Throws a `ConfigurationError`
 * without `accept` or `onFiles`.
 */
export function filesFeature(options: FilesOptions): Feature {
  if (!Array.isArray(options?.accept) || typeof options.onFiles !== 'function') {
    throw new ConfigurationError('filesFeature: give accept (a list of types) and onFiles')
  }
  return { name: 'files', plugins: (context) => [plugin(context, options)] }
}
