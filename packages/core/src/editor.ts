// SPDX-License-Identifier: CECILL-C
// Assembles the editor: state, view, the editable area's accessibility and the public surface.
import type { Node } from 'prosemirror-model'
import { type Command, EditorState } from 'prosemirror-state'
import { EditorView, type NodeViewConstructor } from 'prosemirror-view'
import { guardComposition, type Outcome } from './composition.ts'
import type { Definition, NodeViewFactory } from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { documentFromJSON, documentToJSON, type NodeJSON } from './json.ts'
import { pluginsOf } from './plugins.ts'
import { register } from './registry.ts'
import { defaultStrings, type Strings } from './strings.ts'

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
  /** Called with the final outcome of each change that was queued during a composition. */
  onSettled?: (settled: { name: string; outcome: Outcome }) => void
  /** Node and mark definitions to add after the built-ins, in this order. */
  extensions?: readonly Definition[]
  /** Allowed heading levels: strictly increasing whole numbers from 1 to 6; default `[1, 2, 3]`. */
  headingLevels?: readonly number[]
  /** Schemes that links may use besides http, https and mailto, for example `['tel']`. */
  linkProtocols?: readonly string[]
  /** Node views that replace the definitions' own, by node name. */
  nodeViews?: Readonly<Record<string, NodeViewFactory>>
}

export type Editor = {
  /** The ProseMirror view, for advanced hosts. */
  readonly view: EditorView
  readonly idPrefix: string
  /** A deep copy of the document as canonical JSON. */
  getJSON(): NodeJSON
  /** Replaces the document; not an undoable step. Throws a `DocumentError` for invalid input. */
  setJSON(json: unknown): Outcome
  /**
   * Runs a definition's command with `args`. Refused at once when it does not apply now; queued
   * during a composition. Throws a `ConfigurationError` for an unknown command.
   */
  run(name: string, ...args: unknown[]): Outcome
  /** Removes everything the editor added to the mount element. */
  destroy(): void
}

export function createEditor(options: EditorOptions): Editor {
  const idPrefix = options.idPrefix ?? options.mount.id
  if (idPrefix === '') {
    throw new ConfigurationError('give the mount element an id, or pass the idPrefix option')
  }
  const strings: Readonly<Strings> = Object.freeze({ ...defaultStrings, ...options.strings })
  const { schema, commands, nodeViews, definitions } = register(
    options.extensions ?? [],
    options.nodeViews,
    {
      ...(options.headingLevels && { headingLevels: options.headingLevels }),
      ...(options.linkProtocols && { linkProtocols: options.linkProtocols }),
    },
  )
  const plugins = pluginsOf(schema, definitions)
  const stateFor = (doc?: Node) => EditorState.create({ schema, plugins, ...(doc ? { doc } : {}) })
  const initial = stateFor(
    options.content === undefined ? undefined : documentFromJSON(schema, options.content),
  )

  const view: EditorView = new EditorView(options.mount, {
    state: initial,
    nodeViews: Object.fromEntries(
      Object.entries(nodeViews).map(([name, factory]): [string, NodeViewConstructor] => [
        name,
        (node, view, getPos) => factory({ node, getPos: () => getPos(), view, strings, idPrefix }),
      ]),
    ),
    attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': strings.editorLabel },
    dispatchTransaction(transaction) {
      view.updateState(view.state.apply(transaction))
      if (transaction.docChanged) options.onChange?.(editor)
    },
  })

  const guard = guardComposition(view, options.onSettled)

  const editor: Editor = {
    view,
    idPrefix,
    run(name, ...args) {
      const factory = commands.get(name) as ((...args: unknown[]) => Command) | undefined
      if (!factory) throw new ConfigurationError(`no command is named ${JSON.stringify(name)}`)
      const command = factory(...args)
      if (!command(view.state, undefined, view)) return 'refused' // checked again when a queued change runs
      return guard.run(name, () => command(view.state, view.dispatch, view))
    },
    getJSON: () => documentToJSON(view.state.doc),
    setJSON(json) {
      const doc = documentFromJSON(schema, json) // invalid input is refused at once
      return guard.run('setJSON', () => {
        view.updateState(stateFor(doc))
        return true
      })
    },
    destroy() {
      guard.destroy()
      view.destroy()
    },
  }
  return editor
}
