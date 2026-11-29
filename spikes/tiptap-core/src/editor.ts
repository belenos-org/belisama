// SPDX-License-Identifier: CECILL-C
// Assembles the editor: Tiptap's Editor with the extensions of the set, accessibility attributes
// and the same public surface as the ProseMirror variant.
import { type ChainedCommands, type JSONContent, Editor as TiptapEditor } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import { guardComposition, type Outcome } from './composition.ts'
import { extensions } from './extensions.ts'
import type { FigureInput } from './figure.ts'
import { checkedJSON } from './json.ts'

// feature: structure
const commands = {
  // feature: inline
  bold: (c: ChainedCommands) => c.toggleBold(),
  italic: (c: ChainedCommands) => c.toggleItalic(),
  // feature: structure
  paragraph: (c: ChainedCommands) => c.setParagraph(),
  heading1: (c: ChainedCommands) => c.toggleHeading({ level: 1 }),
  heading2: (c: ChainedCommands) => c.toggleHeading({ level: 2 }),
  heading3: (c: ChainedCommands) => c.toggleHeading({ level: 3 }),
  bulletList: (c: ChainedCommands) => c.toggleBulletList(),
  orderedList: (c: ChainedCommands) => c.toggleOrderedList(),
  blockquote: (c: ChainedCommands) => c.toggleBlockquote(),
  // feature: history
  undo: (c: ChainedCommands) => c.undo(),
  redo: (c: ChainedCommands) => c.redo(),
}

// feature: assembly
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
  const editor: TiptapEditor = new TiptapEditor({
    element: options.parent,
    extensions: extensions(options.altLabel ?? 'Alternative text (required)'),
    injectCSS: false,
    // feature: a11y
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': options.label },
    },
  })
  // feature: assembly
  const { view } = editor
  // feature: markdown
  const fromMarkdown = (markdown: string) =>
    checkedJSON(editor.schema, () => editor.markdown?.parse(markdown))
  // feature: json
  // A new state rather than `setContent`, so that loading a document is not an undoable step.
  const load = (json: JSONContent) => {
    const doc = editor.schema.nodeFromJSON(json)
    view.updateState(EditorState.create({ doc, plugins: editor.state.plugins }))
    return true
  }
  // feature: assembly
  if (options.markdown) load(fromMarkdown(options.markdown))
  // feature: ime
  const guard = guardComposition(view)
  // feature: assembly
  const exec = (command: (c: ChainedCommands) => ChainedCommands): Outcome =>
    guard.run(() => command(editor.chain()).run())
  const replace = (json: JSONContent): Outcome => guard.run(() => load(json))

  return {
    view,
    // A copy: ProseMirror's `toJSON` shares the attribute objects of the live document.
    // feature: json
    getJSON: (): unknown => structuredClone(editor.getJSON()),
    setJSON: (json: unknown) => replace(checkedJSON(editor.schema, () => json)),
    // feature: markdown
    getMarkdown: () => editor.getMarkdown(),
    setMarkdown: (markdown: string) => replace(fromMarkdown(markdown)),
    // feature: assembly
    run: (name: CommandName) => exec(commands[name]),
    setLink: (href: string) => exec((c) => c.setLink({ href })),
    insertFigure: (figure: FigureInput) => exec((c) => c.insertFigure(figure)),
    select(from: number, to = from) {
      editor.commands.setTextSelection({ from, to })
    },
    destroy() {
      guard.destroy()
      editor.destroy()
    },
  }
}

export type Editor = ReturnType<typeof createEditor>
