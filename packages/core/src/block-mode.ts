// SPDX-License-Identifier: CECILL-C
// Block mode's view and keys (ADR 0009, section 3), for the block-actions entry: a node decoration
// marks block mode's block; any input, composition, paste, click, foreign selection change, blur
// or Escape ends it, announced, and the ending key then acts as without block mode. The selection
// is never changed, so typing or composing never replaces the block; nothing here changes the
// document.
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import type { FeatureContext } from './editor.ts'

/** The key of block mode's state: its block's position, or `null` when off. */
type ModeKey = PluginKey<number | null>
type BlockCommands = {
  readonly selectBlock: () => Command
  readonly moveBy: (direction: 'up' | 'down') => Command
  readonly duplicateBlock: () => Command
  readonly deleteBlock: () => Command
}

/** Whether the last transaction ended block mode other than by a command that removed its block. */
const RELEASED = new PluginKey<boolean>('belisama-block-released')

const on = (key: ModeKey, state: EditorState) => (key.getState(state) ?? null) !== null

/** Ends block mode: a change of view state only, not an undo step. */
const release =
  (key: ModeKey): Command =>
  (state, dispatch) => {
    dispatch?.(state.tr.setMeta(key, null).setMeta('addToHistory', false))
    return true
  }

const releaseIn = (key: ModeKey) => (view: EditorView) => {
  if (on(key, view.state)) release(key)(view.state, view.dispatch)
  return false
}

/** Keys that act on the caret: in block mode they end it, then act as usual. */
const CARET_KEY = /^(Arrow\w+|Home|End|PageUp|PageDown|Enter)$/

/**
 * Block mode's decoration, its ends and their announcement. A blur does not end it while `kept`
 * holds, as while the actions menu, outside the editor, has the focus.
 */
export function blockModePlugin(
  key: ModeKey,
  context: FeatureContext,
  kept: (state: EditorState) => boolean = () => false,
): Plugin<boolean> {
  const ends = releaseIn(key)
  return new Plugin<boolean>({
    key: RELEASED,
    state: {
      init: () => false,
      // A command that deletes the block ends block mode with its own announcement.
      apply: (tr, _released, before, after) =>
        on(key, before) && !on(key, after) && !(tr.docChanged && tr.getMeta(key) === null),
    },
    view: () => ({
      update(view, previous) {
        // setEditable(false) updates the view without a transaction: read-only ends block mode.
        if (!view.editable && on(key, view.state)) release(key)(view.state, view.dispatch)
        else if (view.state !== previous && RELEASED.getState(view.state)) {
          context.announce(context.strings.blockReleased())
        }
      },
    }),
    props: {
      decorations(state) {
        const at = key.getState(state) ?? null
        const node = at === null ? null : state.doc.nodeAt(at)
        if (at === null || !node) return null
        const mark = Decoration.node(at, at + node.nodeSize, { class: 'belisama-block-selected' })
        return DecorationSet.create(state.doc, [mark])
      },
      handleKeyDown(view, event) {
        if (event.isComposing || event.keyCode === 229 || view.composing) return false
        const move =
          (event.ctrlKey || event.metaKey) && event.shiftKey && /^Arrow(Up|Down)$/.test(event.key)
        if (!move && CARET_KEY.test(event.key)) ends(view)
        return false
      },
      handleTextInput: (view) => ends(view),
      handleDOMEvents: {
        compositionstart: ends,
        paste: ends,
        mousedown: ends,
        blur: (view) => !kept(view.state) && ends(view),
      },
    },
  })
}

/**
 * The default block keys: Escape enters or ends block mode; Mod-Shift-ArrowUp and -ArrowDown move
 * and Delete and Backspace delete the block in block mode only, where they stay the block's even
 * when refused; Mod-Shift-d duplicates the block always. Shift-F10 and ContextMenu, which open the
 * actions menu, are bound by `block-menu.ts`.
 */
export function blockKeys(key: ModeKey, commands: BlockCommands): Record<string, Command> {
  const inMode =
    (command: Command): Command =>
    (state, dispatch, view) => {
      if (!on(key, state)) return false
      command(state, dispatch, view)
      return true
    }
  const remove = inMode(commands.deleteBlock())
  return {
    Escape: (state, dispatch, view) =>
      on(key, state)
        ? release(key)(state, dispatch)
        : commands.selectBlock()(state, dispatch, view),
    'Mod-Shift-ArrowUp': inMode(commands.moveBy('up')),
    'Mod-Shift-ArrowDown': inMode(commands.moveBy('down')),
    'Mod-Shift-d': commands.duplicateBlock(),
    Delete: remove,
    Backspace: remove,
  }
}
