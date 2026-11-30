// SPDX-License-Identifier: CECILL-C
// The gallery (ADR 0004, section 7): a named group of figures. Its content is `figure*`: the
// figure's attributes are required, so ProseMirror never makes one by itself and splits the
// gallery instead; an empty gallery is valid, and commands never create one.
import {
  defineNode,
  type ImageChoice,
  type ImagePicker,
  insertBlock,
  type NodeDefinition,
  nodeRefusal,
  type Validator,
} from '@belisama/core'
import type { Node } from 'prosemirror-model'
import { type Command, NodeSelection } from 'prosemirror-state'
import { figureNode, pickInto } from './figure.ts'
import { type BlockStrings, stringsOf } from './strings.ts'

export type GalleryOptions = {
  /** The group's name and the slash entry's label; English defaults. */
  readonly strings?: Partial<BlockStrings>
  /** The host's image picker, asked for several images; without it, no slash entry. */
  readonly pickImages?: ImagePicker
  /** The host's rule for galleries: `null` when valid, else a reason. */
  readonly validate?: Validator
}

/**
 * Inserts a gallery of the valid images among `images` at the selection, never inside a caption;
 * refused when none is valid.
 */
export const insertGallery = (images: unknown): Command =>
  insertBlock((schema) => {
    const type = schema.nodes.gallery
    if (!type || !Array.isArray(images)) return null
    const figures = images
      .map((image) => figureNode(schema, image))
      .filter((node): node is Node => node !== null && nodeRefusal(node) === null)
    return figures.length > 0 ? type.create(null, figures) : null
  })

/** Backspace or Delete on the only figure of a gallery removes the gallery, not just the figure. */
const deleteLastFigure: Command = (state, dispatch) => {
  const { selection } = state
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'figure') return false
  const { $from } = selection
  if ($from.parent.type.name !== 'gallery' || $from.parent.childCount !== 1) return false
  dispatch?.(state.tr.delete($from.before(), $from.after()).scrollIntoView())
  return true
}

/** The gallery's node definition; it needs the figure's. */
export function gallery(options: GalleryOptions = {}): NodeDefinition {
  const strings = stringsOf(options.strings)
  const host = options.validate
  const attrs = { class: 'belisama-gallery', role: 'group', 'aria-label': strings.galleryLabel }
  return defineNode({
    name: 'gallery',
    spec: {
      group: 'block',
      content: 'figure*',
      parseDOM: [{ tag: 'div.belisama-gallery' }],
      toDOM: () => ['div', attrs, 0],
    },
    ...(host && { validate: host }),
    markdown: 'fenced',
    keymap: { Backspace: deleteLastFigure, Delete: deleteLastFigure },
    commands: { insertGallery: (images: unknown) => insertGallery(images) },
    ...(options.pickImages && {
      slash: [
        {
          id: 'gallery',
          label: strings.slashGallery,
          keywords: ['gallery', 'images', 'photos', 'carousel'],
          icon: 'gallery',
          command: pickInto(
            options.pickImages,
            true,
            (images: readonly ImageChoice[]) => insertGallery(images),
            'insertGallery',
          ),
        },
      ],
    }),
  })
}
