// SPDX-License-Identifier: CECILL-C
// Canonical JSON: ProseMirror's `toJSON`, loaded back through the schema and its validators.
import type { JSONContent } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'

// feature: json
/** A document that the schema or an attribute validator refuses. */
export class InvalidDocumentError extends Error {
  override name = 'InvalidDocumentError'
}

/** Checks a JSON document against the schema; returns it, or throws an `InvalidDocumentError`. */
export function checkedJSON(schema: Schema, build: () => unknown): JSONContent {
  try {
    const doc = schema.nodeFromJSON(build())
    if (doc.type !== schema.topNodeType) throw new RangeError(`not a document: ${doc.type.name}`)
    doc.check()
    return doc.toJSON()
  } catch (error) {
    throw new InvalidDocumentError(error instanceof Error ? error.message : String(error))
  }
}
