// SPDX-License-Identifier: CECILL-C
// Assembles the editor: state, view, plugins, accessibility attributes and the public surface.

import { baseKeymap } from 'prosemirror-commands'
import { gapCursor } from 'prosemirror-gapcursor'
import { history } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import type { Node } from 'prosemirror-model'
import { type Command, EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { commands, keys, rules, setLink } from './commands.ts'
import { guardComposition, type Outcome } from './composition.ts'
import { type FigureInput, FigureView, insertFigure } from './figure.ts'
import { checkedDocument, documentFromJSON } from './json.ts'
import { parseMarkdown, serializeMarkdown } from './markdown.ts'
import { schema } from './schema.ts'

export type CommandName = keyof typeof commands

export type EditorOptions = {
  parent: HTMLElement
  /** Accessible name of the editable area, supplied by the application (localised). */
  label: string
  markdown?: string
  /** Accessible name of the alternative-text field of figures. */
  altLabel?: string
}

export function createEditor(options: EditorOptions) {
  // feature: a11y
  const altLabel = options.altLabel ?? 'Alternative text (required)'
  // feature: assembly
  const plugins = [rules, keymap(keys), keymap(baseKeymap), history(), gapCursor()]
  const stateFor = (doc?: Node) => EditorState.create({ schema, plugins, ...(doc ? { doc } : {}) })
  // feature: markdown
  const fromMarkdown = (markdown: string) => checkedDocument(schema, () => parseMarkdown(markdown))

  // feature: assembly
  const view = new EditorView(options.parent, {
    state: stateFor(options.markdown ? fromMarkdown(options.markdown) : undefined),
    // feature: a11y
    attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': options.label },
    // feature: figure
    nodeViews: { figure: (node, view, getPos) => new FigureView(node, view, getPos, altLabel) },
  })
  // feature: ime
  const guard = guardComposition(view)
  // feature: assembly
  const exec = (command: Command): Outcome =>
    guard.run(() => command(view.state, view.dispatch, view))
  const replace = (doc: Node): Outcome =>
    guard.run(() => {
      view.updateState(stateFor(doc))
      return true
    })

  return {
    view,
    // A copy: ProseMirror's `toJSON` shares the attribute objects of the live document.
    // feature: json
    getJSON: (): unknown => structuredClone(view.state.doc.toJSON()),
    setJSON: (json: unknown) => replace(documentFromJSON(schema, json)),
    // feature: markdown
    getMarkdown: () => serializeMarkdown(view.state.doc),
    setMarkdown: (markdown: string) => replace(fromMarkdown(markdown)),
    // feature: assembly
    run: (name: CommandName) => exec(commands[name]),
    setLink: (href: string) => exec(setLink(href)),
    insertFigure: (figure: FigureInput) => exec(insertFigure(figure)),
    select(from: number, to = from) {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    },
    destroy() {
      guard.destroy()
      view.destroy()
    },
  }
}

export type Editor = ReturnType<typeof createEditor>
