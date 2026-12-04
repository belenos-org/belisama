// SPDX-License-Identifier: CECILL-C
// The extension API (ADR 0003, section 3): node and mark definitions, the frozen values from which
// every schema of core is built, built-ins included.
import type { InputRule } from 'prosemirror-inputrules'
import type {
  Mark,
  MarkSpec,
  MarkType,
  Node,
  NodeSpec,
  NodeType,
  ResolvedPos,
  Schema,
} from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { type Command, NodeSelection, Selection, type Transaction } from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import type { Outcome } from './composition.ts'
import type { Strings } from './strings.ts'

/** The attributes a validator receives: the node's or mark's, defaults included. */
export type Attrs = Readonly<Record<string, unknown>>

/** Returns `null` when the attributes are valid, else a short reason. */
export type Validator = (attrs: Attrs) => string | null

/**
 * What a custom node writer may use of prosemirror-markdown's serializer state (ADR 0010, section
 * 5), so that an entry that may not import prosemirror-markdown can still write: `out` is the
 * Markdown written so far, which a writer may read back and shorten after `renderInline`.
 */
export type MarkdownWriterState = {
  out: string
  write(content?: string): void
  ensureNewLine(): void
  closeBlock(node: Node): void
  renderInline(parent: Node, fromBlockStart?: boolean): void
}

/**
 * A mapping onto tokens that CommonMark already produces. `parse` maps token names to
 * prosemirror-markdown parse specifications and `serialize` is its node writer, called with a
 * `MarkdownWriterState`, or its mark writer. They are typed loosely so that the main entry needs
 * no Markdown type; the Markdown entry reads them with prosemirror-markdown's types.
 */
export type CustomMarkdown = {
  readonly parse: Readonly<Record<string, unknown>>
  readonly serialize:
    | ((state: MarkdownWriterState, node: Node, parent: Node, index: number) => void)
    | object
  /**
   * Rewrites markdown-it's block tokens before they are parsed, for example to turn a paragraph
   * holding one image into the tokens of a figure (ADR 0004, section 4). Rewrites run in
   * registration order, before core's own; tokens may be plain objects.
   */
  readonly rewrite?: (tokens: unknown[], context: { readonly schema: Schema }) => unknown[]
  /**
   * GFM rules that markdown-it should run for this editor's codec, which then has its own
   * tokenizer (ADR 0010, section 5); raw HTML stays off.
   */
  readonly enable?: readonly ('table' | 'strikethrough')[]
}

/** The node and mark names of prosemirror-markdown's default CommonMark mapping. */
export const COMMONMARK_NAMES = [
  'paragraph',
  'heading',
  'blockquote',
  'bullet_list',
  'ordered_list',
  'list_item',
  'horizontal_rule',
  'hard_break',
  'em',
  'strong',
  'link',
  'code',
] as const

/**
 * How a definition maps to Markdown (ADR 0003, section 4): `'fenced'` for a block node, a
 * documented loss for a mark or an inline node, one of prosemirror-markdown's default CommonMark
 * mappings by name, or a custom mapping.
 */
export type MarkdownMapping =
  | 'fenced'
  | { readonly loss: 'text' }
  | { readonly commonmark: (typeof COMMONMARK_NAMES)[number] }
  | CustomMarkdown

/** Makes a ProseMirror command from the arguments given to `editor.run`. */
export type CommandFactory = (...args: never[]) => Command

/** What a node view receives: plain DOM, no framework. */
export type NodeViewContext = {
  readonly node: Node
  /** The node's position in the document, or `undefined` once it is gone. */
  readonly getPos: () => number | undefined
  readonly view: EditorView
  readonly strings: Readonly<Strings>
  /** The editor's id prefix, for the ids the view creates. */
  readonly idPrefix: string
  /** Runs a command through the composition guard, as `runCommand(view, name, command)`. */
  readonly run: (name: string, command: Command) => Outcome
}

/** Creates the DOM of a node; a host or an adapter may replace it by node name. */
export type NodeViewFactory = (context: NodeViewContext) => NodeView

type Common = {
  /** Letters, digits and underscores, starting with a letter; unique in the editor. */
  readonly name: string
  /** Mandatory (FR-M4). */
  readonly markdown: MarkdownMapping
  readonly validate?: Validator
  /** Commands that `editor.run(name, ...args)` runs; names are unique in the editor. */
  readonly commands?: Readonly<Record<string, CommandFactory>>
  /**
   * Key bindings in prosemirror-keymap's notation (`Mod-b`, `Shift-Enter`). When several
   * definitions bind a key, their commands are tried in registration order.
   */
  readonly keymap?: Readonly<Record<string, Command>>
}

/** A node type. `spec.toDOM` must return the array form, without style, handler or namespace. */
/**
 * An entry of the slash menu (ADR 0003, section 3). `id` is unique in the editor and becomes part
 * of a DOM id; `label` is a literal or is read from the strings port; `keywords` also match the
 * query; `icon` is an id that the renderer interprets; `command` runs once `/query` is removed.
 * `when`, if given, tells on the state where the menu opens whether the entry is listed; an entry
 * without it is listed except where nothing up to the caret's nearest isolating ancestor can take
 * one more block, such as a table cell that holds one paragraph (ADR 0010, section 2).
 */
export type SlashEntry = {
  readonly id: string
  readonly label: string | ((strings: Readonly<Strings>) => string)
  readonly keywords?: readonly string[]
  readonly icon?: string
  readonly command: Command
  readonly when?: (state: EditorState) => boolean
}

export type NodeDefinition = Common & {
  readonly kind: 'node'
  readonly spec: NodeSpec
  readonly nodeView?: NodeViewFactory
  /** Input rules, made from the node type of the editor's schema. */
  readonly inputRules?: (type: NodeType) => readonly InputRule[]
  /** Entries of the slash menu, in this order. */
  readonly slash?: readonly SlashEntry[]
  /**
   * Node attributes that hold a URL (ADR 0004, section 2), checked on every path: `'image'` for a
   * resource the node shows, by the image check (only such a definition may write `src`, on
   * `img`); `'link'` for a link target, by the link check, or `null` for none.
   */
  readonly resources?: Readonly<Record<string, 'image' | 'link'>>
  /**
   * Checks the whole node, content included, wherever its attributes are validated (ADR 0010,
   * section 2): `false` or a throw refuses it, and paste and imports keep its text.
   */
  readonly check?: (node: Node) => boolean
}

/** A mark type, with the same `toDOM` restriction as a node. */
export type MarkDefinition = Common & {
  readonly kind: 'mark'
  readonly spec: MarkSpec
  /** Input rules, made from the mark type of the editor's schema. */
  readonly inputRules?: (type: MarkType) => readonly InputRule[]
}

export type Definition = NodeDefinition | MarkDefinition

/** Freezes plain objects and arrays, deeply; functions and class instances are left as they are. */
function deepFreeze<T>(value: T): T {
  if (
    Array.isArray(value) ||
    (typeof value === 'object' &&
      value !== null &&
      Object.getPrototypeOf(value) === Object.prototype)
  ) {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

/** Defines a node type, frozen deeply; the definition is checked when an editor registers it. */
export function defineNode(definition: Omit<NodeDefinition, 'kind'>): NodeDefinition {
  return deepFreeze({ ...definition, kind: 'node' as const })
}

/** Defines a mark type, frozen deeply; the definition is checked when an editor registers it. */
export function defineMark(definition: Omit<MarkDefinition, 'kind'>): MarkDefinition {
  return deepFreeze({ ...definition, kind: 'mark' as const })
}

/** What the registry attaches to each node or mark spec it builds. */
export type Meta = {
  readonly markdown: MarkdownMapping
  readonly validate: Validator | undefined
  readonly check?: ((node: Node) => boolean) | undefined
  /** Renders the node or mark and checks the output; throws a configuration error naming the type. */
  readonly checkRender: (subject: Node | Mark) => void
}

export const META = Symbol('belisama.definition')

export const metaOf = (spec: NodeSpec | MarkSpec): Meta | undefined =>
  (spec as { [META]?: Meta })[META]

/**
 * The first reason why `node` or one of its marks fails its validator, named; else `null`. A
 * validator that throws counts as a failure. A refused render throws a configuration error.
 */
export function refusalOf(node: Node): string | null {
  for (const subject of [node, ...node.marks]) {
    const reason = ownRefusal(subject)
    if (reason !== null) return reason
  }
  return null
}

/** Why this node or mark alone fails its validator, named; else `null`. Its marks are not checked. */
export function ownRefusal(subject: Node | Mark): string | null {
  const meta = metaOf(subject.type.spec)
  let reason: string | null
  try {
    reason = meta?.validate?.(subject.attrs) ?? null
    if (reason === null && 'content' in subject && meta?.check?.(subject) === false) {
      reason = 'the node fails its check'
    }
  } catch (error) {
    reason = `the validator failed: ${(error as Error).message}`
  }
  if (reason !== null) return `${subject.type.name}: ${reason}`
  // Only valid attributes reach the render check, whose refusal is a defect of the definition.
  meta?.checkRender(subject)
  return null
}

/**
 * Why `setJSON` would refuse `node`: its content breaks the schema, or it or a node inside it
 * fails a resource check or a validator. `null` when it is valid (ADR 0004, section 3).
 */
export function nodeRefusal(node: Node): string | null {
  try {
    node.check()
  } catch (error) {
    return `${node.type.name}: ${(error as Error).message}`
  }
  return refusalIn(node)
}

/** The first refusal of `node` or of a node inside it; else `null`. */
export function refusalIn(node: Node): string | null {
  let reason = refusalOf(node)
  node.descendants((child) => {
    reason ??= refusalOf(child)
    return reason === null
  })
  return reason
}

/** A command that inserts a `name` node with `attrs` at the selection, refused if they are invalid. */
export function insertNode(name: string, attrs?: Attrs): Command {
  return insertBlock((schema) => {
    try {
      // An object, never null: given null, ProseMirror fills a required attribute with null.
      return schema.nodes[name]?.createAndFill(attrs ?? {}) ?? null
    } catch {
      return null // an attribute without default is missing
    }
  })
}

/**
 * A command that inserts the node `build` makes from the schema at the selection, refused when it
 * makes none or `nodeRefusal` refuses it. From inside an isolating textblock such as a caption,
 * the node goes after it, or after the nearest ancestor that can be followed by it (ADR 0004,
 * sections 3 and 5). The caret goes after the node, or `inside` it, in its first text position.
 */
export function insertBlock(
  build: (schema: Schema) => Node | null,
  caret: 'after' | 'inside' = 'after',
): Command {
  return (state, dispatch) => {
    const node = build(state.schema)
    if (!node || nodeRefusal(node) !== null) return false
    const { selection } = state
    let tr: Transaction | undefined
    let pos = -1
    if (selection instanceof NodeSelection) {
      // After the selected node, never in its place: a picker may answer once a node is selected.
      const $end = state.doc.resolve(selection.to)
      const index = $end.index()
      pos = $end.parent.canReplaceWith(index, index, node.type)
        ? $end.pos
        : positionAfter($end, $end.depth - 1, node)
    } else {
      const outer = isolatingSplit(selection.$from, node)
      if (outer === null) {
        tr = state.tr.replaceSelectionWith(node)
        tr.doc.descendants((child, at) => {
          if (child === node) pos = at
          return pos < 0
        })
      } else {
        pos = positionAfter(selection.$from, outer, node)
      }
    }
    if (!tr && pos >= 0) {
      tr = state.tr.insert(pos, node)
      tr.setSelection(Selection.near(tr.doc.resolve(pos + node.nodeSize)))
    }
    if (!tr) return false
    if (caret === 'inside' && pos >= 0) {
      const inside = Selection.findFrom(tr.doc.resolve(pos + 1), 1, true)
      if (inside) tr.setSelection(inside)
    }
    dispatch?.(tr.scrollIntoView())
    return true
  }
}

/**
 * The first position after the ancestor of `$at` at `depth + 1`, or after a further ancestor,
 * where `node` may go; `-1` when there is none.
 */
function positionAfter($at: ResolvedPos, depth: number, node: Node): number {
  for (let level = depth; level >= 0; level--) {
    const index = $at.index(level) + 1
    if ($at.node(level).canReplaceWith(index, index, node.type)) return $at.after(level + 1)
  }
  return -1
}

/**
 * The depth of the parent of the outermost isolating node that inserting `node` at `$at` would
 * split (ADR 0004, sections 3 and 5), or `null` when none would be.
 */
function isolatingSplit($at: ResolvedPos, node: Node): number | null {
  const { parent } = $at
  if (!parent.isTextblock && parent.canReplaceWith($at.index(), $at.index(), node.type)) return null
  let holder = -1
  for (let depth = $at.depth - 1; depth >= 0 && holder < 0; depth--) {
    const index = $at.index(depth) + 1
    if ($at.node(depth).canReplaceWith(index, index, node.type)) holder = depth
  }
  for (let depth = holder + 1; depth <= $at.depth; depth++) {
    if ($at.node(depth).type.spec.isolating) return depth - 1
  }
  return null
}
