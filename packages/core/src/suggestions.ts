// SPDX-License-Identifier: CECILL-C
// The suggestions entry, @belisama/core/suggestions (ADR 0005, sections 1 to 5): suggestions are
// data from a person, a rule or a model, checked and held by a plugin, shown as a diff in
// decorations and never changing the document until applied. Each transaction maps them; a
// suggestion whose range no longer holds the slice it was added on is stale until it does again.
// Applying is one undo step through the composition guard; ignoring and moving between them are
// state-only. No key is bound: hosts bind their own (ADR 0005, section 5).
import type { Node, Slice } from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from 'prosemirror-state'
import { type Mapping, ReplaceStep } from 'prosemirror-transform'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { Feature, FeatureContext } from './editor.ts'
import type { NodeJSON } from './json.ts'
import { runCommand } from './runner.ts'
import {
  type Checked,
  checkSuggestion,
  cut,
  type Held,
  type RefusalReason,
} from './suggestion-check.ts'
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
  /** A queued apply refused when it ran, because the suggestion had become stale meanwhile. */
  | { readonly id: string; readonly state: 'refused'; readonly reason: 'stale' }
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
  /**
   * Whether the commands act on it when they are given no id: the one last reached by
   * `nextSuggestion` or `previousSuggestion` while the caret is still in it, else the innermost one
   * holding the caret, else the first.
   */
  readonly current: boolean
}

export type SuggestionsOptions = {
  /** Receives each outcome once, after the view has been updated. */
  readonly onEvent?: (event: SuggestionEvent) => void
}

/** Where `nextSuggestion` or `previousSuggestion` put the caret, and for which suggestion. */
type Reached = { readonly id: string; readonly at: number }

type Value = {
  readonly held: readonly Held[]
  /** The outcomes of the last transaction, and of those appended to it. */
  readonly events: readonly SuggestionEvent[]
  readonly decorations: DecorationSet
  /** Kept while the caret stays in that suggestion, or where it was put. */
  readonly reached?: Reached | undefined
}

/** What the commands tell the plugin, as a transaction's metadata. */
type Meta = {
  readonly add?: readonly Checked[]
  readonly remove?: readonly string[]
  readonly as?: 'applied' | 'ignored'
  readonly reached?: Reached
  /** A queued apply found the suggestion stale. */
  readonly refused?: string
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

/** For a range reduced to a point: the changes of `mapping` around it, where its text may be back. */
function around(mapping: Mapping, at: number): [number, number] {
  let from = at
  let to = at
  mapping.maps.forEach((map, index) => {
    const rest = mapping.slice(index + 1)
    map.forEach((_oldStart, _oldEnd, start, end) => {
      const [left, right] = [rest.map(start, -1), rest.map(end, 1)]
      if (left <= to && right >= from) [from, to] = [Math.min(from, left), Math.max(to, right)]
    })
  })
  return [from, to]
}

/**
 * Maps a suggestion through a change. A pending range keeps out what is typed at its edges; a stale
 * one takes it in, so that a change restoring the kept slice, such as an undo, is found again.
 */
function remap(held: Held, mapping: Mapping, doc: Node): Held {
  const from = mapping.map(held.from, held.stale ? -1 : 1)
  const to = Math.max(from, mapping.map(held.to, held.stale ? 1 : -1))
  const { kept } = held
  // A stale range reduced to a point looks for its text in the changes around it (an undo).
  const [start, end] = held.stale && from === to ? around(mapping, from) : [from, to]
  const found = held.stale
    ? search(doc, start, end, kept)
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

const holds = (one: Held, head: number) => one.from <= head && head <= one.to

/** Whether applying `one` now would replace exactly the slice it was added on. */
const fresh = (doc: Node, one: Held) =>
  !one.stale && one.to - one.from === one.kept.size && doc.slice(one.from, one.to).eq(one.kept)

/** The pending suggestions, in descending position (of two starting together, the wider first). */
const pendingOf = (state: EditorState): Held[] =>
  (KEY.getState(state)?.held ?? [])
    .filter((one) => fresh(state.doc, one))
    .sort((a, b) => b.from - a.from || b.to - a.to)

/**
 * The held suggestions in document order (of two starting together, the wider first), the current
 * one, and whether the caret is in it.
 */
function focusOf(state: EditorState): {
  list: Held[]
  current?: Held | undefined
  inside: boolean
} {
  const value = KEY.getState(state)
  const list = [...(value?.held ?? [])].sort((a, b) => a.from - b.from || b.to - a.to)
  const reached = list.find((one) => one.id === value?.reached?.id) // kept only while inside
  const { head } = state.selection
  const current =
    reached ??
    list
      .filter((one) => holds(one, head))
      .reduce<Held | undefined>(
        (best, one) => (best && best.to - best.from <= one.to - one.from ? best : one),
        undefined,
      )
  return { list, current: current ?? list[0], inside: current !== undefined }
}

/** The suggestion `id` names, or the current one when it is undefined. */
function targetOf(state: EditorState, id: unknown): Held | undefined {
  if (id === undefined) return focusOf(state).current
  return typeof id === 'string' ? KEY.getState(state)?.held.find((one) => one.id === id) : undefined
}

/** Whether two ranges share text, or are the same insertion point. */
const overlaps = (a: Held, b: Held) =>
  (a.from < b.to && b.from < a.to) || (a.from === b.from && a.to === b.to)

function apply(tr: Transaction, value: Value, state: EditorState): Value {
  const meta = tr.getMeta(KEY) as Meta | undefined
  const events: SuggestionEvent[] = []
  let held = value.held
  if (meta?.remove) {
    const gone = new Set(meta.remove)
    held = held.filter((one) => !gone.has(one.id))
    for (const id of meta.remove) events.push({ id, state: meta.as ?? 'ignored' })
  }
  if (meta?.refused !== undefined)
    events.push({ id: meta.refused, state: 'refused', reason: 'stale' })
  if (tr.docChanged) {
    held = held.map((one) => {
      const next = remap(one, tr.mapping, tr.doc)
      if (next.stale !== one.stale)
        events.push({ id: one.id, state: next.stale ? 'stale' : 'pending' })
      return next
    })
  }
  for (const checked of meta?.add ?? []) {
    if ('held' in checked) {
      held = [...held, checked.held]
      events.push({ id: checked.held.id, state: 'pending' })
    } else {
      events.push({ id: checked.id, state: 'refused', reason: checked.reason })
    }
  }
  // The reached suggestion stays current while the caret is in it, or where it was put.
  let reached = meta?.reached ?? value.reached
  if (reached) {
    const at = meta?.reached ? reached.at : tr.mapping.map(reached.at)
    const { id } = reached
    const one = held.find((candidate) => candidate.id === id)
    const head = tr.selection.head
    reached = one && (holds(one, head) || head === at) ? { id, at } : undefined
    if (reached?.at === value.reached?.at && id === value.reached?.id) reached = value.reached
  }
  // Appended transactions reach the view together with the one they follow.
  const all = tr.getMeta('appendedTransaction') ? [...value.events, ...events] : events
  const next = all.length === 0 ? NONE : all
  if (held === value.held && next === value.events && reached === value.reached) return value
  const decorations = held === value.held ? value.decorations : render(held, state.doc)
  return { held, events: next, decorations, reached }
}

/** What the plugin view announces after an update, in one text. */
function announcement(
  view: { state: EditorState },
  previous: EditorState,
  strings: FeatureContext['strings'],
): string {
  const { events } = KEY.getState(view.state) as Value
  const parts: string[] = []
  if (events !== KEY.getState(previous)?.events) {
    const count = (state: string) => events.filter((event) => event.state === state).length
    const stale =
      count('stale') +
      events.filter((event) => 'reason' in event && event.reason === 'stale').length
    if (count('applied') > 0) parts.push(strings.suggestionsApplied(count('applied')))
    if (count('ignored') > 0) parts.push(strings.suggestionsIgnored(count('ignored')))
    if (stale > 0) parts.push(strings.suggestionsStale(stale))
  }
  const now = focusOf(view.state)
  const before = focusOf(previous)
  if (now.inside && now.current && !(before.inside && before.current?.id === now.current.id)) {
    const { label, deletes, inserts, stale } = now.current
    parts.push(
      strings.suggestionEntered({
        label: label ?? '',
        deletes: cut(deletes),
        inserts: cut(inserts),
        stale,
      }),
    )
  }
  return parts.join(' ')
}

function plugin(onEvent: SuggestionsOptions['onEvent'], context: FeatureContext): Plugin<Value> {
  return new Plugin<Value>({
    key: KEY,
    state: {
      init: () => ({ held: [], events: NONE, decorations: DecorationSet.empty }),
      apply: (tr, value, _, state) => apply(tr, value, state),
    },
    props: {
      decorations(state) {
        const value = KEY.getState(state)
        const { current, inside } = focusOf(state)
        if (!value || !inside || !current || current.from === current.to) return value?.decorations
        const mark = Decoration.inline(current.from, current.to, {
          class: 'belisama-suggestion-current',
        })
        return value.decorations.add(state.doc, [mark])
      },
    },
    view: () => ({
      update(view, previous) {
        const { events } = KEY.getState(view.state) as Value
        if (events !== KEY.getState(previous)?.events) for (const event of events) onEvent?.(event)
        const text = announcement(view, previous, context.strings)
        if (text !== '') context.announce(text)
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
      const add = list.map((payload: unknown) => checkSuggestion(state, payload, ids))
      dispatch(state.tr.setMeta(KEY, { add } satisfies Meta).setMeta('addToHistory', false))
    }
    return true
  }

/** A transaction of plugin metadata only, out of the history and without closing its group. */
const only = (state: EditorState, meta: Meta) =>
  state.tr.setMeta(KEY, meta).setMeta('addToHistory', false)

/**
 * Replaces the ranges of the pending suggestions among `ids` (all of them without), in descending
 * position, skipping those that overlap one already taken: one transaction.
 */
const replacing =
  (ids?: readonly string[]): Command =>
  (state, dispatch) => {
    const tr = state.tr
    const taken: string[] = []
    const done: Held[] = []
    for (const one of pendingOf(state)) {
      if ((ids && !ids.includes(one.id)) || done.some((other) => overlaps(one, other))) continue
      const from = tr.mapping.map(one.from, -1)
      if (tr.maybeStep(new ReplaceStep(from, tr.mapping.map(one.to, -1), one.slice)).failed)
        continue
      taken.push(one.id)
      done.push(one)
    }
    if (taken.length === 0) return false
    dispatch?.(tr.setMeta(KEY, { remove: taken, as: 'applied' } satisfies Meta).scrollIntoView())
    return true
  }

/** Ignores one suggestion, pending or stale: state-only. */
const ignoreSuggestion = (id?: string): Command => {
  let bound: unknown = id // the current one when first checked: a queued call keeps it
  return (state, dispatch) => {
    const held = targetOf(state, bound)
    bound ??= held?.id
    if (!held) return false
    dispatch?.(only(state, { remove: [held.id], as: 'ignored' }))
    return true
  }
}

/** Ignores every pending suggestion: state-only. */
const ignoreAll = (): Command => (state, dispatch) => {
  const ids = pendingOf(state).map((one) => one.id)
  if (ids.length === 0) return false
  dispatch?.(only(state, { remove: ids, as: 'ignored' }))
  return true
}

/** Puts the caret in the next or previous suggestion, wrapping around: a selection change only. */
const moving = (step: 1 | -1) => (): Command => (state, dispatch) => {
  const { list, current, inside } = focusOf(state)
  const { head } = state.selection
  let index = -1
  if (inside && current) index = (list.indexOf(current) + step + list.length) % list.length
  else if (step === 1) index = list.findIndex((one) => one.from > head)
  else index = list.findLastIndex((one) => one.from < head)
  const target = list[index] ?? list[step === 1 ? 0 : list.length - 1]
  if (!target || (inside && target === current)) return false
  if (dispatch) {
    const $from = state.doc.resolve(target.from)
    const selection = $from.parent.inlineContent
      ? TextSelection.create(state.doc, target.from)
      : Selection.near($from, 1)
    const reached = { id: target.id, at: selection.head }
    dispatch(only(state, { reached }).setSelection(selection).scrollIntoView())
  }
  return true
}

/**
 * The suggestion feature for `createEditor({ features })`: its plugin, and the commands
 * `addSuggestions`, `applySuggestion`, `ignoreSuggestion`, `applyAll`, `ignoreAll`,
 * `nextSuggestion` and `previousSuggestion` for `editor.run`. No key is bound (ADR 0005, section 5).
 */
export function suggestions(options: SuggestionsOptions = {}): Feature {
  const { onEvent } = options
  const queued = (ids: readonly (string | undefined)[]) => {
    for (const id of ids) if (id !== undefined) onEvent?.({ id, state: 'queued' })
  }
  /** Runs `change` as one undo step through the guard of the editor owning `view`, if any. */
  const run = (
    name: string,
    ids: readonly string[],
    change: Command,
    ...[state, dispatch, view]: Parameters<Command>
  ) => {
    if (!view) return change(state, dispatch)
    const outcome = runCommand(view, name, change)
    if (outcome === 'queued') queued(ids)
    return outcome !== 'refused'
  }

  /** Applies one pending suggestion; a stale one is refused, and reported when the call was queued. */
  const applySuggestion = (id?: string): Command => {
    let bound: unknown = id // the current one when first checked: a queued call keeps it
    return (state, dispatch, view) => {
      const held = targetOf(state, bound)
      bound ??= held?.id
      if (!held) return false
      const ok = fresh(state.doc, held)
      if (!dispatch || !ok) {
        if (dispatch) dispatch(only(state, { refused: held.id }))
        return ok
      }
      return run(
        `applySuggestion:${held.id}`,
        [held.id],
        replacing([held.id]),
        state,
        dispatch,
        view,
      )
    }
  }

  /** Applies every pending suggestion that overlaps none already taken: one undo step. */
  const applyAll = (): Command => (state, dispatch, view) => {
    const ids = pendingOf(state).map((one) => one.id)
    if (!replacing()(state)) return false
    return dispatch ? run('applyAll', ids, replacing(), state, dispatch, view) : true
  }

  return {
    name: 'suggestions',
    plugins: (context) => [plugin(onEvent, context)],
    commands: {
      addSuggestions,
      applySuggestion,
      ignoreSuggestion,
      applyAll,
      ignoreAll,
      nextSuggestion: moving(1),
      previousSuggestion: moving(-1),
    },
    onQueued(name, args, state) {
      if (name === 'applyAll' || name === 'ignoreAll') queued(pendingOf(state).map((one) => one.id))
      if (name === 'applySuggestion' || name === 'ignoreSuggestion') {
        queued([targetOf(state, args[0])?.id])
      }
    },
  }
}

/**
 * The held suggestions in document order (of two starting together, the wider first), with the
 * current one. Empty without the plugin.
 */
export function suggestionsOf(state: EditorState): SuggestionInfo[] {
  const { list, current } = focusOf(state)
  return list.map((one) => ({
    id: one.id,
    state: one.stale ? 'stale' : 'pending',
    range: { from: one.from, to: one.to },
    ...(one.label !== undefined && { label: one.label }),
    deletes: one.deletes,
    inserts: one.inserts,
    current: one === current,
  }))
}
