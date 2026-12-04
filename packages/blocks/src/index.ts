// SPDX-License-Identifier: CECILL-C
// The entry of @belisama/blocks (ADR 0004): generic blocks on core's public extension API.

/** The npm name of this package. */
export const packageName = '@belisama/blocks'

export { type BlocksOptions, blocks } from './all.ts'
export {
  type CodeBlockOptions,
  codeBlock,
  codeToParagraphs,
  setCodeBlock,
  setCodeLanguage,
} from './code-block.ts'
export { codeHighlight, type Highlighter, type HighlightSpan } from './code-highlight.ts'
export { type EmbedOptions, embed, insertEmbed, setEmbed } from './embed.ts'
export { type FigureOptions, figure, figureNode, insertFigure, setFigure } from './figure.ts'
export { type GalleryOptions, gallery, insertGallery } from './gallery.ts'
export { insertQuote, type QuoteOptions, quote, setQuoteSource } from './quote.ts'
export { type BlockStrings, defaultBlockStrings } from './strings.ts'
