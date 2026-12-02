// SPDX-License-Identifier: CECILL-C
// The suggestions entry, @belisama/core/suggestions (ADR 0005, sections 1 to 5): suggestions are
// data from a person, a rule or a model, checked and held by a plugin, shown as a diff in
// decorations and never changing the document until applied. Each transaction maps them; a
// suggestion whose range no longer holds the slice it was added on is stale until it does again.
import type { Node, Slice } from 'prosemirror-model'
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import type { Mapping } from 'prosemirror-transform'
import { DecorationSet } from 'prosemirror-view'
import type { Feature } from './editor.ts'
import type { NodeJSON } from './json.ts'
import { type Checked, checkSuggestion, type Held, type RefusalReason } from './suggestion-check.ts'
import { decorationsOf, mapPieces, shift } from './suggestion-show.ts'

export type { RefusalReason } from './suggestion-check.ts'

/** A suggestion, as the host gives it; untrusted until checked. */
export type Suggestion = {
  /** Unique among the suggestions held; chosen by the host. */
  readonly id: string
  readonly range: { readonly from: number; readonly to: number }
  /** The text the host saw in the range: `doc.textBetween(from, to, '\n', '\uFFFC')`. */
  readonly expected: string
  readonly replacement:
    | { readonly text: string }
    | { readonly inline: readonly NodeJSON[] }
    | { readonly blocks: readonly NodeJSON[] }
  /** Shown and announced as text, cut to 80 characters, for example "Shorter". */
  readonly label?: string
}

export type SuggestionState = 'pending' | 'applied' | 'ignored' | 'stale'

/** An outcome, reported to the host's `onEvent` from the plugin view. */
export type SuggestionEvent =
  | { readonly id: string; readonly state: 'refused'; readonly reason: RefusalReason }
  | {
      readonly id: string
      readonly state: 'queued' | 'applied' | 'ignored' | 'stale' | 'pending'
    }

/** A held suggestion, as `suggestionsOf` describes it for controls. */
export type SuggestionInfo = {
  readonly id: string
  readonly state: 'pending' | 'stale'
  readonly range: { readonly from: number; readonly to: number }
  readonly label?: string
  /** The text of the range when it was added, leaves as placeholders such as `[image: A cat]`. */
  readonly deletes: string
  /** The text of the replacement, with the same placeholders. */
  readonly inserts: string
  /** Whether the commands act on it when they are given no id. */
  readonly current: boolean
}

export type SuggestionsOptions = {
  /** Receives each outcome once, after the view has been updated. */
  readonly onEvent?: (event: SuggestionEvent) => void
}

type Value = {
  readonly held: readonly Held[]
  /** The outcomes of the last transaction, and of those appended to it. */
  readonly events: readonly SuggestionEvent[]
  readonly decorations: DecorationSet
}

const KEY = new PluginKey<Value>('belisama-suggestions')
const NONE: readonly SuggestionEvent[] = Object.freeze([])

/** The first position from `from` where `kept` lies again, ending before `to`, or -1. */
function search(doc: Node, from: number, to: number, kept: Slice): number {
  for (let at = from; at + kept.size <= to; at++) {
    if (doc.slice(at, at + kept.size).eq(kept)) return at
  }
  return -1
}

/**
 * Maps a suggestion through a change. A pending range keeps out what is typed at its edges; a stale
 * one takes it in, so that a change restoring the kept slice, such as an undo, is found again.
 */
function remap(held: Held, mapping: Mapping, doc: Node): Held {
  const from = mapping.map(held.from, held.stale ? -1 : 1)
  const to = Math.max(from, mapping.map(held.to, held.stale ? 1 : -1))
  const { kept } = held
  const found = held.stale
    ? search(doc, from, to, kept)
    : to - from === kept.size && doc.slice(from, to).eq(kept)
      ? from
      : -1
  if (found >= 0) {
    return { ...held, from: found, to: found + kept.size, stale: false, shown: undefined }
  }
  const shown = mapPieces(held.shown ?? shift(held.pieces, held.from), mapping)
  return { ...held, from, to, stale: true, shown }
}

const render = (held: readonly Held[], doc: Node): DecorationSet =>
  DecorationSet.create(
    doc,
    held.flatMap(({ id, stale, shown, pieces, from }) =>
      decorationsOf(stale && shown ? shown : shift(pieces, from), id, stale),
    ),
  )

function plugin(onEvent: SuggestionsOptions['onEvent']): Plugin<Value> {
  return new Plugin<Value>({
    key: KEY,
    state: {
      init: () => ({ held: [], events: NONE, decorations: DecorationSet.empty }),
      apply(tr, value, _, state) {
        const events: SuggestionEvent[] = []
        let held = value.held
        if (tr.docChanged) {
          held = held.map((one) => {
            const next = remap(one, tr.mapping, tr.doc)
            if (next.stale !== one.stale) {
              events.push({ id: one.id, state: next.stale ? 'stale' : 'pending' })
            }
            return next
          })
        }
        for (const checked of (tr.getMeta(KEY) as readonly Checked[] | undefined) ?? []) {
          if ('held' in checked) {
            held = [...held, checked.held]
            events.push({ id: checked.held.id, state: 'pending' })
          } else {
            events.push({ id: checked.id, state: 'refused', reason: checked.reason })
          }
        }
        // Appended transactions reach the view together with the one they follow.
        const all = tr.getMeta('appendedTransaction') ? [...value.events, ...events] : events
        const next = all.length === 0 ? NONE : all
        if (held === value.held) return next === value.events ? value : { ...value, events: next }
        return { held, events: next, decorations: render(held, state.doc) }
      },
    },
    props: { decorations: (state) => KEY.getState(state)?.decorations },
    view: () => ({
      update(view, previous) {
        const { events } = KEY.getState(view.state) as Value
        if (events !== KEY.getState(previous)?.events) for (const event of events) onEvent?.(event)
      },
    }),
  })
}

/**
 * Adds suggestions: each is checked against the state when the command runs (after a composition,
 * if it was queued) and reported in its own event. One transaction of plugin metadata only, out of
 * the history and without closing its group (ADR 0005, section 4). Refused for an empty list.
 */
const addSuggestions =
  (list: readonly Suggestion[]): Command =>
  (state, dispatch) => {
    const value = KEY.getState(state)
    if (!value || !Array.isArray(list) || list.length === 0) return false
    if (dispatch) {
      const ids = new Set(value.held.map((held) => held.id))
      const checked = list.map((payload: unknown) => checkSuggestion(state, payload, ids))
      dispatch(state.tr.setMeta(KEY, checked).setMeta('addToHistory', false))
    }
    return true
  }

/**
 * The suggestion feature for `createEditor({ features })`: its plugin, and the command
 * `addSuggestions(list)` for `editor.run`. No key is bound (ADR 0005, section 5).
 */
export function suggestions(options: SuggestionsOptions = {}): Feature {
  return {
    name: 'suggestions',
    plugins: () => [plugin(options.onEvent)],
    commands: { addSuggestions },
  }
}

/**
 * The held suggestions in document order (of two starting together, the wider first), with the
 * current one: the innermost holding the caret, else the first. Empty without the plugin.
 */
export function suggestionsOf(state: EditorState): SuggestionInfo[] {
  const held = [...(KEY.getState(state)?.held ?? [])].sort((a, b) => a.from - b.from || b.to - a.to)
  const { head } = state.selection
  const current =
    held
      .filter((one) => one.from <= head && head <= one.to)
      .reduce<Held | undefined>(
        (best, one) => (best && best.to - best.from <= one.to - one.from ? best : one),
        undefined,
      ) ?? held[0]
  return held.map((one) => ({
    id: one.id,
    state: one.stale ? 'stale' : 'pending',
    range: { from: one.from, to: one.to },
    ...(one.label !== undefined && { label: one.label }),
    deletes: one.deletes,
    inserts: one.inserts,
    current: one === current,
  }))
}
