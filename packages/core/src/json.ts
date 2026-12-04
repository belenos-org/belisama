// SPDX-License-Identifier: CECILL-C
// Canonical JSON (ADR 0003, section 5): ProseMirror's JSON form, loaded back through the schema.
import { Fragment, type Node, type Schema } from 'prosemirror-model'
import { refusalIn, refusalOf } from './definitions.ts'
import { DocumentError } from './errors.ts'

/** The JSON form of a node, as `getJSON` returns it and `setJSON` accepts it. */
export type NodeJSON = {
  type: string
  attrs?: Record<string, unknown>
  content?: NodeJSON[]
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>
  text?: string
}

/** Builds a checked document from JSON, or throws a `DocumentError`; unknown nodes and
 * attributes that fail a validator are refused. */
export function documentFromJSON(schema: Schema, json: unknown): Node {
  let doc: Node
  try {
    doc = schema.nodeFromJSON(json)
    doc.check()
  } catch (error) {
    // ProseMirror reports invalid JSON with an Error (RangeError, mostly).
    throw new DocumentError((error as Error).message, { cause: error })
  }
  if (doc.type !== schema.topNodeType) {
    throw new DocumentError(`not a document: ${doc.type.name}`)
  }
  // The definitions' validators: one failure refuses the whole document (ADR 0003, section 3).
  doc.descendants((node) => {
    const reason = refusalOf(node)
    if (reason !== null) throw new DocumentError(reason)
  })
  return doc
}

/**
 * Builds checked nodes from a JSON list, with the checks of `documentFromJSON` (schema, validators,
 * resources, link protocols), or throws a `DocumentError`. Where they may go is the caller's check.
 */
export function fragmentFromJSON(schema: Schema, json: readonly unknown[]): Fragment {
  let fragment: Fragment
  try {
    fragment = Fragment.fromJSON(schema, json)
    fragment.forEach((node) => {
      node.check()
    })
  } catch (error) {
    throw new DocumentError((error as Error).message, { cause: error })
  }
  fragment.forEach((node) => {
    const reason = refusalIn(node)
    if (reason !== null) throw new DocumentError(reason)
  })
  return fragment
}

/** Omits a plain list item's `checked: null`, its only attribute (ADR 0010, section 2). */
function canonical(json: NodeJSON): NodeJSON {
  json.content?.forEach(canonical)
  if (json.type === 'list_item' && json.attrs?.checked === null) delete json.attrs
  return json
}

/**
 * The canonical JSON of a node, a deep copy: ProseMirror's `toJSON` shares the attribute objects
 * of the live document.
 */
export const documentToJSON = (doc: Node): NodeJSON =>
  canonical(structuredClone(doc.toJSON()) as NodeJSON)
