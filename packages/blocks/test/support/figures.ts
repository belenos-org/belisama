// SPDX-License-Identifier: CECILL-C
// Figures in canonical JSON, shared by the tests of the figure and the gallery.
import type { NodeJSON } from '@belisama/core'
import { text } from './editing.ts'

export type FigureAttrs = {
  src: string
  alt: string
  credit?: string
  width?: number | null
  height?: number | null
}

/** A figure with every attribute at its default unless given, and its caption. */
export const fig = (attrs: FigureAttrs, ...caption: Array<NodeJSON | string>): NodeJSON => ({
  type: 'figure',
  attrs: { credit: '', width: null, height: null, ...attrs },
  ...(caption.length > 0 && {
    content: caption.map((child) => (typeof child === 'string' ? text(child) : child)),
  }),
})

export const CAT = { src: '/cat.png', alt: 'A cat' }
export const SEA = { src: '/sea.jpg', alt: 'The sea' }
