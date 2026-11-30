// SPDX-License-Identifier: CECILL-C
// The built-in definitions (ADR 0003, section 3), made with the public API. `doc` and `text` are
// the fixed frame of every schema, not definitions: their names are reserved. M1-T6 adds the rest.
import type { Node } from 'prosemirror-model'
import { defineNode, type NodeDefinition } from './definitions.ts'

/** The part of prosemirror-markdown's serializer state that a paragraph uses. */
type BlockWriter = { renderInline(node: Node): void; closeBlock(node: Node): void }

export const paragraph = defineNode({
  name: 'paragraph',
  spec: {
    content: 'inline*',
    group: 'block',
    parseDOM: [{ tag: 'p' }],
    toDOM: () => ['p', 0],
  },
  markdown: {
    parse: { block: 'paragraph' },
    serialize: (state: BlockWriter, node: Node) => {
      state.renderInline(node)
      state.closeBlock(node)
    },
  },
})

/** The names that no extension may take: the frame and the built-in definitions. */
export const RESERVED = ['doc', 'text']

export const builtins: readonly NodeDefinition[] = [paragraph]
