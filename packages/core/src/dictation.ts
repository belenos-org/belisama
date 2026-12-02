// SPDX-License-Identifier: CECILL-C
// The dictation entry, @belisama/core/dictation (ADR 0005, section 6): text recognised by the
// host is shown as interim text in a widget, never in the document, then committed at a bookmark
// taken from the selection and mapped through every transaction: one transaction and one undo step
// per commit, through the composition guard. belisama never captures audio nor recognises speech.
import type { Node } from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
} from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import type { Outcome } from './composition.ts'
import type { Editor, Feature } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { runCommand } from './runner.ts'

/** What a host does with dictated text; every call returns what the editor did. */
export type DictationController = {
  /**
   * Shows `text` (no line break) in a text widget at the insertion point, replacing the previous
   * interim text; the document does not change. Dropped (`refused`) during a composition, and
   * refused when the document has no textblock to show it in.
   */
  interim(text: string): Outcome
  /**
   * Inserts `text` (not empty, no line break) at the bookmark in one transaction and one undo
   * step, and clears the interim text; queued during a composition.
   */
  commit(text: string): Outcome
  /** Clears the interim text; `refused` when there is none. */
  cancel(): Outcome
  /** Ends the dictation: clears the interim text; every later call is refused. */
  destroy(): Outcome
}

/** Where the next commit goes: a range to replace, or a point (`from === to`). */
type Bookmark = { readonly from: number; readonly to: number }
/** A controller's token; `waiting` while its start is queued behind a composition. */
type Owner = { waiting: boolean }
type Session = { readonly owner: Owner; readonly mark: Bookmark; readonly interim: string }
type Value = Session | null

const KEY = new PluginKey<Value>('belisama-dictation')
const LINE_BREAK = /[\n\r]/

/** A node selection is never replaced: the bookmark is the point after the node. */
const bookmarkOf = ({ from, to }: Selection, node: boolean): Bookmark =>
  node ? { from: to, to } : { from, to }

/**
 * Where text goes: the bookmark in textblocks, or over the whole document (Ctrl+A), which is
 * replaced as typing would; else the nearest text position, after it first.
 */
function placeOf(doc: Node, { from, to }: Bookmark): Bookmark | undefined {
  const whole = from === 0 && to === doc.content.size && from < to
  if (whole || (doc.resolve(from).parent.inlineContent && doc.resolve(to).parent.inlineContent)) {
    return { from, to }
  }
  const $to = doc.resolve(to)
  const near = Selection.findFrom($to, 1, true) ?? Selection.findFrom($to, -1, true)
  return near ? { from: near.from, to: near.from } : undefined
}

/** Where interim text shows: the end of the bookmark, in a textblock; `undefined` without one. */
const shownAt = (doc: Node, { to }: Bookmark): number | undefined =>
  placeOf(doc, { from: to, to })?.to

const sessionOf = (state: EditorState, owner: Owner): Session | undefined => {
  const session = KEY.getState(state)
  return session?.owner === owner ? session : undefined
}

const accepts = (text: unknown, empty: boolean): text is string =>
  typeof text === 'string' && (empty || text !== '') && !LINE_BREAK.test(text)

/** A transaction carrying only the new session, outside the history. */
const only = (state: EditorState, session: Value) =>
  state.tr.setMeta(KEY, { session }).setMeta('addToHistory', false)

function widget(text: string) {
  return (view: EditorView) => {
    const span = view.dom.ownerDocument.createElement('span')
    span.className = 'belisama-dictation-interim'
    span.textContent = text
    return span
  }
}

function plugin(): Plugin<Value> {
  return new Plugin<Value>({
    key: KEY,
    state: {
      init: () => null,
      apply(tr, value) {
        const meta = tr.getMeta(KEY) as { session: Value } | undefined
        if (meta) return meta.session
        if (!value || !tr.docChanged) return value
        // Text typed exactly at the bookmark comes before the dictated text.
        const from = tr.mapping.map(value.mark.from, 1)
        const to = Math.max(from, tr.mapping.map(value.mark.to, -1))
        return { ...value, mark: { from, to } }
      },
    },
    props: {
      decorations(state) {
        const session = KEY.getState(state)
        const at = session?.interim ? shownAt(state.doc, session.mark) : undefined
        if (!session || at === undefined) return null
        const text = session.interim
        return DecorationSet.create(state.doc, [
          Decoration.widget(at, widget(text), { side: -1, key: `dictation:${text}` }),
        ])
      },
    },
  })
}

/** The command that starts a session for `owner`, with a bookmark from the selection. */
const start =
  (owner: Owner): Command =>
  (state, dispatch) => {
    const { selection } = state
    const mark = bookmarkOf(selection, selection instanceof NodeSelection)
    if (dispatch) owner.waiting = false
    dispatch?.(only(state, { owner, mark, interim: '' }))
    return true
  }

/**
 * State-only commands: interim text, cancel and end. Interim is dropped during a composition, and
 * refused where no text position can show it.
 */
const interim =
  (owner: Owner, text: unknown): Command =>
  (state, dispatch, view) => {
    const session = sessionOf(state, owner)
    if (!session || !accepts(text, true) || view?.composing) return false
    if (shownAt(state.doc, session.mark) === undefined) return false
    dispatch?.(only(state, { ...session, interim: text }))
    return true
  }

const cancel =
  (owner: Owner): Command =>
  (state, dispatch) => {
    const session = sessionOf(state, owner)
    if (!session?.interim) return false
    dispatch?.(only(state, { ...session, interim: '' }))
    return true
  }

const end =
  (owner: Owner): Command =>
  (state, dispatch) => {
    if (!sessionOf(state, owner)) return !dispatch && owner.waiting
    dispatch?.(only(state, null))
    return true
  }

/** Inserts `text` at the bookmark, as typing would; the caret follows it if it was there. */
const commit =
  (owner: Owner, text: unknown): Command =>
  (state, dispatch, view) => {
    const session = sessionOf(state, owner)
    const place = session && placeOf(state.doc, session.mark)
    if (!accepts(text, false)) return false
    // Checked while its start waits for a composition to end: queued after it.
    if (!place) return !session && !dispatch && owner.waiting
    if (!dispatch) return true
    const insert: Command = (current, apply) => {
      const { selection } = current
      const tr = current.tr.insertText(text, place.from, place.to)
      // The end of the text: the nearest text position before the mapped end, which is outside
      // any textblock when the whole document was replaced.
      const at = Selection.near(tr.doc.resolve(tr.mapping.map(place.to)), -1).from
      const { from, to } = session.mark
      if (selection.to === to && (selection.from === from || selection instanceof NodeSelection)) {
        tr.setSelection(TextSelection.create(tr.doc, at))
      }
      apply?.(tr.setMeta(KEY, { session: { owner, mark: { from: at, to: at }, interim: '' } }))
      return true
    }
    // One undo step, closed on both sides (ADR 0005, section 6); run at once when the guard
    // replays this command, on the state it was checked on.
    return view ? runCommand(view, 'dictation', insert) !== 'refused' : insert(state, dispatch)
  }

/**
 * The dictation feature for `createEditor({ features })`: its plugin and the commands that
 * `dictation(editor)` runs. No key is bound.
 */
export function dictationFeature(): Feature {
  return {
    name: 'dictation',
    plugins: () => [plugin()],
    commands: {
      dictationStart: start,
      dictationInterim: interim,
      dictationCommit: commit,
      dictationCancel: cancel,
      dictationEnd: end,
    },
  }
}

/**
 * Starts a dictation in an editor created with `dictationFeature()`, with a bookmark taken from
 * the selection; a later controller of the same editor supersedes this one. Throws a
 * `ConfigurationError` without the feature.
 */
export function dictation(editor: Editor): DictationController {
  if (!KEY.get(editor.view.state)) {
    throw new ConfigurationError('dictation: give createEditor({ features: [dictationFeature()] })')
  }
  const owner: Owner = { waiting: false }
  let ended = false
  const run = (name: string, ...args: unknown[]): Outcome =>
    ended || editor.view.isDestroyed ? 'refused' : editor.run(name, owner, ...args)
  owner.waiting = run('dictationStart') === 'queued'
  return {
    interim: (text) => run('dictationInterim', text),
    commit: (text) => run('dictationCommit', text),
    cancel: () => run('dictationCancel'),
    destroy() {
      const outcome = run('dictationEnd')
      ended ||= outcome !== 'refused'
      return outcome
    },
  }
}
