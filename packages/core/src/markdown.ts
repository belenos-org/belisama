// SPDX-License-Identifier: CECILL-C
// The Markdown entry, @belisama/core/markdown (ADR 0003, section 4; ADR 0002): CommonMark through
// prosemirror-markdown and markdown-it, raw HTML off. Each definition brings its mapping: a
// CommonMark name, a fenced block, a documented loss or a custom mapping.
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
  type MarkdownSerializerState,
  type ParseSpec,
} from 'prosemirror-markdown'
import { Fragment, type Mark, MarkType, type Node, type Schema } from 'prosemirror-model'
import type { Outcome } from './composition.ts'
import { type CustomMarkdown, metaOf, refusalIn } from './definitions.ts'
import type { Editor } from './editor.ts'
import { DocumentError } from './errors.ts'
import { documentToJSON } from './json.ts'
import { clean } from './paste.ts'

/** Markdown import and export for one schema. */
export type MarkdownCodec = {
  /** A checked document; never throws for Markdown input: what the schema lacks keeps its text. */
  parse(markdown: string): Node
  serialize(doc: Node): string
}

/** The members of a markdown-it token that the rewrite uses. */
type Token = {
  type: string
  info: string
  content: string
  tag: string
  children: Token[] | null
  meta: unknown
}
type NodeWriter = (state: MarkdownSerializerState, node: Node, parent: Node, index: number) => void
type MarkWriter = (typeof defaultMarkdownSerializer.marks)[string]

/** The markdown-it tokens of each CommonMark name, as prosemirror-markdown's default parser maps them. */
const TOKENS: Readonly<Record<string, string>> = {
  paragraph: 'paragraph',
  heading: 'heading',
  blockquote: 'blockquote',
  bullet_list: 'bullet_list',
  ordered_list: 'ordered_list',
  list_item: 'list_item',
  horizontal_rule: 'hr',
  hard_break: 'hardbreak',
  em: 'em',
  strong: 'strong',
  link: 'link',
  code: 'code_inline',
}

const FENCE_INFO = /^belisama:([A-Za-z][A-Za-z0-9_]*)$/
/** A task marker at the start of a list item's raw text, followed by white space (as cmark-gfm). */
const TASK = /^\[([ \t]|[xX])\](?=[ \t\n])/
const BLANK_MARK: MarkWriter = { open: '', close: '', mixable: true }

type Close = (state: MarkdownSerializerState, mark: Mark, parent: Node, index: number) => string
const DEFAULT_LINK = defaultMarkdownSerializer.marks.link as MarkWriter & { close: Close }

/** prosemirror-markdown's link, with an address holding white space written as `<…>`. */
const LINK: MarkWriter = {
  ...DEFAULT_LINK,
  close(state, mark, parent, index) {
    const written = DEFAULT_LINK.close(state, mark, parent, index)
    if (!written.startsWith('](')) return written // an autolink
    // An address with white space goes between `<` and `>`; backslashes and quotes are escaped.
    const href = String(mark.attrs.href)
    const destination = /\s/.test(href)
      ? `<${href.replace(/[<>]/g, (c) => encodeURIComponent(c)).replace(/\\/g, '\\\\')}>`
      : href.replace(/[()"\\]/g, '\\$&')
    const title = mark.attrs.title ? ` "${String(mark.attrs.title).replace(/[\\"]/g, '\\$&')}"` : ''
    return `](${destination}${title})`
  },
}

/** The state of a task item, which the rewrite puts in the `meta` of its opening token. */
const taskAttrs = (token: { meta: unknown }) => token.meta as Record<string, unknown> | null

/** A task item writes `[ ] ` or `[x] ` after its bullet, before its first paragraph. */
const writeListItem: NodeWriter = (state, node) => {
  const { checked } = node.attrs
  if (typeof checked === 'boolean' && node.firstChild?.type.name === 'paragraph')
    state.write(checked ? '[x] ' : '[ ] ')
  state.renderContent(node)
}

/**
 * Task items (ADR 0010, section 4): a list item whose first paragraph's raw text starts with a
 * marker gets its state, and the marker and one white space after it are removed.
 */
const markTasks = (stream: Token[]): Token[] => {
  const out = [...stream]
  out.forEach((token, i) => {
    const inline = out[i + 2]
    const [first, ...rest] = inline?.children ?? []
    const match = TASK.exec(inline?.content ?? '')
    if (token.type !== 'list_item_open' || out[i + 1]?.type !== 'paragraph_open') return
    if (!inline || !match || first?.type !== 'text') return
    const head = first.content.slice(match[0].length).replace(/^[ \t]/, '')
    // A marker alone on its line leaves an empty text and a soft break.
    const tail = !head && rest[0]?.type === 'softbreak' ? rest.slice(1) : rest
    out[i] = as(token, token.type, { meta: { checked: match[1] !== ' ' && match[1] !== '\t' } })
    out[i + 2] = as(inline, inline.type, {
      content: inline.content.slice(match[0].length + 1),
      children: [as(first, 'text', { content: head }), ...tail],
    })
  })
  return out
}

/** prosemirror-markdown's node writers, with task items. */
const WRITERS = { ...defaultMarkdownSerializer.nodes, list_item: writeListItem }

/** A copy of a markdown-it token with another type and fields. */
const as = (token: Token, type: string, extra: Partial<Token> = {}): Token =>
  Object.assign(Object.create(Object.getPrototypeOf(token)), token, { type, ...extra })

/** A fence long enough that `text` cannot close it. */
const fenceFor = (text: string) =>
  '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((run) => run.length + 1)))

/** A fenced block: an info string `belisama:<name>` and one line of canonical JSON. */
const writeFenced: NodeWriter = (state, node) => {
  const { type: _, ...body } = documentToJSON(node)
  const json = JSON.stringify(body)
  const fence = fenceFor(json)
  state.write(`${fence}belisama:${node.type.name}\n`)
  state.text(json, false)
  state.write('\n')
  state.write(fence)
  state.closeBlock(node)
}

/** The parse specification of a CommonMark name, pointed at the node or mark `name`. */
function commonMarkSpec(commonmark: string, name: string, schema: Schema): ParseSpec | undefined {
  const spec = defaultMarkdownParser.tokens[TOKENS[commonmark] ?? '']
  if (!spec) return undefined
  const target = spec.block ? { block: name } : spec.node ? { node: name } : { mark: name }
  if (commonmark === 'ordered_list') {
    // The default reads `+start || 1`, which turns a list starting at 0 into 1.
    return { ...target, getAttrs: (token) => ({ order: Number(token.attrGet('start') ?? 1) }) }
  }
  if (commonmark === 'list_item' && schema.nodes[name]?.spec.attrs?.checked)
    return { ...target, getAttrs: taskAttrs }
  if (commonmark !== 'heading') return { ...spec, ...target }
  // A level outside `headingLevels` goes where a pasted one goes (ADR 0003, section 2).
  const rules = schema.nodes[name]?.spec.parseDOM ?? []
  return {
    ...target,
    getAttrs: (token) => {
      const level = Number(token.tag.slice(1))
      const rule = rules.find((r) => 'tag' in r && r.tag === `h${level}`)
      return { level: (rule?.attrs?.level as number | undefined) ?? level }
    },
  }
}

export function markdownCodec(schema: Schema): MarkdownCodec {
  const tokens: Record<string, ParseSpec> = {}
  const nodes: Record<string, NodeWriter> = {
    text: defaultMarkdownSerializer.nodes.text as NodeWriter,
  }
  const marks: Record<string, MarkWriter> = {}
  const fenced = new Set<string>()
  const rewrites: Array<NonNullable<CustomMarkdown['rewrite']>> = []
  const rules = new Set<string>()
  for (const type of [...Object.values(schema.nodes), ...Object.values(schema.marks)]) {
    const mapping = metaOf(type.spec)?.markdown
    if (mapping === undefined) continue // the frame: doc and text
    const { name } = type
    const isMark = type instanceof MarkType
    if (mapping === 'fenced') {
      fenced.add(name)
      tokens[`belisama_fence_${name}`] = {
        node: name,
        getAttrs: (token) => (token.meta as unknown as Node).attrs,
      }
      nodes[name] = writeFenced
    } else if ('loss' in mapping) {
      if (isMark) marks[name] = BLANK_MARK
      else nodes[name] = (state, node) => state.text(node.textContent)
    } else if ('commonmark' in mapping) {
      // A token maps to the first definition that names it: the built-ins come first.
      const token = TOKENS[mapping.commonmark] ?? ''
      const spec = commonMarkSpec(mapping.commonmark, name, schema)
      if (spec && !(token in tokens)) tokens[token] = spec
      if (isMark)
        marks[name] =
          mapping.commonmark === 'link'
            ? LINK
            : (defaultMarkdownSerializer.marks[mapping.commonmark] as MarkWriter)
      else nodes[name] = (WRITERS as Record<string, NodeWriter>)[mapping.commonmark] as NodeWriter
    } else {
      const custom = mapping as CustomMarkdown
      for (const [token, spec] of Object.entries(custom.parse)) tokens[token] ??= spec as ParseSpec
      if (custom.rewrite) rewrites.push(custom.rewrite)
      for (const rule of custom.enable ?? []) rules.add(rule)
      if (isMark) marks[name] = custom.serialize as MarkWriter
      else nodes[name] = custom.serialize as NodeWriter
    }
  }

  // What the schema lacks keeps its text: unless a definition maps them, code blocks and unknown
  // fences become paragraphs.
  tokens.code_block ??= { block: 'paragraph', noCloseToken: true }
  tokens.fence ??= { block: 'paragraph', noCloseToken: true }

  /** A valid fenced block of a registered `fenced` node, or `null`. */
  const fencedNode = (name: string, content: string): Node | null => {
    try {
      const body: unknown = JSON.parse(content)
      if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
      const node = schema.nodeFromJSON({ ...body, type: name })
      node.check()
      return refusalIn(node) === null ? node : null
    } catch {
      return null
    }
  }

  const tasks = tokens.list_item?.getAttrs === taskAttrs
  const fencedNodes: Node[] = []
  let fencesOn = true
  /** Images become their description; valid fences become tokens of their node type. */
  const rewrite = (stream: Token[]): Token[] =>
    (tasks ? markTasks(stream) : stream).map((token) => {
      if (token.children) {
        const children = token.children.map((child) =>
          child.type === 'image'
            ? as(child, 'text', { content: (child.children ?? []).map((c) => c.content).join('') })
            : child,
        )
        return as(token, token.type, { children })
      }
      const name =
        fencesOn && token.type === 'fence' ? FENCE_INFO.exec(token.info.trim())?.[1] : undefined
      const node = name && fenced.has(name) ? fencedNode(name, token.content) : null
      if (!node) return token
      fencedNodes.push(node)
      return as(token, `belisama_fence_${node.type.name}`, { meta: node })
    })

  /**
   * Puts each checked fenced node back in place of its placeholder: the first waiting node of the
   * same type and attributes. Returns `null` when a placeholder has no such node.
   */
  const restore = (fragment: Fragment): Fragment | null => {
    const children: Node[] = []
    let lost = false
    fragment.forEach((child) => {
      if (lost) return
      if (fenced.has(child.type.name)) {
        const index = fencedNodes.findIndex(
          (node) => node.type === child.type && node.hasMarkup(child.type, child.attrs),
        )
        const [node] = index >= 0 ? fencedNodes.splice(index, 1) : []
        if (node) children.push(node)
        else lost = true
        return
      }
      const content = child.isText ? null : restore(child.content)
      if (content === null && !child.isText) lost = true
      else children.push(content ? child.copy(content) : child)
    })
    return lost ? null : Fragment.from(children)
  }

  // A codec whose definitions enable GFM rules has its own tokenizer, made with the constructor of
  // the shared one so that markdown-it is not imported, and raw HTML still off (ADR 0010, section 5).
  const shared = defaultMarkdownParser.tokenizer
  const Own = shared.constructor as new (preset: string, options: object) => typeof shared
  const tokenizer = rules.size ? new Own('commonmark', { html: false }).enable([...rules]) : shared
  const wrapped = {
    // The definitions' rewrites first, in registration order, then core's (ADR 0004, section 4).
    parse: (text: string, env: object) =>
      rewrite(
        rewrites.reduce<unknown[]>(
          (stream, own) => own(stream, { schema }),
          tokenizer.parse(text, env),
        ) as Token[],
      ),
  }
  const parser = new MarkdownParser(schema, wrapped as unknown as typeof tokenizer, tokens)
  const serializer = new MarkdownSerializer(nodes, marks, {
    // `<` and `&` would start raw HTML or an entity. At the start of a text, which may follow a
    // hard break and so start a line, a list, heading, quote or setext marker would start a block.
    // A `>` that prosemirror-markdown already escaped at the start of a line is escaped once.
    escapeExtraCharacters: /[<&]|(?<!^\\)>|(?<=^\s*)[-+*#=]|(?<=^\s*\d{1,9})[.)]/g,
  })

  /** One parse; `null` when a fenced block did not land where its node may go. */
  const parseOnce = (markdown: string, fences: boolean): Node | null => {
    fencesOn = fences
    fencedNodes.length = 0
    const restored = restore(parser.parse(markdown).content)
    if (!restored || fencedNodes.length > 0) return null
    const doc = schema.topNodeType.createAndFill(null, clean(restored, schema))
    doc?.check()
    return doc
  }

  return {
    parse(markdown) {
      try {
        // A fenced block placed where its node may not go makes ProseMirror drop it, or its
        // parent: parse again with every fence kept as text, so that nothing is lost.
        let doc: Node | null = null
        try {
          doc = parseOnce(markdown, true)
        } catch {
          doc = null
        }
        doc ??= parseOnce(markdown, false)
        if (!doc) throw new Error('the document is empty')
        return doc
      } catch (error) {
        throw new DocumentError(`Markdown: ${(error as Error).message}`, { cause: error })
      }
    },
    serialize: (doc) => serializer.serialize(doc, { tightLists: true }),
  }
}

const codecs = new WeakMap<Schema, MarkdownCodec>()

/** One codec per schema: an editor's schema never changes. */
function codecOf(schema: Schema): MarkdownCodec {
  let codec = codecs.get(schema)
  if (!codec) {
    codec = markdownCodec(schema)
    codecs.set(schema, codec)
  }
  return codec
}

/** The editor's document as CommonMark. */
export const getMarkdown = (editor: Editor): string =>
  codecOf(editor.view.state.schema).serialize(editor.view.state.doc)

/**
 * Replaces the editor's document with Markdown, like `setJSON`: not an undoable step, queued
 * during a composition, validated like JSON.
 */
export const setMarkdown = (editor: Editor, markdown: string): Outcome =>
  editor.setJSON(codecOf(editor.view.state.schema).parse(markdown).toJSON())
