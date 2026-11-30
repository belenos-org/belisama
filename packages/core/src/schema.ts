// SPDX-License-Identifier: CECILL-C
// The schema of the tracer bullet (M1-T3): a document of paragraphs of text. M1-T5 and M1-T6
// rebuild it from node and mark definitions.
import { Schema } from 'prosemirror-model'

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      content: 'inline*',
      group: 'block',
      parseDOM: [{ tag: 'p' }],
      toDOM: () => ['p', 0],
    },
    text: { group: 'inline' },
  },
})
