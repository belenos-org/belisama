// SPDX-License-Identifier: CECILL-C
// The extensions of the feature set, configured to the same behaviour as the ProseMirror variant:
// headings 1 to 3 (validated), links on the shared allow-list (validated in JSON, dropped from
// Markdown when unsafe), figures from Markdown images, no autolink, no link-on-paste and no opening on click.
import { Extension } from '@tiptap/core'
import Blockquote from '@tiptap/extension-blockquote'
import Bold from '@tiptap/extension-bold'
import Document from '@tiptap/extension-document'
import Heading from '@tiptap/extension-heading'
import Italic from '@tiptap/extension-italic'
import Link from '@tiptap/extension-link'
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list'
import Paragraph from '@tiptap/extension-paragraph'
import Text from '@tiptap/extension-text'
import { Gapcursor, UndoRedo } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { Figcaption, Figure, figureFromImage, required } from './figure.ts'
import { isSafeLinkHref } from './urls.ts'

// feature: structure
const LEVELS = [1, 2, 3] as const

// feature: figure
/** A paragraph made of one image is a figure; other images are dropped, as in the PM variant. */
const FigureParagraph = Paragraph.extend({
  parseMarkdown: (token, h) => {
    const tokens = token.tokens ?? []
    const [image] = tokens
    if (tokens.length === 1 && image?.type === 'image') {
      return figureFromImage(image, h) ?? h.createNode('paragraph', undefined, [])
    }
    return h.createNode(
      'paragraph',
      undefined,
      h.parseInline(tokens.filter((t) => t.type !== 'image')),
    )
  },
})

// feature: markdown
/** Inline code and hard breaks are outside the set: kept as text rather than dropped. */
const InlineFallbacks = [
  Extension.create({
    name: 'codespanAsText',
    markdownTokenName: 'codespan',
    parseMarkdown: (token, h) => h.createTextNode(token.text ?? ''),
  }),
  Extension.create({
    name: 'breakAsSpace',
    markdownTokenName: 'br',
    parseMarkdown: (_token, h) => h.createTextNode(' '),
  }),
]

// feature: structure
const SafeHeading = Heading.extend({
  addAttributes: () => ({
    level: {
      default: 1,
      rendered: false,
      validate: required((l) => LEVELS.includes(l as 1), 'heading level must be 1, 2 or 3'),
    },
  }),
  // feature: markdown
  parseMarkdown: (token, h) =>
    h.createNode(
      'heading',
      { level: Math.min(Number(token.depth), 3) },
      h.parseInline(token.tokens ?? []),
    ),
  // feature: structure
}).configure({ levels: [...LEVELS] })

// feature: inline
const SafeLink = Link.extend({
  addAttributes() {
    const attributes = this.parent?.() ?? {}
    return {
      ...attributes,
      href: { ...attributes.href, validate: required(isSafeLinkHref, 'unsafe link') },
    }
  },
  // feature: markdown
  parseMarkdown(token, h) {
    const content = h.parseInline(token.tokens ?? [])
    const attrs = { href: token.href, title: token.title ?? null }
    return isSafeLinkHref(token.href) ? h.applyMark('link', content, attrs) : content
  },
  // feature: inline
}).configure({
  openOnClick: false,
  autolink: false,
  linkOnPaste: false,
  isAllowedUri: (url) => isSafeLinkHref(url),
})

// feature: assembly
export const extensions = (altLabel: string) => [
  Document,
  FigureParagraph,
  Text,
  SafeHeading,
  Bold,
  Italic,
  SafeLink,
  BulletList,
  OrderedList,
  ListItem,
  Blockquote,
  UndoRedo,
  Gapcursor,
  Markdown,
  Figure.configure({ altLabel }),
  Figcaption,
  ...InlineFallbacks,
]
