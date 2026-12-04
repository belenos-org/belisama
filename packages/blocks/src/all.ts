// SPDX-License-Identifier: CECILL-C
// The five blocks at once (ADR 0004, section 1), with the strings and ports given once. A host
// that needs a validator for one block uses that block's factory instead.
import type { EmbedPicker, EmbedPolicy, ImagePicker, NodeDefinition } from '@belisama/core'
import { codeBlock } from './code-block.ts'
import { embed } from './embed.ts'
import { figure } from './figure.ts'
import { gallery } from './gallery.ts'
import { quote } from './quote.ts'
import type { BlockStrings } from './strings.ts'

export type BlocksOptions = {
  readonly strings?: Partial<BlockStrings>
  readonly pickImages?: ImagePicker
  readonly pickEmbed?: EmbedPicker
  readonly embedPolicy?: EmbedPolicy
  /** Tab and Shift-Tab indent in code blocks (see `codeBlock`); off by default. */
  readonly indentWithTab?: boolean
}

/** The definitions of the figure, the gallery, the quote with attribution, the embed and the code block. */
export function blocks(options: BlocksOptions = {}): NodeDefinition[] {
  const { strings, pickImages, pickEmbed, embedPolicy, indentWithTab } = options
  const shared = { ...(strings && { strings }) }
  const images = { ...shared, ...(pickImages && { pickImages }) }
  return [
    figure(images),
    gallery(images),
    ...quote(shared),
    embed({ ...shared, ...(pickEmbed && { pickEmbed }), ...(embedPolicy && { embedPolicy }) }),
    codeBlock({ ...shared, ...(indentWithTab && { indentWithTab }) }),
  ]
}
