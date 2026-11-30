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
import { Fragment, MarkType, type Node, type Schema } from 'prosemirror-model'
import type { Outcome } from './composition.ts'
import { type CustomMarkdown, metaOf, refusalIn } from './definitions.ts'
import type { Editor } from './editor.ts'
import { DocumentError } from './errors.ts'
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
const BLANK_MARK: MarkWriter = { open: '', close: '', mixable: true }

/** A copy of a markdown-it token with another type and fields. */
const as = (token: Token, type: string, extra: Partial<Token> = {}): Token =>
  Object.assign(Object.create(Object.getPrototypeOf(token)), token, { type, ...extra })

/** A fence long enough that `text` cannot close it. */
const fenceFor = (text: string) =>
  '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((run) => run.length + 1)))

/** A fenced block: an info string `belisama:<name>` and one line of canonical JSON. */
const writeFenced: NodeWriter = (state, node) => {
  const { type: _, ...body } = node.toJSON() as { type: string }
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
      if (isMark) marks[name] = defaultMarkdownSerializer.marks[mapping.commonmark] as MarkWriter
      else nodes[name] = defaultMarkdownSerializer.nodes[mapping.commonmark] as NodeWriter
    } else {
      const custom = mapping as CustomMarkdown
      for (const [token, spec] of Object.entries(custom.parse)) tokens[token] ??= spec as ParseSpec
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

  const fencedNodes: Node[] = []
  /** Images become their description; valid fences become tokens of their node type. */
  const rewrite = (stream: Token[]): Token[] =>
    stream.map((token) => {
      if (token.children) {
        const children = token.children.map((child) =>
          child.type === 'image'
            ? as(child, 'text', { content: (child.children ?? []).map((c) => c.content).join('') })
            : child,
        )
        return as(token, token.type, { children })
      }
      const name = token.type === 'fence' ? FENCE_INFO.exec(token.info.trim())?.[1] : undefined
      const node = name && fenced.has(name) ? fencedNode(name, token.content) : null
      if (!node) return token
      fencedNodes.push(node)
      return as(token, `belisama_fence_${node.type.name}`, { meta: node })
    })

  /** Puts the checked fenced nodes back, in document order, in place of their placeholders. */
  const restore = (fragment: Fragment): Fragment => {
    const children: Node[] = []
    fragment.forEach((child) => {
      if (fenced.has(child.type.name)) children.push(fencedNodes.shift() ?? child)
      else children.push(child.isText ? child : child.copy(restore(child.content)))
    })
    return Fragment.from(children)
  }

  const tokenizer = defaultMarkdownParser.tokenizer
  const wrapped = {
    parse: (text: string, env: object) => rewrite(tokenizer.parse(text, env) as unknown as Token[]),
  }
  const parser = new MarkdownParser(schema, wrapped as unknown as typeof tokenizer, tokens)
  const serializer = new MarkdownSerializer(nodes, marks)

  return {
    parse(markdown) {
      fencedNodes.length = 0
      const parsed = parser.parse(markdown)
      const doc = schema.topNodeType.createAndFill(null, clean(restore(parsed.content), schema))
      try {
        if (!doc) throw new Error('the document is empty')
        doc.check()
        return doc
      } catch (error) {
        throw new DocumentError(`Markdown: ${(error as Error).message}`, { cause: error })
      }
    },
    serialize: (doc) => serializer.serialize(doc, { tightLists: true }),
  }
}

/** The editor's document as CommonMark. */
export const getMarkdown = (editor: Editor): string =>
  markdownCodec(editor.view.state.schema).serialize(editor.view.state.doc)

/**
 * Replaces the editor's document with Markdown, like `setJSON`: not an undoable step, queued
 * during a composition, validated like JSON.
 */
export const setMarkdown = (editor: Editor, markdown: string): Outcome =>
  editor.setJSON(markdownCodec(editor.view.state.schema).parse(markdown).toJSON())
