# ADR 0005 — Suggestions, dictation and the optional AI package (M5)

- **Status:** **Accepted** by the maintainer on 2026-12-02 at 07:30 CET ("ADR 0005: accepté"), as written, section 7 included (`@belisama/ai` adapts to lugos through host ports, no dependency on `@lugos/*`); M5's implementation starts. Proposed on 2026-11-30 at 16:50 CET (plan task M5-T1), revised at 16:57 after an independent review (see *Review*). M5 starts with this ADR at the maintainer's request of 16:36 ("as soon as possible"); its implementation starts once he accepts it (section 10). **Amendment 11** (`@belisama/ai/lugos`, section 11): direction chosen by the maintainer on 2026-12-03 at 00:15 (option A); its text was proposed, and it is **accepted with the task that implements it**, M5-T9, done on 2026-12-03 at 02:21 (commit `cabc9cb`) against the published `@lugos/core` 0.9.0 (on npm since 00:36).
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
- `core` gains one dependency, **`prosemirror-changeset`** 2.4.6 (declared `^2.4.6` and locked at 2.4.6, by [ADR 0006](0006-releases.md) section 2, 2026-12-01), used only by `./suggestions` (MIT; its only dependency, `prosemirror-transform`, is already pinned). See section 8 for the amendments.
- **`@belisama/ai`** (section 7) holds only what involves a model or a recogniser: requesting and turning a model's structured answer into suggestions, and a transcript into dictation, through ports the host supplies. It is optional; nothing else depends on it.

### 2. The suggestion, as data

```ts
interface Suggestion {
  id: string                       // unique among the suggestions held, chosen by the host
  range: { from: number; to: number }
  expected: string                 // the text the host saw in the range (see "Anchoring")
  replacement: { text: string } | { inline: readonly NodeJSON[] } | { blocks: readonly NodeJSON[] }
  label?: string                   // shown and announced as text, e.g. "Shorter"
}
type SuggestionState = 'pending' | 'applied' | 'ignored' | 'stale'
```

- **Replacement shape** (design question 4): text or node JSON, each with one meaning:
  - `text`: plain text replacing a range **inside one textblock**, inserted as `Transaction.insertText(text, from, to)` does (marks from `marksAcross`). It must not contain a line break (`\n` or `\r`): a new paragraph is a `blocks` replacement. A text range that spans blocks is refused, because replacing it would join them.
  - `inline`: inline nodes (text with marks, hard breaks, inline atoms) replacing a range inside one textblock.
  - `blocks`: whole blocks replacing a range of whole blocks, whose `from` and `to` lie between blocks of the same parent.
  - Anything else is refused. Fragments are read by a new internal `fragmentFromJSON(schema, json, $from)` running the same checks as a loaded document (schema, validators, resources, link protocols), and the replacement is refused when ProseMirror's `replace` would not insert exactly that slice (no silent wrapping, splitting or dropping).
- **Anchoring.** `baseVersion` in the design is replaced by **`expected`**, now required: ProseMirror cannot map a position from an arbitrary past version without keeping every step, but a host can always say what text it saw. It is compared with `doc.textBetween(from, to, '\n', '\uFFFC')`, so that a leaf (an image, a hard break, an embed) counts as one object character and two different ranges cannot read alike. A mismatch refuses the suggestion with the reason `mismatch` (it is never shown); `stale` is kept for suggestions that were valid when added.
- **Untrusted** (principle 11). The payload is parsed, never trusted. Refusal reasons are typed: `range` (outside the document, or across an isolating node's boundary), `mismatch`, `shape` (a replacement against the rules above), `schema` (a node, mark or attribute the schema or a validator refuses, including resource checks), `duplicate` (an id already held) and `unchanged` (the replacement would change nothing, section 3). `label` is rendered with `textContent` only, never in an attribute other than through the announcer, and cut to 80 characters.

### 3. Showing, mapping and staleness

- **Show** (invariant 1). The plugin applies the replacement to a scratch transaction, never dispatched, and gives its step maps to `ChangeSet.create(doc, undefined, encoder).addSteps(...)`, then `simplifyChanges`. The **encoder is belisama's own**, not the default one, which ignores marks and attributes: `encodeCharacter(char, marks)` includes each mark's type and attributes, and `encodeNodeStart(node)` the node type and attributes, so that a changed link target, heading level or image source shows as a change. A replacement whose change set is empty while its slice differs from the range is refused (`unchanged`): nothing may be applied that cannot be seen.
- **Rendering never loads anything** (principle 4). Showing a suggestion never calls a node's `toDOM` nor creates an element that loads a resource: a model could otherwise make the browser fetch an address before anyone accepts anything.
  - Deleted spans are **inline decorations** with `nodeName: 'del'` on the current text (class `belisama-suggestion-deleted`).
  - Inserted text is a **widget** `<ins contenteditable="false">` holding text only (class `belisama-suggestion-inserted`); an inserted inline leaf shows as a placeholder made of text, such as "[image: A cat]" (from the node's `leafText`, else its type name and `alt` attribute).
  - Inserted blocks are **block-side widgets** placed at block boundaries, each a `<div class="belisama-suggestion-inserted-block">` holding the text of the blocks, one paragraph of text per block, with the same placeholders for leaves.
  - A test checks that showing a figure or embed suggestion creates no `img`, `iframe`, `video`, `audio`, `source`, `link` or `script` element.
- **Staleness.** When a suggestion is added, the plugin keeps `doc.slice(from, to)`. After each transaction it maps the range (`from` with association 1, `to` with −1, so that typing exactly at either edge does not touch it) and compares the slice now in the mapped range with the kept one (`Slice.eq`). A difference — text, marks or attributes, which step maps alone would miss — makes the suggestion **stale**: still shown, with the class `belisama-suggestion-stale`, but not applicable. If a later change (for example an undo) restores the kept slice, the suggestion is pending again. Apply checks the slice again.
- **Overlaps** are allowed. Applying one suggestion makes the overlapping others stale, through the same comparison.
- *Note of 2026-12-02 at 08:54* (M5-T3, after the independent judge of M5-T2 and M5-T3; [decisions](../context/decisions.md), 08:45 and 08:46), applying this section, not changing it: the mapped range is compared whole, so the same text elsewhere never makes a stale suggestion pending; an edge deleted with the text around it waits where that text was, and only an undo restoring that very span brings it back. A suggestion that only inserts (an empty range), which has no slice to compare, is stale once the text is deleted across it or on both sides of it. *(Both rules made stricter by the note of 09:38 below.)*
- *Note of 2026-12-02 at 09:38* (M5-T3, after the independent re-judge; [decisions](../context/decisions.md), 09:38), applying this section, not changing it, under its rule that a false "stale" is acceptable and a false "pending" is not: **a suggestion is never applied to text other than the slice it was added on.** An edge is lost when a step deletes or replaces text of the range next to it or across it, and an insertion point when text on either side of it is deleted or replaced. A lost edge waits where that text was; each later step touching that spot is stacked on the change that lost it, with what it deleted and inserted there; only an **undo step that is the exact reverse of the top change** (it deletes what the change inserted and inserts what it deleted, at that spot) takes it off, and the edge is back when none is left. The exact comparison of the whole range still decides. Undo restoration is kept only where it is exact; it is **dropped** (stale for good) in two cases: several changes at one spot that prosemirror-history merges into one undo step (one undo group), and any change outside the history (`addToHistory: false`) while an edge is lost, since undos are then only rebased. A seeded test runs random edits, undos and redos on the text and on a twin whose characters are all distinct, and requires the twin to agree whenever the text says pending.

### 4. Apply, ignore and outcomes

- **Every call goes through the guard** (invariant 3). The guard queues a call made during a composition and replays it after `compositionend` against the then current state, where the closure checks its preconditions again.
  - **Apply** (invariant 2) is one transaction replacing the range, run as `applySuggestion:<id>` through `runCommand`, so it is **one undo step**; a suggestion that became stale while queued is refused.
  - **State-only changes** — adding, ignoring, moving between suggestions, and dictation's `interim` and `cancel` — dispatch a transaction carrying only plugin metadata, with `addToHistory: false` and without `closeHistory`, so that a suggestion arriving while someone types does not split their undo group. During a composition they are queued like any other call, except `interim`, which is dropped (the next one replaces it anyway).
- **Ignore** removes the decorations; the document is untouched.
- **Outcomes** reach the host through one callback, emitted from the plugin view's `update`, never from the pure state `apply`:

  ```ts
  type SuggestionEvent =
    | { id: string; state: 'refused'; reason: 'range' | 'mismatch' | 'shape' | 'schema' | 'duplicate' | 'unchanged' }
    | { id: string; state: 'queued' | 'applied' | 'ignored' | 'stale' | 'pending' }
  ```

  `addSuggestions(list)` reports each item separately. Who may accept a suggestion is the host's policy (principle 12): it can hide the controls or refuse in a validator.
- **Undoing an applied suggestion** restores the text; the suggestion does not come back (it was applied). A host that wants it back adds it again.
- **`applyAll` and `ignoreAll`** take the pending suggestions in descending position, skip those that overlap one already taken (they become stale), and form one transaction and one undo step: "apply all" is one decision.
- *Amendment of 2026-12-02 at 08:54* (M5-T3, recorded after the independent judge's finding m4; [decisions](../context/decisions.md), 08:25 and 08:51): `SuggestionEvent` gains the refusal reason **`stale`**, `{ id, state: 'refused', reason: 'stale' }`, given when a queued call runs — to an apply whose suggestion became stale meanwhile, and by `applyAll` and `ignoreAll` to each id they reported `queued` that is stale by then — so that every `queued` id ends with `applied`, `ignored` or `refused`. The **`queued` events** cannot come from the plugin view's `update`, since nothing is dispatched during a composition: they reach the same `onEvent` callback when the call is queued, through a new `Feature.onQueued(name, args, state)` that `editor.run` calls, or from the command itself when it is queued through `runCommand`. Every other outcome still comes from the view.

### 5. Keyboard, focus and announcements

- **Commands**, headless and run through `editor.run`/`editor.can` like the others: `addSuggestions(list)`, `applySuggestion(id?)`, `ignoreSuggestion(id?)`, `nextSuggestion`, `previousSuggestion`, `applyAll`, `ignoreAll`. Without an id, they act on the **current suggestion**: the one last reached by next or previous while the caret is still inside it, else the innermost one holding the caret, else the first in document order.
- **No default keys.** Ctrl+Alt+Arrow keys are the table-navigation commands of NVDA and JAWS and are taken by some systems (screen rotation, workspaces), and most other modifier combinations collide with a browser, a screen reader or AZERTY. The commands ship **unbound**; the README documents an opt-in keymap, and the demo binds them with keys checked during MC-4. The hosts' toolbars (and `@belisama/vue`) give each command a real button.
- **Announcements** go through `core`'s polite live region. When the caret enters a suggestion: its label, then what it deletes and what it inserts, as text cut to 80 characters each ("Suggestion: Shorter. Deletes: very long. Inserts: long."). Apply, ignore and staleness are announced too. The texts are new entries of `Strings`, with English defaults; new entries do not break hosts, since `strings` is partial.
  - *Amendment of 2026-12-02 at 08:54* (finding m4 of the same judge): the new entries are required members of the `Strings` type, so a host that builds a whole `Strings` object, rather than passing some texts, must add them — a breaking change of that type, allowed in `0.x` and recorded in the changelog. `EditorOptions.strings` stays `Partial<Strings>`: hosts that pass only some texts are not affected.
- **Semantics.** `del` and `ins` carry the meaning for assistive technologies that expose them; the announcement carries it for the others (WCAG 1.3.1). Stale suggestions are announced as such.
- **State for adapters:** `suggestionsOf(state)` returns the suggestions with their state, range, label, the text they delete and insert, and which is current, so that `@belisama/vue` (the maintainer's code) and other hosts render controls with real buttons, never inside the editable text. Focus returns to the editor after a control is used.
- **Styles** use component tokens read from semantic ones (`--belisama-suggestion-deleted-*`, `--belisama-suggestion-inserted-*`). Not colour alone (WCAG 1.4.1): deletions are struck through; insertions have a background and a bottom border, so that they differ from links.

### 6. Dictation

- `dictation(editor)` from `@belisama/core/dictation` returns a controller: `interim(text)` shows or replaces a text widget at the insertion point (never a change to the document); `commit(text)` inserts the text in **one transaction** and clears the interim widget; `cancel()` clears it.
- **Where it goes.** The insertion point is a bookmark taken from the selection when dictation starts or after each commit, and mapped through every later transaction. With a text selection, a commit replaces the selected text, as typing would; with a node selection (a figure, an embed), it inserts after the node and never replaces it. A commit whose bookmark landed outside a textblock inserts at the nearest valid text position.
- During a composition, `commit` is queued by the guard and replayed after `compositionend`; it inserts at the bookmark mapped through the composition. `interim` is dropped meanwhile.
- **Undo granularity** (design question 5): **one undo step per commit**, closed on both sides, so that undo removes the last dictated phrase without eating typed text.
- belisama inserts what it receives: punctuation, capitalisation and language are the host's, and `\n` is refused, as in a text suggestion. It never captures audio and never calls a recogniser (principle 4; MDN's note on server-based recognition).

### 7. `@belisama/ai` (optional)

- **Scope:** adapters between a model or a recogniser and the data of sections 2 and 6, with no prompt, provider or policy of its own (principle 12).
  - `answerSchema`: the JSON Schema of the answer it expects from a model — a list of `{ quote, replacement, label? }`.
  - `suggestFrom(answer, state)`: validates an answer (untrusted) and turns each item into a `Suggestion` by finding `quote` in the document. Matching is exact after NFC normalisation, inside one textblock, by walking the textblock's text nodes to map string offsets to positions; a quote found zero or several times is refused with the reason `anchor`. Positions given by a model are never used.
  - `requestSuggestions({ ask, instructions, state, range?, signal })`: builds the request — the host's instructions, the text to work on and `answerSchema` — and calls `ask`, **a port that the host supplies** and that returns the model's complete answer (a streaming model is collected by the host or by its adapter). The answer goes through `suggestFrom`.
  - `dictateFrom(transcribe, audio, controller)`: calls `transcribe`, **a port that the host supplies**, and commits the text of its result to a dictation controller.
- **No network of its own.** The package opens no connection: every call goes through the ports above, which the host constructs. In the browser they typically call the host's back end, as the first consumer does. `scripts/lib/network.ts` and the size check cover `ai` as well (`NETWORK_FREE_PACKAGES` gains it).
- **lugos.** lugos is unpublished, and a dependency on an unpublished package cannot be installed. The package therefore declares its two ports itself, shaped so that lugos's `ModelPort` (with structured output) and `TranscriptionPort` adapt to them in a few lines, and its README shows those adapters. When `@lugos/core` is on npm, a `@belisama/ai/lugos` entry may provide them, with `@lugos/core` as an optional peer dependency, through an amendment of this ADR. *Chosen by the agent under the rule of 10:36* (open to the maintainer's veto): it lets M5 proceed now, keeps both projects' releases independent, and the change to a peer dependency later is additive. *Superseded on 2026-12-03 by amendment 11 (section 11)*, accepted with M5-T9: lugos is published, and `@belisama/ai/lugos` provides these adapters.
- **Allowed edges:** `@belisama/ai` → `@belisama/core` only, recorded in `dependency-graph.json`; `core`, `blocks` and `vue` keep their existing checks (no `@lugos/*`, no AI SDK). *Amended on 2026-12-03 by section 11*: `@belisama/ai` also has `@lugos/core` as an optional peer, imported only by `./lugos`.

### 8. Amendments

- **ADR 0002, section 2** (approved ProseMirror modules) gains `prosemirror-changeset`, locked at **2.4.6** and declared `^2.4.6` (ADR 0006, section 2), used only by `./suggestions`; `dependency-graph.json` and its comment follow.
- **ADR 0002, section 5** (size and code lines): the 3,000-line target keeps applying to the modules of `core`'s existing entries (2,294 code lines today); `./suggestions` gets its own budget of 900 code lines and `./dictation` of 200. The size check measures each new entry with the modules already shipped by `.` and the `prosemirror-*` modules external, so that the numbers are their own: `./suggestions` ≤ 15 KB with `prosemirror-changeset`, `./dictation` ≤ 3 KB; `@belisama/ai` ≤ 8 KB of its own code. `SIZE_TARGETS` gains these keys.
- **ADR 0003's list of entry points** gains `./suggestions` and `./dictation`.
- **ADR 0001's package list** gains `@belisama/ai` (`packages/ai`).

### 9. Not chosen

- **Persistent suggestion marks** (`@handlewithcare/prosemirror-suggest-changes`): they change the document format and every schema, against the design's choice of decorations, and the package is young (0.1.8, no release for a year). Revisited by an ADR if a host needs suggestions that survive saving.
- **`@manuscripts/track-changes-plugin`**: exact pins of older ProseMirror modules would install a second copy.
- **A peer dependency on `@lugos/core` now**: it cannot be installed while lugos is unpublished (section 7).
- **Speech recognition in belisama**: see section 6.

### 10. Question for the maintainer

*Answered on 2026-12-02 at 07:30: accepted.* **Accept, amend or reject this ADR.** Its acceptance starts M5's implementation. The choice of section 7 on lugos is open to his veto: if he prefers a real dependency on `@lugos/core`, `@belisama/ai` waits until lugos is published, and the `core` tasks do not.

### 11. Amendment proposed on 2026-12-03: `@belisama/ai/lugos`

*Accepted with M5-T9 on 2026-12-03 at 02:21 (commit `cabc9cb`) (see the last points). The heading keeps the word "proposed" so that links to this section stay valid.*

*Direction chosen by the maintainer on 2026-12-03 at 00:15 ("le module ai s'appuiera sur le sdk lugos", then "A"); text proposed by the agent. `@lugos/core` was not on npm at 00:10 (404); `@lugos/core` and `@lugos/provider-http` `0.9.0` were published at 00:36 (CeCILL-C), which unblocks M5-T9. It replaces the "may" of section 7's lugos paragraph with a plan.*

- **Entry.** `@belisama/ai` gains a `./lugos` entry that turns lugos's `ModelPort` (with structured output) into an `AskPort`, and lugos's transcription port into a `TranscribePort`. The adapters already shown in the README become this code; the type copies in the README's check give way to `@lugos/core`'s own types.
- **Dependency.** `@lugos/core` is an **optional peer dependency** of `@belisama/ai` (`peerDependenciesMeta`), declared as a caret range on the version locked in `bun.lock` (ADR 0006, section 2). Only the `./lugos` entry imports it; the `.` entry keeps its ports and never imports `@lugos/*`, so a host without lugos installs nothing more.
- **Allowed edges.** `dependency-graph.json` gains `"peer": ["@lugos/core"]` for `@belisama/ai`. `core`, `blocks` and `vue` keep their checks (no `@lugos/*`, no AI SDK). lugos never depends on belisama: the task checks that no `@lugos/*` package lists `@belisama/*`.
- **Licences and network.** `@lugos/core` is CeCILL-C and depends on `@standard-schema/spec` (MIT), both on the allow-list; the licence check runs on the whole tree. `./lugos` opens no connection of its own: the host still builds the `ModelPort`, for example with `@lugos/provider-http`, and `@belisama/ai` stays in the network check.
- **Size.** `./lugos` gets its own key in `SIZE_TARGETS`, with `@lugos/core` external; its target is set by the task from a measurement.
- **Releases.** `@belisama/ai` stays private until the maintainer decides its first release (M5-T5); the two projects keep independent versions.
- **Accepted with M5-T9** (2026-12-03, 02:21), as the maintainer's direction of 00:15 provided. The task follows this text, with three checks that hold it in place: `check-deps` allows `@lugos/core` only as a peer of `@belisama/ai`, requires it to be optional and lets only `src/lugos.ts` import it, and reads `bun.lock` for any `@lugos/*` package that lists `@belisama/*`; `check-size` measures `./lugos` against 2,000 bytes and refuses `@lugos/*` in any other bundle; `check-pack` installs the tarballs in a second consumer without `@lugos/core`, where every entry other than `./lugos` imports and type-checks, and refuses a main entry that imports an optional peer.
- **Not chosen.** A required dependency on `@lugos/core` (option B): it would make `@belisama/ai` unusable without lugos and tie the two release trains. A git or `file:` link before lugos is published (option C): not reproducible, and outside the licence and lockfile checks.

## Consequences

- `core` gains two entry points and one dependency; its main entry is unchanged in size.
- Invariants 1 to 3 gain tests for every path: add, refuse, show, map, stale and back to pending, apply, ignore, apply all, dictation and compositions; apply is one transaction and one undo step in 100 % of the apply tests; showing creates no loading element.
- New criteria IDs (FR-S… for suggestions, FR-D… for dictation, FR-AI… for the package) are written in the M5 specification of the plan, one test or more per ID.
- `@belisama/vue`'s suggestion controls are the maintainer's code, built on `suggestionsOf` and the commands; agents may review and test them.
- A demo page shows suggestions from a fake source and dictation from fake text, with no network.
- A manual check for the maintainer (MC-4): keyboard review of suggestions with a screen reader, the demo's keys on AZERTY, and dictation during a composition with dead keys. NVDA on Windows is not available on the workstation: its conflicts are avoided by shipping no default keys, and the remaining risk is recorded.

## Review

An independent, read-only review of the version of 16:50 (`ea177af`, delegated at 16:53) concluded **reject as written**: 2 blockers, 9 major, 6 minor and 3 nits. This version of 16:57 answers all of them:

- **B1** (the default encoder hides mark and attribute changes): belisama's own encoder, and `unchanged` refusals (section 3).
- **B2** (showing could load a remote image, and serialised slices nest badly): text-only widgets and placeholders, block-side widgets, and a test (section 3).
- **M1** (step maps miss mark and attribute edits): slice comparison and edge rule (section 3).
- **M2** (text replacement under-specified): `insertText` semantics, no line breaks, one textblock, object characters in `expected` (section 2).
- **M3** (fragments without slice semantics): `inline` and `blocks`, `fragmentFromJSON`, exact slices (section 2).
- **M4** (size and line gates): amendments (section 8).
- **M5** (no channel for outcomes): `SuggestionEvent` and named runs (section 4).
- **M6** (state-only dispatches and history): the guard and `addToHistory: false` (section 4).
- **M7** (default keys collide with screen readers): no default keys (section 5).
- **M8** (screen readers cannot tell what changed): `del`, `ins` and announced texts (section 5).
- **M9** (the AI package contradicted itself): ports in every call, the network check, lugos (section 7).
- **Minor:** the dictation bookmark (section 6); current suggestion and `applyAll` order (sections 4 and 5); `mismatch` against `stale` (section 2); quote anchoring (section 7); `label` (section 2); amendments and the exact pin (section 8).
- **Nits:** insertion styles (section 5); non-breaking strings (section 5); collected streaming answers (section 7).

## Follow-ups

- M5 specification and criteria in the [plan](../context/plan.md#m5--specification), once this ADR is accepted.
- Amendment 11 (`@belisama/ai/lugos`, section 11), wanted by the maintainer on 2026-12-03 at 00:15: implemented and accepted with plan task M5-T9 on 2026-12-03 at 02:21 (commit `cabc9cb`).
