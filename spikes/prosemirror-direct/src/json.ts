// SPDX-License-Identifier: CECILL-C
// Canonical JSON: ProseMirror's `toJSON`, loaded back through the schema and its validators.
import type { Node, Schema } from 'prosemirror-model'

// feature: json
/** A document that the schema or an attribute validator refuses. */
export class InvalidDocumentError extends Error {
  override name = 'InvalidDocumentError'
}

/** Builds a checked document, or throws an `InvalidDocumentError`; unknown nodes are refused. */
export function checkedDocument(schema: Schema, build: () => Node): Node {
  try {
    const doc = build()
    if (doc.type !== schema.topNodeType) throw new RangeError(`not a document: ${doc.type.name}`)
    doc.check()
    return doc
  } catch (error) {
    if (error instanceof InvalidDocumentError) throw error
    throw new InvalidDocumentError(error instanceof Error ? error.message : String(error))
  }
}

export const documentFromJSON = (schema: Schema, json: unknown): Node =>
  checkedDocument(schema, () => schema.nodeFromJSON(json))
