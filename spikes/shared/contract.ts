// SPDX-License-Identifier: CECILL-C
// The surface that both spike variants expose, so that one behavioural suite runs against both.
// Each variant declares the same shape on its own; the test files check it structurally.

/** Commands of the spike's feature set, run by name. */
export type CommandName =
  | 'bold'
  | 'italic'
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'undo'
  | 'redo'

/** `queued`: a composition is in progress; the change runs after `compositionend`. */
export type Outcome = 'done' | 'queued' | 'refused'

export type FigureInput = { src: string; alt: string; caption?: string }

export type EditorOptions = {
  parent: HTMLElement
  /** Accessible name of the editable area. */
  label: string
  markdown?: string
}

/** The few ProseMirror node members the suite reads (structural, so both variants fit). */
export type NodeLike = {
  readonly isText: boolean
  readonly text?: string | null | undefined
  readonly textContent: string
  descendants(f: (node: NodeLike, pos: number) => boolean | undefined): void
}

/** The few ProseMirror view members the suite uses (structural, so both variants fit). */
export type ViewLike = {
  readonly dom: Element
  readonly composing: boolean
  readonly state: { readonly doc: NodeLike; readonly selection: { from: number; to: number } }
  dispatch(tr: never): void
  pasteHTML(html: string): boolean
  someProp(name: 'handleTextInput', f: (handler: TextInputHandler) => unknown): unknown
}

// biome-ignore lint/suspicious/noExplicitAny: matches ProseMirror's handleTextInput signature.
type TextInputHandler = (view: any, from: number, to: number, text: string, deflt: any) => unknown

export type SpikeEditor = {
  readonly view: ViewLike
  getJSON(): unknown
  /** Throws an `InvalidDocumentError` for a document that the schema or validators refuse. */
  setJSON(json: unknown): Outcome
  getMarkdown(): string
  setMarkdown(markdown: string): Outcome
  run(command: CommandName): Outcome
  setLink(href: string): Outcome
  insertFigure(figure: FigureInput): Outcome
  select(from: number, to?: number): void
  destroy(): void
}

export type CreateEditor = (options: EditorOptions) => SpikeEditor
