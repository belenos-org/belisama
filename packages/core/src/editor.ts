// SPDX-License-Identifier: CECILL-C
// Assembles the editor: state, view, the editable area's accessibility and the public surface.
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { ConfigurationError } from './errors.ts'
import { documentFromJSON, documentToJSON, type NodeJSON } from './json.ts'
import { schema } from './schema.ts'
import { defaultStrings, type Strings } from './strings.ts'

/** What a programmatic change did: applied, waiting for a composition to end, or refused. */
export type Outcome = 'done' | 'queued' | 'refused'

export type EditorOptions = {
  /** The element that receives the editable area. */
  mount: HTMLElement
  /** Canonical JSON to start from; one empty paragraph when absent. */
  content?: unknown
  /** User-facing texts; English defaults for the missing ones. */
  strings?: Partial<Strings>
  /** Prefix of every id the editor creates; defaults to the mount element's `id`. */
  idPrefix?: string
  /** Called after each transaction that changes the document (not after `setJSON`). */
  onChange?: (editor: Editor) => void
}

export type Editor = {
  /** The ProseMirror view, for advanced hosts. */
  readonly view: EditorView
  readonly idPrefix: string
  /** A deep copy of the document as canonical JSON. */
  getJSON(): NodeJSON
  /** Replaces the document; not an undoable step. Throws a `DocumentError` for invalid input. */
  setJSON(json: unknown): Outcome
  /** Removes everything the editor added to the mount element. */
  destroy(): void
}

export function createEditor(options: EditorOptions): Editor {
  const idPrefix = options.idPrefix ?? options.mount.id
  if (idPrefix === '') {
    throw new ConfigurationError('give the mount element an id, or pass the idPrefix option')
  }
  const strings: Strings = { ...defaultStrings, ...options.strings }
  const stateFor = (doc?: Node) => EditorState.create({ schema, ...(doc ? { doc } : {}) })
  const initial = stateFor(
    options.content === undefined ? undefined : documentFromJSON(schema, options.content),
  )

  const view: EditorView = new EditorView(options.mount, {
    state: initial,
    attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': strings.editorLabel },
    dispatchTransaction(transaction) {
      view.updateState(view.state.apply(transaction))
      if (transaction.docChanged) options.onChange?.(editor)
    },
  })

  const editor: Editor = {
    view,
    idPrefix,
    getJSON: () => documentToJSON(view.state.doc),
    setJSON(json) {
      view.updateState(stateFor(documentFromJSON(schema, json)))
      return 'done'
    },
    destroy: () => view.destroy(),
  }
  return editor
}
