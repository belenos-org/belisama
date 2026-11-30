# ADR 0005 — Suggestions, dictation and the optional AI package (M5)

- **Status:** **Proposed** on 2026-11-30 at 16:50 CET (plan task M5-T1). M5 starts with this ADR at the maintainer's request of 16:36 ("as soon as possible"); its implementation starts once he accepts it. Two questions are his (section 9).
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** the SDK-free suggestion and dictation mechanisms (new entry points of `packages/core`), the optional package `@belisama/ai`, and what `@belisama/vue` consumes for its suggestion controls (written by the maintainer).
- **Sources:** [requirements](../context/requirements.md) E5 and E6; [design](../context/design.md) (reuse table, *Suggestion model*, *Dictation model*, invariants 1 to 3, open questions 4, 5 and 9); AGENTS.md principles 4, 6, 7, 9 to 13; [ADR 0003](0003-core-design.md) (entry points, composition guard, strings, announcements); [ADR 0004](0004-blocks-design.md) (`runCommand`, `nodeRefusal`, untrusted content); the npm registry, the READMEs of `prosemirror-changeset` 2.4.6 and `@handlewithcare/prosemirror-suggest-changes` 0.1.8, the sources of lugos at `10cc7f6`, and MDN's `SpeechRecognition` page, all read on 2026-11-30 ([facts §1k](../context/facts.md#1k-suggestion-libraries-lugos-ports-and-speech-recognition-checked-for-adr-0005-2026-11-30-1650-cet)).

## Context

E5 asks for suggestions reviewed as a diff — see what would change, then apply or ignore — and E6 for dictation at the cursor. Both are where the toll sits in other editor kits (README, *Why another editor?*). The design already proposes a suggestion type, its states and steps, and a dictation model; it leaves three questions to this ADR: the shape of a replacement, the undo granularity of dictation, and what lives in `core` rather than in the AI package.

What the sources show:

1. **Diff.** `prosemirror-changeset` 2.4.6 (MIT, published 2026-11-02, one dependency, `prosemirror-transform`) turns a document and a list of step maps into insertions and deletions: `ChangeSet.create(doc).addSteps(newDoc, maps, data).changes`, each `Change` with `fromA`/`toA` in the old document, `fromB`/`toB` in the new one; `simplifyChanges` widens mixed changes to whole words.
2. **Persistent suggestion marks.** `@handlewithcare/prosemirror-suggest-changes` 0.1.8 (MIT, last release 2025-11-18) stores suggestions as `insertion`, `deletion` and `modification` marks **in the document**, and needs them in the schema, including on `doc`. `@manuscripts/track-changes-plugin` 2.4.0 (Apache-2.0) pins older ProseMirror modules exactly (`prosemirror-view` 1.41.0), which would install a second copy. `prosemirror-suggestion-mode` 1.0.79 stopped after one month of releases.
3. **lugos.** All ten packages are `0.0.0`, private and unpublished; its milestones M0 to M4 are accepted. Its ports: `ModelPort` (`stream(request)`, always streaming), `TranscriptionPort` (`transcribe({ audio, mediaType, language?, signal })` → `{ text, segments, language? }`, a whole clip, no interim results), structured output through an agent's `output` schema. `@lugos/hitl` approves tool calls in agent runs, not document edits.
4. **Speech recognition.** MDN: "On some browsers, speech recognition uses a server-based recognition engine by default. Your audio is sent to a web service". It is not Baseline.
5. **The first consumer** calls its AI provider from its back end only (requirements, context).

## Decisions

### 1. Where things live

- **The mechanisms are not AI.** A suggestion may come from a person, a rule or a model; dictated text comes from a recogniser the host runs. Both are typed data that `core` validates and applies. They live in **`core`, behind two new entry points**, so that the main entry does not grow and a host that does not use them does not load them:
  - `@belisama/core/suggestions`: the suggestion plugin, its commands and its state;
  - `@belisama/core/dictation`: the dictation plugin and its controller.
- **Rejected:** a separate non-AI package (`@belisama/review`): a fourth package for two plugins that need `core`'s guard, validators and announcer; and putting them in `@belisama/ai`: `@belisama/vue` could not offer controls without depending on the AI package, and suggestions from people would need an AI package.
- `core` gains one dependency, **`prosemirror-changeset`**, used only by `./suggestions` (MIT; its only dependency, `prosemirror-transform`, is already pinned). `dependency-graph.json` and ADR 0002's list of approved modules grow by this one module.
- **`@belisama/ai`** (section 7) holds only what involves a model or a recogniser: turning a model's structured answer into suggestions, and a transcript into dictation. It is optional; nothing else depends on it.

### 2. The suggestion, as data

```ts
interface Suggestion {
  id: string                       // unique among pending suggestions, chosen by the host
  range: { from: number; to: number }
  expected?: string                // the text the host saw in the range (textBetween with '\n' between blocks)
  replacement: { text: string } | { content: readonly NodeJSON[] }
  label?: string                   // shown and announced, e.g. "Shorter"
}
type SuggestionState = 'pending' | 'applied' | 'ignored' | 'stale'
```

- **Replacement shape** (design question 4): **both**. `text` is inserted with the marks found at `from`; `content` is a fragment of node JSON, validated by the same path as a loaded document (schema, validators, resources, link protocols). Most model answers are text; fragments let a host suggest a list or a heading without a second format later.
- **Anchoring.** `baseVersion` in the design is replaced by **`expected`**: ProseMirror cannot map a position from an arbitrary past version without keeping every step, but a host can always say what text it saw. A suggestion whose range does not hold `expected` when it is added is refused as `stale`. Hosts and the AI package anchor by text (section 7), never by trusting a model's positions.
- **Untrusted** (principle 11). The payload is parsed, never trusted: a range outside the document or across an isolating node's boundary, a fragment that does not fit at the range, raw HTML (only text and node JSON exist), a hostile link, or a duplicate id refuses the suggestion with a typed reason; it is never shown.

### 3. Showing, mapping and staleness

- **Show** (invariant 1): the plugin applies the replacement to a scratch transaction, never dispatched, and gives its step maps to `ChangeSet.create(doc).addSteps(...)`, then `simplifyChanges`. Deleted spans become **inline decorations** on the current text (class `belisama-suggestion-deleted`); inserted spans become **widget decorations** rendering the inserted slice with the editor's serializer (class `belisama-suggestion-inserted`). The document is never changed by adding, showing, mapping or ignoring.
- **Map:** each transaction maps pending ranges. A step that touches a pending range (any change inside it, or its deletion) makes that suggestion **stale**: still shown, with class `belisama-suggestion-stale`, but it cannot be applied; the host may replace it.
- Overlapping pending suggestions are allowed; applying one makes the overlapping others stale.

### 4. Apply, ignore and outcomes

- **Apply** (invariant 2): one transaction replaces the range, through `runCommand`, so it is **one undo step**, and it waits for `compositionend` when a composition is running (invariant 3, principle 9): the outcome `queued` then `done`, or `refused` if the suggestion became stale meanwhile.
- **Ignore:** removes the decorations; the document is untouched.
- **Outcomes:** `onSuggestion?: (event: { id; state: 'applied' | 'ignored' | 'stale' }) => void`, so that the host can log the choice. Who may accept a suggestion is the host's policy (principle 12): it can hide the controls or refuse in `validate`.
- **Undoing an applied suggestion** restores the text; the suggestion does not come back (it was applied). This keeps history simple; a host that wants it back adds it again.

### 5. Keyboard, focus and announcements

- Commands, all headless and run through `editor.run`/`editor.can` like the others: `addSuggestions(list)`, `applySuggestion(id)`, `ignoreSuggestion(id)`, `nextSuggestion`, `previousSuggestion` (move the caret to the next or previous pending suggestion and select its range), `applyAll` and `ignoreAll` (each one transaction).
- **Default keys** (overridable by the host's keymap): `Mod-Alt-ArrowDown` / `Mod-Alt-ArrowUp` for next and previous, `Mod-Alt-Enter` to apply and `Mod-Alt-Backspace` to ignore the suggestion at the caret. To be checked against AZERTY and screen-reader shortcuts in M5's manual check, as the heading keys were.
- **Announcements** through `core`'s polite live region: when the caret enters a suggestion ("Suggestion: Shorter. 1 deletion, 1 insertion."), and on apply, ignore and staleness. The texts are new entries of `Strings`, with English defaults.
- **State for adapters:** `suggestionsOf(state)` returns the pending, stale and current suggestions with their ranges and counts, so that `@belisama/vue` (the maintainer's code) and other hosts render controls — Apply and Ignore buttons, a list — with real buttons, never inside the editable text. Focus returns to the editor after a control is used.
- **Styles:** the decorations use component tokens read from semantic ones (`--belisama-suggestion-deleted-*`, `--belisama-suggestion-inserted-*`), not colour alone: deletions are struck through, insertions underlined, so that the difference survives high-contrast and colour-blind settings (WCAG 1.4.1).

### 6. Dictation

- `dictation(editor)` from `@belisama/core/dictation` returns a controller: `interim(text)` shows or replaces a widget decoration at the caret (never a change to the document); `commit(text)` inserts at the current selection in **one transaction** and clears the interim text; `cancel()` clears it.
- During a composition, `commit` is queued by the guard and replayed after `compositionend` at the mapped position; `interim` is ignored then.
- **Undo granularity** (design question 5): **one undo step per commit**, closed on both sides, so that undo removes the last dictated phrase without eating typed text.
- belisama inserts what it receives: punctuation, capitalisation and language are the host's. It never captures audio and never calls a recogniser (principle 4; MDN's note on server-based recognition).

### 7. `@belisama/ai` (optional)

- **Scope:** two adapters that turn outside answers into the data of sections 2 and 6, with no prompt, provider or policy of its own (principle 12):
  - `suggestFrom(answer, doc)`: validates a model's structured answer — a list of `{ quote, occurrence?, replacement, label? }` objects, published with its JSON Schema so that a host can request it as structured output — and turns each item into a `Suggestion` by finding `quote` in the document (text anchoring, `expected` set to it). An unknown or ambiguous quote is dropped with a reason; positions given by a model are never trusted.
  - `dictateFrom(transcript, controller)`: commits the text of a transcription result (lugos's `TranscriptionResponse` shape) to a dictation controller.
- **Calls** happen only in ports that the host constructs and passes in. The package itself opens no connection (the network check covers its sources too): in the browser the host's port typically calls its own back end, as the first consumer does.
- **lugos.** The package uses lugos's port and result types (`ModelPort`, structured output, `TranscriptionResponse`), with `@lugos/core` as a **peer dependency**, so that a host that uses lugos installs it once. lugos never depends on belisama. Because lugos is not published, the timing is the maintainer's choice (section 9, question 2).
- **Allowed edges:** `@belisama/ai` → `@belisama/core` and the peer `@lugos/core`, recorded in `dependency-graph.json`; `core`, `blocks` and `vue` keep their existing checks (no `@lugos/*`, no AI SDK).

### 8. Not chosen

- **Persistent suggestion marks** (`@handlewithcare/prosemirror-suggest-changes`): they change the document format and every schema, against the design's choice of decorations, and the package is young (0.1.8, no release for a year). Revisited by an ADR if a host needs suggestions that survive saving.
- **`@manuscripts/track-changes-plugin`**: exact pins of older ProseMirror modules would install a second copy.
- **Speech recognition in belisama**: see section 6.

### 9. Questions for the maintainer

1. **Accept, amend or reject this ADR.** Its acceptance starts M5's implementation.
2. **lugos and `@belisama/ai`.** The AI package needs `@lugos/core` installed from npm, and lugos is unpublished (its own context places the `@lugos` organisation before its M8). Option **A** (recommended): build the `core` mechanisms first (most of M5), then `@belisama/ai` once `@lugos/core` `0.x` is on npm, so that each project releases on its own. Option **B**: publish `@lugos/core` earlier, a lugos decision. Option **C**: `@belisama/ai` declares the few types it needs itself, structurally compatible with lugos's, with no dependency, and lugos becomes a documented companion rather than a dependency.

## Consequences

- `core` gains two entry points and one dependency; its main entry is unchanged in size. Targets: `./suggestions` ≤ 15 KB minified + gzip with `prosemirror-changeset`, `./dictation` ≤ 3 KB, `@belisama/ai` ≤ 8 KB of its own code; coverage thresholds as for `core`.
- Invariants 1 to 3 gain tests for every path: add, show, map, apply, ignore, stale, dictation, compositions; apply is one transaction and one undo step in 100 % of the apply tests.
- New criteria IDs (FR-S… for suggestions, FR-D… for dictation, FR-AI… for the package) are written in the M5 specification of the plan, one test or more per ID.
- `@belisama/vue`'s suggestion controls are the maintainer's code, built on `suggestionsOf` and the commands; agents may review and test them.
- A demo page shows suggestions from a fake source and dictation from fake text, with no network.
- A manual check for the maintainer (MC-4): keyboard review of suggestions with a screen reader, the default keys on AZERTY, and dictation during a composition with dead keys.

## Follow-ups

- M5 specification and tasks in the [plan](../context/plan.md#m5--specification-proposed), after an independent review of this ADR.
- If the maintainer chooses option A or B in question 2, `@belisama/ai` waits for `@lugos/core` on npm; the `core` tasks do not.
