// SPDX-License-Identifier: CECILL-C
// Markdown import and export with prosemirror-markdown (markdown-it, CommonMark, raw HTML off).
// A paragraph made of one image becomes a figure: `![alt](src "caption")`.
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
} from 'prosemirror-markdown'
import type { Node } from 'prosemirror-model'
import { schema } from './schema.ts'
import { isAltText, isSafeImageSrc } from './urls.ts'

// feature: markdown
/** The members of a markdown-it token that the rewrite uses. */
type Token = {
  type: string
  content: string
  children: Token[] | null
  meta: unknown
  attrGet(name: string): string | null
}

const as = (token: Token, type: string, extra: Partial<Token> = {}): Token =>
  Object.assign(Object.create(Object.getPrototypeOf(token)), token, { type, ...extra })

/** Inline tokens outside the set: code becomes text, a hard break a space, an image is dropped. */
const inline = (tokens: Token[]): Token[] =>
  tokens.flatMap((t) => {
    if (t.type === 'code_inline') return [as(t, 'text')]
    if (t.type === 'hardbreak') return [as(t, 'text', { content: ' ' })]
    return t.type === 'image' ? [] : [t]
  })

// feature: figure
/** The plain text of an image's description (`content` keeps the Markdown escapes). */
const altOf = (image: Token) => (image.children ?? []).map((child) => child.content).join('')

/** The image of a paragraph that holds only a safe image with alternative text. */
function figureImage(tokens: Token[], i: number): Token | undefined {
  const [open, content, close] = tokens.slice(i, i + 3)
  const image = content?.children?.length === 1 ? content.children[0] : undefined
  const isFigure =
    open?.type === 'paragraph_open' &&
    close?.type === 'paragraph_close' &&
    image?.type === 'image' &&
    isSafeImageSrc(image.attrGet('src')) &&
    isAltText(altOf(image))
  return isFigure ? image : undefined
}

// feature: markdown
/** Turns `paragraph(image)` into `figure(figcaption(title))`; simplifies other inline content. */
function rewrite(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    const [token, content, close] = tokens.slice(i, i + 3) as [Token, Token, Token]
    const image = figureImage(tokens, i)
    if (!image) {
      out.push(token.children ? as(token, token.type, { children: inline(token.children) }) : token)
      continue
    }
    const title = image.attrGet('title')
    out.push(
      as(token, 'figure_open', { meta: { src: image.attrGet('src'), alt: altOf(image) } }),
      as(token, 'figcaption_open'),
      as(content, 'inline', { children: title ? [as(image, 'text', { content: title })] : [] }),
      as(close, 'figcaption_close'),
      as(close, 'figure_close'),
    )
    i += 2
  }
  return out
}

const pick = <T>(record: Record<string, T>, names: string[]): Record<string, T> =>
  Object.fromEntries(names.map((name) => [name, record[name] as T]))

const tokenizer = defaultMarkdownParser.tokenizer
const parser = new MarkdownParser(
  schema,
  {
    parse: (text: string, env: object) => rewrite(tokenizer.parse(text, env) as Token[]),
  } as unknown as typeof tokenizer,
  {
    ...pick(defaultMarkdownParser.tokens, ['blockquote', 'paragraph', 'list_item', 'em', 'strong']),
    ...pick(defaultMarkdownParser.tokens, ['bullet_list', 'ordered_list', 'link']),
    heading: {
      block: 'heading',
      getAttrs: (tok) => ({ level: Math.min(Number(tok.tag.slice(1)), 3) }),
    },
    code_block: { block: 'paragraph', noCloseToken: true },
    fence: { block: 'paragraph', noCloseToken: true },
    hr: { ignore: true, noCloseToken: true },
    // feature: figure
    figure: { block: 'figure', getAttrs: (tok) => tok.meta },
    figcaption: { block: 'figcaption' },
  },
)

const serializer = new MarkdownSerializer(
  {
    ...pick(defaultMarkdownSerializer.nodes, ['blockquote', 'heading', 'paragraph', 'text']),
    ...pick(defaultMarkdownSerializer.nodes, ['bullet_list', 'ordered_list', 'list_item']),
    // feature: figure
    figure: (state, node) => {
      const caption = node.textContent.replace(/["\\]/g, '\\$&')
      const src = String(node.attrs.src).replace(/[()\s]/g, encodeURIComponent)
      state.write(`![${state.esc(node.attrs.alt)}](${src}${caption ? ` "${caption}"` : ''})`)
      state.closeBlock(node)
    },
    figcaption: () => {},
  },
  // feature: markdown
  pick(defaultMarkdownSerializer.marks, ['em', 'strong', 'link']),
)

/** Parses Markdown into a document of the schema (not yet validated). */
export const parseMarkdown = (markdown: string): Node => parser.parse(markdown)

export const serializeMarkdown = (doc: Node): string =>
  serializer.serialize(doc, { tightLists: true })
