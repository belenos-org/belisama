// SPDX-License-Identifier: CECILL-C
// The block-actions entry, @belisama/core/block-actions (ADR 0009, sections 1 and 2): commands
// that select, move, duplicate and delete a top-level block, each one undo step through the
// composition guard, refused in read-only and for a block the host protects, and announced.
import type { Node } from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from 'prosemirror-state'
import {
  type DragController,
  dragController,
  type HandleOptions,
  handlePlugin,
} from './block-handle.ts'
import {
  type BlockMenuController,
  type BlockMenuOptions,
  checkItems,
  menuController,
  menuKeys,
  menuOpen,
  menuPlugin,
} from './block-menu.ts'
import { blockKeys, blockModePlugin } from './block-mode.ts'
import { nodeRefusal } from './definitions.ts'
import type { Editor, Feature, FeatureContext } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { runCommand } from './runner.ts'
import type { Strings } from './strings.ts'

export {
  type DragController,
  dropBoundary,
  type HandleOptions,
  type HandleState,
} from './block-handle.ts'
export type {
  BlockMenuController,
  BlockMenuItem,
  BlockMenuItemState,
  BlockMenuOptions,
  BlockMenuState,
} from './block-menu.ts'

export type BlockActionsOptions = HandleOptions &
  BlockMenuOptions & {
    /** Whether a block may be moved, duplicated or deleted; every block by default. */
    readonly movable?: (node: Node) => boolean
    /** `false` binds none of the default block keys (ADR 0009, section 3); the commands stay. */
    readonly keys?: false
  }

/** What `blockActions(editor)` returns: the handle's drag and the actions menu (ADR 0009). */
export type BlockActionsController = DragController & BlockMenuController

/** Block mode: the position of its block, mapped through every transaction; `null` when off. */
type Mode = number | null
type Spec = { readonly context: FeatureContext; readonly movable: (node: Node) => boolean }
/** The block a command acts on, in the state it was found in. */
type Block = { readonly index: number; readonly pos: number; readonly node: Node }
/** A change to dispatch and its announcement; a text alone is a refusal to announce. */
type Plan = { readonly tr: Transaction; readonly text: string } | string | undefined

const KEY = new PluginKey<Mode>('belisama-block-actions')

const specOf = (state: EditorState) => KEY.get(state)?.spec as Spec | undefined
const isIndex = (value: unknown, last: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= last
const posAt = (state: EditorState, index: number) => state.doc.resolve(0).posAtIndex(index)

/** Block mode's block, else the top-level node that holds the selection's head. */
function blockOf(state: EditorState): Block {
  const mode = KEY.getState(state)
  const { doc } = state
  const { selection } = state
  // A node selection's head is after its node.
  const at = mode ?? (selection instanceof NodeSelection ? selection.from : selection.head)
  const index = Math.min(doc.resolve(at).index(0), doc.childCount - 1)
  return { index, pos: posAt(state, index), node: doc.child(index) }
}

/**
 * The block, whose copy or new place starts at `to` in `tr`, takes the selection with it when the
 * selection's head was in it, at the same offset; block mode follows it when it was on.
 */
function follow(state: EditorState, tr: Transaction, block: Block, to: number): Transaction {
  const end = block.pos + block.node.nodeSize
  const inside = (pos: number) => pos >= block.pos && pos <= end
  const shift = (pos: number) => tr.doc.resolve(pos + to - block.pos)
  const { selection } = state
  if (selection instanceof NodeSelection && inside(selection.from)) {
    tr.setSelection(new NodeSelection(shift(selection.from)))
  } else if (inside(selection.head)) {
    const anchor = inside(selection.anchor) ? selection.anchor : selection.head
    tr.setSelection(TextSelection.between(shift(anchor), shift(selection.head)))
  }
  return tr.setMeta(KEY, KEY.getState(state) === null ? null : to).scrollIntoView()
}

/** Moves the block to `boundary`, counted before it is removed; not its own boundaries. */
function moveTo(state: EditorState, block: Block, boundary: unknown, strings: Strings): Plan {
  const count = state.doc.childCount
  const { index, pos, node } = block
  if (!isIndex(boundary, count) || boundary === index || boundary === index + 1) return undefined
  const tr = state.tr.delete(pos, pos + node.nodeSize)
  const to = tr.mapping.map(posAt(state, boundary))
  tr.insert(to, node)
  const position = boundary < index ? boundary + 1 : boundary
  return { tr: follow(state, tr, block, to), text: strings.blockMoved(position, count) }
}

/** Inserts a copy of the block at `boundary`; refused when `nodeRefusal` refuses the copy. */
function duplicate(state: EditorState, block: Block, boundary: unknown, strings: Strings): Plan {
  const count = state.doc.childCount
  if (!isIndex(boundary, count) || nodeRefusal(block.node) !== null) return undefined
  const to = posAt(state, boundary)
  const tr = follow(state, state.tr.insert(to, block.node), block, to)
  return { tr, text: strings.blockDuplicated(boundary + 1, count + 1) }
}

/** Deletes the block; the caret goes to the next block, or the previous one; block mode ends. */
function remove(state: EditorState, block: Block, strings: Strings): Plan {
  const { doc, schema } = state
  const { index, pos, node } = block
  if (doc.childCount === 1) {
    const empty = (schema.nodes.paragraph ?? doc.type.contentMatch.defaultType)?.createAndFill()
    if (!empty) return undefined
    const tr = state.tr.replaceWith(0, doc.content.size, empty)
    return {
      tr: tr.setSelection(Selection.atStart(tr.doc)).setMeta(KEY, null),
      text: strings.blockDeleted(1),
    }
  }
  const tr = state.tr.delete(pos, pos + node.nodeSize)
  const at = index < doc.childCount - 1 ? pos : pos - doc.child(index - 1).nodeSize
  tr.setSelection(Selection.near(tr.doc.resolve(at), 1))
    .setMeta(KEY, null)
    .scrollIntoView()
  return { tr, text: strings.blockDeleted(doc.childCount - 1) }
}

/**
 * A command on the block of the state it runs on: refused in read-only and for a block that
 * `movable` rejects (announcing `blockProtected`); dispatched as one undo step through the composition guard, then announced.
 * A refusal with a text is announced when the command is run with `dispatch`, as a key runs it.
 */
const blockCommand =
  (name: string, plan: (state: EditorState, block: Block, strings: Strings) => Plan): Command =>
  (state, dispatch, view) => {
    const spec = specOf(state)
    if (!spec || view?.editable === false) return false
    const planOf = (current: EditorState) => {
      const block = blockOf(current)
      const { strings } = spec.context
      return spec.movable(block.node) ? plan(current, block, strings) : strings.blockProtected()
    }
    const first = planOf(state)
    if (typeof first === 'string' && dispatch) spec.context.announce(first)
    if (typeof first !== 'object') return false
    if (!dispatch) return true
    const apply: Command = (current, send) => {
      const planned = current === state ? first : planOf(current)
      if (typeof planned !== 'object') return false
      if (send) {
        send(planned.tr)
        spec.context.announce(planned.text)
      }
      return true
    }
    // One undo step, closed on both sides; run at once when the guard replays this command.
    return view ? runCommand(view, name, apply) !== 'refused' : apply(state, dispatch)
  }

/** Moves the block by one place, or announces why it cannot. */
const moveBy = (direction: 'up' | 'down') =>
  blockCommand(direction === 'up' ? 'moveBlockUp' : 'moveBlockDown', (state, block, strings) => {
    const last = direction === 'up' ? 0 : state.doc.childCount - 1
    if (block.index === last) return strings.blockNotMoved(direction)
    return moveTo(state, block, block.index + (direction === 'up' ? -1 : 2), strings)
  })

/** Inserts a copy of the block after it, or at `boundary`. */
const duplicateBlock = (boundary?: unknown) =>
  blockCommand('duplicateBlock', (state, block, strings) =>
    duplicate(state, block, boundary ?? block.index + 1, strings),
  )

const deleteBlock = () => blockCommand('deleteBlock', remove)

/** Enters block mode on the block at `index`, or on the block of the selection; announced. */
const selectBlock =
  (index?: unknown): Command =>
  (state, dispatch, view) => {
    const spec = specOf(state)
    const count = state.doc.childCount
    const at = index === undefined ? blockOf(state).index : index
    if (!spec || view?.editable === false || !isIndex(at, count - 1)) return false
    if (dispatch) {
      dispatch(state.tr.setMeta(KEY, posAt(state, at)).setMeta('addToHistory', false))
      spec.context.announce(spec.context.strings.blockSelected(at + 1, count))
    }
    return true
  }

/** Moves the block to `boundary`. */
const moveBlockTo = (boundary?: unknown) =>
  blockCommand('moveBlockTo', (state, block, strings) => moveTo(state, block, boundary, strings))

function plugin(context: FeatureContext, movable: (node: Node) => boolean): Plugin<Mode> {
  return new Plugin<Mode>({
    key: KEY,
    context,
    movable,
    state: {
      init: () => null,
      apply(tr, mode) {
        const meta: Mode | undefined = tr.getMeta(KEY)
        if (meta !== undefined) return meta
        // A selection set by anyone else ends block mode; so does the deletion of its block.
        if (mode === null || tr.selectionSet) return null
        const mapped = tr.mapping.mapResult(mode, 1)
        return mapped.deletedAfter ? null : mapped.pos
      },
    },
  })
}

/**
 * The block-actions feature for `createEditor({ features })`: block mode, the block commands, the
 * actions menu and their default keys. Throws a `ConfigurationError` for an item id given twice.
 */
export function blockActionsFeature(options: BlockActionsOptions = {}): Feature {
  const movable = options.movable ?? (() => true)
  checkItems(options.items)
  const menu = {
    blockIndex: (state: EditorState) => blockOf(state).index,
    mode: (state: EditorState) => (KEY.getState(state) ?? null) !== null,
    select: selectBlock,
    keys: options.keys !== false,
    handle: options.onHandle !== undefined,
  }
  return {
    name: 'block-actions',
    plugins: (context) => [
      plugin(context, movable),
      blockModePlugin(KEY, context, menuOpen),
      handlePlugin(context, options, {
        blockIndex: (state) => blockOf(state).index,
        movable,
        select: selectBlock,
        move: moveBlockTo,
        copy: duplicateBlock,
        expanded: menuOpen,
      }),
      menuPlugin(context, options, menu),
    ],
    commands: {
      selectBlock,
      moveBlockUp: () => moveBy('up'),
      moveBlockDown: () => moveBy('down'),
      moveBlockTo,
      duplicateBlock,
      deleteBlock,
    },
    ...(options.keys !== false && {
      keymap: {
        ...blockKeys(KEY, { selectBlock, moveBy, duplicateBlock, deleteBlock }),
        ...menuKeys(selectBlock),
      },
    }),
  }
}

/**
 * The block actions of an editor created with `blockActionsFeature()`. Throws a
 * `ConfigurationError` without the feature.
 */
export function blockActions(editor: Editor): BlockActionsController {
  if (!KEY.get(editor.view.state)) {
    throw new ConfigurationError(
      'blockActions: give createEditor({ features: [blockActionsFeature()] })',
    )
  }
  return { ...dragController(editor.view), ...menuController(editor.view) }
}
