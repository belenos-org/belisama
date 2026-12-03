// SPDX-License-Identifier: CECILL-C
// HTML import (M6-T6; AGENTS.md principle 11): markup from a host — a draft, a former CMS, another
// editor — read through the schema and the paste cleaning, as canonical JSON. The markup is parsed
// in an inert document of `DOMParser`: it has no browsing context, so no script runs and nothing
// is fetched, and the page is never touched. Under a Trusted Types policy, the page's default
// policy applies to the string, as for any other parse.
import { type Node, DOMParser as SchemaParser } from 'prosemirror-model'
import type { Editor } from './editor.ts'
import { DocumentError } from './errors.ts'
import { documentToJSON, type NodeJSON } from './json.ts'
import { clean } from './paste.ts'

/**
 * The document that `html` gives in `editor`'s schema, as canonical JSON for `setJSON`. Never
 * throws for markup: what the schema or a validator refuses keeps its text, or is dropped.
 */
export function parseHTML(editor: Editor, html: string): NodeJSON {
  if (typeof html !== 'string') throw new DocumentError('give the HTML as a string')
  const { schema } = editor.view.state
  const inert = new DOMParser().parseFromString(html, 'text/html')
  const parsed = SchemaParser.fromSchema(schema).parse(inert.body)
  // The parse gives blocks that fit the document; cleaning keeps each one valid or makes it a
  // paragraph of its text, or drops it when it has none: an empty result gets its paragraph.
  const doc = parsed.type.createAndFill(parsed.attrs, clean(parsed.content, schema)) as Node
  doc.check()
  return documentToJSON(doc)
}
