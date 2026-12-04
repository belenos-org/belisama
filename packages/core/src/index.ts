// SPDX-License-Identifier: CECILL-C
// The main entry of @belisama/core (ADR 0003, section 10).

export { baseDefinitions, type SchemaOptions } from './builtins.ts'
export type { Outcome, Settled } from './composition.ts'
export { countText, type TextCount } from './count.ts'
export {
  type Attrs,
  type CommandFactory,
  type CustomMarkdown,
  type Definition,
  defineMark,
  defineNode,
  insertBlock,
  insertNode,
  type MarkDefinition,
  type MarkdownMapping,
  type MarkdownWriterState,
  type NodeDefinition,
  type NodeViewContext,
  type NodeViewFactory,
  nodeRefusal,
  type SlashEntry,
  type Validator,
} from './definitions.ts'
export {
  createEditor,
  type Editor,
  type EditorOptions,
  type Feature,
  type FeatureContext,
} from './editor.ts'
export { ConfigurationError, DocumentError } from './errors.ts'
export { parseHTML } from './html-import.ts'
export type { NodeJSON } from './json.ts'
export type { MenuItem, MenuState } from './menu.ts'
export { type OutlineEntry, outline } from './outline.ts'
export { isBlockMode, type KeyBinding } from './plugins.ts'
export type {
  EmbedChoice,
  EmbedPicker,
  EmbedPolicy,
  ImageChoice,
  ImagePicker,
} from './ports.ts'
export { runCommand } from './runner.ts'
export { type SelectionInfo, type SelectionRect, selectionInfo } from './selection-info.ts'
export { defaultStrings, type Strings, type SuggestionText } from './strings.ts'

/** The npm name of this package. */
export const packageName = '@belisama/core'
