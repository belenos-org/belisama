// SPDX-License-Identifier: CECILL-C
// @belisama/vue: the Vue 3 adapter of the belisama editor (ADR 0008).
export { BelisamaEditor, type BelisamaEditorOptions } from './editor.ts'
export {
  BelisamaSlashMenu,
  type MenuAnchor,
  type SlashMenuBinding,
  type SlashMenuHandle,
  useSlashMenu,
} from './menu.ts'
export {
  NodeViewContent,
  type NodeViewProps,
  type VueNodeView,
  type VueNodeViewOptions,
  vueNodeView,
} from './node-view.ts'
export {
  BelisamaSelectionToolbar,
  type SelectionToolbarHandle,
  type SelectionToolbarState,
  useSelectionToolbar,
} from './selection-toolbar.ts'
export {
  type BlockState,
  type CommandCall,
  type EditorBinding,
  type EditorStateHandle,
  type ToolbarState,
  toolbarState,
  useEditorState,
} from './state.ts'
