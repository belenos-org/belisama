// SPDX-License-Identifier: CECILL-C
// The main entry of @belisama/core (ADR 0003, section 10).

export { createEditor, type Editor, type EditorOptions, type Outcome } from './editor.ts'
export { ConfigurationError, DocumentError } from './errors.ts'
export type { NodeJSON } from './json.ts'
export { defaultStrings, type Strings } from './strings.ts'

/** The npm name of this package. */
export const packageName = '@belisama/core'
