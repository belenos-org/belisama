// SPDX-License-Identifier: CECILL-C
// The strings port of the blocks (ADR 0004, section 1): every user-facing text of @belisama/blocks,
// with English defaults; a host gives its own, for example in French, to each factory.

export type BlockStrings = {
  /** Label of the figure's alternative-text field. */
  figureAlt: string
  /** Shown after that label; hidden from screen readers, which hear `aria-required`. */
  figureRequired: string
  /** Shown while the alternative text is blank. */
  figureAltRequired: string
  /** Label of the figure's credit field. */
  figureCredit: string
  /** Accessible name of a gallery (its `aria-label`). */
  galleryLabel: string
  /** Label of the slash entry that asks the image picker for one image. */
  slashImage: string
  /** Label of the slash entry that asks the image picker for several images. */
  slashGallery: string
  /** Label of the slash entry that inserts a quote with attribution. */
  slashQuote: string
  /** Label of the slash entry that asks the embed picker for a page. */
  slashEmbed: string
}

export const defaultBlockStrings: Readonly<BlockStrings> = Object.freeze({
  figureAlt: 'Alternative text',
  figureRequired: '(required)',
  figureAltRequired: 'Describe the image: the alternative text cannot be empty.',
  figureCredit: 'Credit',
  galleryLabel: 'Image gallery',
  slashImage: 'Image',
  slashGallery: 'Gallery',
  slashQuote: 'Quote with attribution',
  slashEmbed: 'Embed',
})

/** The host's strings over the defaults. */
export const stringsOf = (strings: Partial<BlockStrings> = {}): Readonly<BlockStrings> =>
  Object.freeze({ ...defaultBlockStrings, ...strings })
