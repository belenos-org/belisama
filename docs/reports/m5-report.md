# M5 report — suggestions, dictation and `@belisama/ai`

Written by the agent on 2026-12-02 (M5-T6) for the maintainer. M5 is **done on the agent's side**: every automated criterion of the [M5 specification](../context/plan.md#m5--specification) has a green test under Bun and under Node, and NFR-S1 to NFR-S5 hold. Three things remain before M5 **exits**: the **independent judge** of M5 (its verdict goes in the last section, *pending* for now), the maintainer's manual check **MC-4** (M5-T8, below), and his acceptance of this report. The Vue suggestion controls (M5-T7) are his code and wait for M3.

> **Report accepted by the maintainer on 2026-12-02 at 15:40** ("les rapports sont acceptés"). The milestone exits once its manual checks are recorded.

M5 started when the maintainer accepted [ADR 0005](../decisions/0005-suggestions-dictation-ai.md) on 2026-12-02 at 07:30. Its specification was written at 07:46, and the agent's tasks ran from 07:48 to 10:35.

## Outcome

- **`@belisama/core/suggestions`** (a new entry, which alone loads `prosemirror-changeset` 2.4.6, MIT). Suggestions are typed data from a person, a rule or a model:
  - `addSuggestions` checks each one as untrusted input, with typed refusals: `shape`, `duplicate`, `range`, `mismatch`, `schema`, `unchanged`;
  - they are shown as a diff with text-only decorations and widgets (nothing in a suggestion is rendered or loaded before it is applied);
  - each transaction maps them, and they become stale by an exact slice comparison;
  - `applySuggestion`, `ignoreSuggestion`, `applyAll`, `ignoreAll`, `nextSuggestion` and `previousSuggestion` run through the composition guard, with outcomes (`onEvent`), announcements, styles and `suggestionsOf` for controls. No key is bound.
- **`@belisama/core/dictation`** (a new entry). `dictationFeature()` and `dictation(editor)` give a controller:
  - `interim` shows a text-only widget, never a change to the document;
  - `commit` inserts at a bookmark mapped through every transaction, in one transaction and one undo step;
  - `cancel` and `destroy` clear the widget and end the dictation;
  - during a composition, `commit`, `cancel` and `destroy` are queued until it ends; `interim` is dropped.
- **`createEditor({ features })`** (main entry): entry points add their plugins and commands to `editor.run` and `editor.can`. `Feature.onQueued` reports queued calls.
- **`@belisama/ai`** (`packages/ai`, private, `0.0.0`, outside the `0.1.0` release):
  - `answerSchema` and `suggestFrom`, which anchors a model's quotes exactly once in one textblock, after NFC normalisation;
  - `requestSuggestions` and `dictateFrom`, through the host's ports `AskPort` and `TranscribePort`;
  - README adapters for lugos's ports, type-checked against copies of lugos's types.
- **The demo** gains a *Suggestions* panel and a *Dictation* panel, fed by fake sources, offline (section *Demo*, below).

## Gates (final values, at `802c8bc`)

| Gate | Value | Target |
|---|---|---|
| Tests | 712 under Bun, 712 under Node (Vitest, 50 files) | all green |
| Coverage of `core/src` (`./suggestions` and `./dictation` included) | 98.53 % lines, 93.33 % branches | ≥ 90 % / ≥ 85 % (NFR-1, NFR-S5) |
| Coverage of `ai/src` | 98.97 % lines, 96.15 % branches | ≥ 90 % / ≥ 85 % |
| Coverage of `blocks/src` | 98.04 % lines, 87.27 % branches | ≥ 90 % / ≥ 85 % (NFR-B1) |
| Size of `./suggestions` (with `prosemirror-changeset`, the modules of `.` and the other ProseMirror modules external) | 8,531 B | ≤ 15,000 B (NFR-S1) |
| Size of `./dictation` / `@belisama/ai .` | 1,270 B / 1,646 B | ≤ 3,000 B / ≤ 8,000 B (NFR-S2) |
| Size of `core` `.` / `.` + `./markdown` / `./html` | 80,243 / 127,443 / 32,001 B | ≤ 90 KB / ≤ 140 KB (NFR-2) |
| Code lines of `./suggestions` / `./dictation` / core's existing entries | 699 / 166 / 2,392 | ≤ 900 / ≤ 200 / ≤ 3,000 (NFR-S3, NFR-3) |
| Licences | 114 installed packages, 0 violations | allow-list and the `argparse` exception |
| SPDX, dependency graph, network, API snapshots, packed tarballs, changesets, workflow, DCO (114 commits) | 0 violations | 0 |
| READMEs and guides (DOC-1) | 8 files, 20 examples type-checked | 0 problems |

One third-party package entered the tree: `prosemirror-changeset` 2.4.6 (MIT), declared `^2.4.6` and imported only by the modules of `./suggestions` (NFR-S4). Its only dependency, `prosemirror-transform`, was already there.

## Functional criteria and their tests

The number of tests whose name starts with the criterion's ID; a test generated per case counts once.

| Criterion | Tests | Files |
|---|---|---|
| FR-SU1 to FR-SU7 (adding, refusals by reason) | 4, 1, 1, 1, 1, 1, 1 | `core/test/suggestions` |
| FR-SU8 to FR-SU10 (showing; marks and attributes count; nothing loads) | 4, 1, 1 | `suggestions` |
| FR-SU11 (mapping, stale and pending again) | 18, including a seeded test of random edits, undos and redos against a twin document (300 seeds in CI) | `suggestions`, `suggestion-anchor` |
| FR-SU12, FR-SU13 (overlaps; state-only transactions) | 2, 2 | `suggestions`, `suggestion-review` |
| FR-SU14 (compositions) | 6 | `suggestion-review`, `suggestions`, `composition`, `features` |
| FR-SU15, FR-SU16 (apply as one undo step; ignore) | 5, 1 | `suggestion-review` |
| FR-SU17, FR-SU18 (outcomes; apply all and ignore all) | 4, 5 | `suggestions`, `suggestion-review` |
| FR-SU19, FR-SU20 (commands and the current suggestion; announcements) | 8, 5 | `suggestion-review`, `features` |
| FR-SU21, FR-SU22 (markup as text; `suggestionsOf`) | 2, 2 | `suggestions`, `suggestion-review` |
| FR-SU23, FR-SU24 (stylesheet; entries) | 1, 1 | `scripts/test/style`, `scripts/test/size` |
| FR-D1 to FR-D7 (dictation) | 3, 3, 1, 7, 1, 2, 3 | `core/test/dictation`, `scripts/test/style`, `size`, `dictation-entry` |
| FR-AI1 to FR-AI4 | 1, 11, 4, 2 | `ai/test/suggest-from`, `ai/test/ports` |
| FR-AI5 (no network, one edge, adapters checked) | 2, and the `readmes` gate (DOC-1) | `scripts/test/deps`, `network` |
| NFR-S1 to NFR-S4 | 1, 2, 3, 2 | `scripts/test/size`, `suggestions-dependency` |
| NFR-S5 | the coverage thresholds of `vitest.config.ts` (`test-node`) and `scripts/check-size.ts` (`check`) | — |

Apply is one transaction and one undo step in every apply test (invariant 2). Showing never changes the document, its JSON or the history (invariant 1). Every command, dictation call and composition path has a test that it dispatches nothing during a composition and runs after `compositionend` (invariant 3).

## Non-functional requirements

| Requirement | Status | Evidence |
|---|---|---|
| NFR-S1, NFR-S2 sizes | hold | see the gates |
| NFR-S3 code lines | hold | 699 of 900, 166 of 200, 2,392 of 3,000 |
| NFR-S4 dependency | holds | `NFR-S4:` tests, the dependency-graph, licence and size checks |
| NFR-S5 coverage and core's budgets | holds | the gates |
| WCAG 2.2 AA for suggestions and dictation | **automated part holds; manual part pending (MC-4)** | FR-SU20 (announcements), FR-SU21 (markup as text), FR-SU23 (not colour alone, tokens), FR-SU19 (every command reachable without a key); the agent's probe of the demo below. This is not MC-4. |

## Demo (M5-T6)

The demo (`scripts/ci-local.sh demo`, then served from `dist/demo/`) is a host of `core`, `blocks` and `ai` through their public entries. It adds two panels under the editor, built by atomic design in plain DOM. The organisms are in `demo/review.ts`, the molecules in `demo/molecules.ts`, and the pure fakes in `demo/fakes.ts`.

- **Suggestions.**
  - *Ask the fake model*: an `AskPort` answers JSON text built by rules on the text it is sent. It proposes plainer or shorter wordings and removes a repeated word, and it always adds one made-up quote. `requestSuggestions` anchors the answer through `suggestFrom`, and `addSuggestions` checks it again. On the demo's content: 4 suggestions added, 1 refused (`anchor`).
  - *Add hand-written suggestions*: one of each kind, computed from the current document:
    - a heading level (`blocks`);
    - an emphasis on one word (`inline`);
    - a new paragraph after the quote (`blocks` at an insertion point);
    - a text replacement whose label holds `<img src=x onerror=…>`, shown as text.
  - Real buttons: *Previous*, *Next*, *Apply current*, *Ignore current*, *Apply all*, *Ignore all*. Their `aria-disabled` comes from `editor.can`, and the four bound to keys carry `aria-keyshortcuts`.
  - A list from `suggestionsOf`: label, state (*pending* or *out of date*), *current*, what it deletes and inserts, and *Apply* and *Ignore* buttons per item. Each button is named by its text and the item's label through `aria-labelledby`.
  - The README's opt-in keys, bound on the editor: Alt+Shift with ↓, ↑, Enter and Backspace.
- **Dictation.** A fake recogniser hears three phrases, one word at a time. The panel has five controls:
  - *Dictate* (a toggle: start and end);
  - *Stream a phrase* (a toggle: a timer of 600 ms per word in the page only; the phrase is committed when it is complete);
  - *Next word*;
  - *Commit now*;
  - *Cancel*.
- **Accessibility.**
  - Every control is a native button, reachable by Tab and used with Enter or Space. A pointer press keeps the editor's selection and composition, and focus goes back to the editor after each control.
  - The demo's messages go through the editor's polite live region, joined with what core said during the same action, and are repeated in a status line that is not live. A dictated phrase that waited for a composition is announced when it is inserted.
- **Offline.** The page and its Content-Security-Policy are unchanged (no inline script, no remote source), and nothing is fetched.

**What the agent verified**, in headless Chromium 157 (Fedora build) driven through the Chrome DevTools Protocol from a throw-away script outside the repository. The page was served from `127.0.0.1`, with every other host name unresolvable.

- Both panels render, named by their headings. In the accessibility tree, every button has a name: for example *Apply current*, *Next*, *Dictate*, and *Apply Heading level 2* for an item.
- *Ask the fake model* gives 4 suggestions and 1 refusal (`anchor`). The editor shows 4 deletions and 1 insertion. The live region said *Fake model: 4 suggestions added, 1 refused (anchor).*, and focus was back in the editor.
- *Next* moved to the first suggestion, and the live region said *Suggestion: Plainer. Deletes: utilises. Inserts: uses.* *Apply current* applied it (*Suggestion applied.*), and the list went from 4 to 3.
- The hand-written suggestions were added (4), with block widgets for the new paragraph and the heading. No element with `src="x"` exists; the label is text. Pressing the button again added nothing (*4 already shown*).
- **Real key events.**
  - Alt+Shift+↓ and Alt+Shift+↑ moved the current suggestion and announced it. Alt+Shift+Backspace ignored it (*Suggestion ignored.*).
  - Alt+Shift+Enter applied the current suggestion, the heading level (*Suggestion applied.*).
  - A letter typed inside "a number of" made its suggestion out of date (*Suggestion out of date.*), and *Apply current* became unavailable; Ctrl+Z made it pending again.
  - Enter on a focused *Next* and Space on a focused *Ignore all* worked, with focus back in the editor.
- **Dictation.**
  - Two *Next word* presses showed `␠The exhibition` in the interim widget, with the document unchanged; *Cancel* removed it.
  - *Commit now* inserted the phrase; *Stream a phrase* streamed and committed the next one.
  - Ctrl+Z removed the last dictated phrase only.
- **During a composition.** A phrase was streamed while a composition was opened through CDP's `Input.imeSetComposition` (`e`, then `é`). The phrase waited (*The dictated phrase waits for the composition to end.*). After the composition was committed (`Input.insertText`), it was inserted after the composed `é`, once, and announced (*The dictated phrase is inserted.*); the manual-check line read *dictationCommit: done after the composition*.
- **Layout.** At 360 × 800 (mobile emulation) and 1280 × 800, the document's scroll width equals its client width. Screenshots were looked at: the panels wrap, and the diff shows struck deletions and underlined insertions.
- **Requests and errors.** The page's own origin and `data:` images only, no CSP violation, no script error. The only failed request was Chromium's automatic `favicon.ico` (404 from the local server).

**What the agent could not verify**: a real input method or dead keys (CDP compositions are synthetic), a screen reader (what Orca or NVDA actually say for `del`, `ins`, the live region and `aria-keyshortcuts`), the AZERTY layout and system shortcuts, Firefox, Safari and touch. MC-4 covers the first four.

## Known limits

From core's README, the notes of ADR 0005 and the decisions log:

- **Stale on the safe side.** A suggestion is never applied to text other than the slice it was added on (note of 09:38). So it can be stale where it could have been pending again:
  - several changes at one spot that prosemirror-history **merges into one undo step** (a quick burst of Backspace, or a deletion then typing there), then one undo;
  - any change made outside the history (`addToHistory: false`, as a collaborator's) while an edge is lost;
  - text deleted with an edge, then typed again by hand or brought back by a redo;
  - an insertion point once text on either side of it is deleted or replaced.

  These suggestions stay stale for good: the host ignores them or adds them again.
- **Suggestions do not survive saving**: they are decorations, not marks (ADR 0005 section 9), and `setJSON` starts without them; it also ends a dictation.
- **Mark-only and attribute-only changes read alike in text.** They show in the editor (the token encoder counts marks and attributes). But `suggestionsOf`'s `deletes` and `inserts`, and the announcement, give the same words twice: the demo's *Emphasis on one word* reads "Deletes: A quote. Inserts: A quote.". A host label should say what changes.
- **Back to pending is not announced.** Applying, ignoring and becoming stale are announced (ADR 0005 section 5 asks for no more). A suggestion that an undo makes pending again is reported to `onEvent` and shown again, but the live region says nothing new: in the demo it still reads *Suggestion out of date.*, and only the list shows *pending*.
- **Texts are cut to 80 characters** (labels, announced deletions and insertions). An inserted leaf reads as a placeholder such as `[image: A cat]`.
- **No default keys.** The demo's Alt+Shift keys are opt-in and checked only on the maintainer's workstation (MC-4). On Windows, Alt+Shift switches the input language when several are installed, and NVDA and JAWS were not available; this residual risk is recorded (ADR 0005, *Consequences*). On macOS, Option+Shift with the arrows extends the selection.
- **Unguarded without a view.** A command used directly as `command(state, dispatch)`, without a view, is not guarded during a composition, as for the main entry's commands.
- **`Strings` gained required members.** A host that builds a whole `Strings` object must add the four suggestion texts (a breaking change of that type, allowed in `0.x`); `EditorOptions.strings` stays partial.
- **Dictation.**
  - One dictation per editor.
  - It never creates a paragraph, and refuses `\n` and `\r`.
  - Interim text is not announced, and is dropped during a composition.
  - Spacing, punctuation and language are the host's: the demo's phrases carry their own leading space.
- **`@belisama/ai`.**
  - Only `text` replacements.
  - A quote must occur exactly once, inside one textblock: a short or common quote is refused (`anchor`).
  - Ids repeat unless each request has its own prefix.
  - If the document changes while the model answers, core refuses the moved suggestions (`mismatch`).
  - Limits: 200 items, 10,000 characters per field, 1,000,000 characters of JSON.
  - The lugos adapters are checked against copies of lugos's types (commit `8125b02`), not against lugos itself, which is unpublished.
- **Release order.** `./suggestions` and `./dictation` are after the `v0.1.0` tag; their changesets make the next version a minor one. `@belisama/ai` declares `@belisama/core` as a `workspace:^` peer, which the pack turns into `^<core's version>`: its first release must come with or after the core version that ships those entries.
- **Not measured by the agent**: screen readers, real input methods and dead keys, Firefox and Safari, Windows, touch, real phones. End-to-end tests of the M5 entries belong to M4-T7.

## Independent reviews

- **Design review of ADR 0005** (`ea177af`, 2026-11-30): reject as written, with 2 blockers, 9 major and 6 minor findings and 3 nits. All were answered in the version of 16:57 (`bd2e64f`), which the maintainer accepted.
- **Judge of M5-T2 and M5-T3** (`728b0ba`..`e7519b8`, 08:32): **reject**, with 1 blocker, 1 major and 4 minor findings and 3 nits. All were answered test-first by 08:55 (`4ce99d7` to `e856853`).
  - The blocker: a stale suggestion could match its text elsewhere and be applied there.
  - The major finding: an insertion point stayed pending when its context was deleted.
- **Re-judge of M5-T3** (`3537cf7`): **reject**, with 1 blocker, 2 major and 2 minor findings. All were answered test-first by 09:44 (`5d4aff8`, `09b7a9f`, `f66e89a`).
  - The blocker: an undo restoring other text of the same size made a suggestion pending.
  - A seeded twin-document test now guards the rule.
- **Independent judge of M5** (M5-T4 to M5-T6, `e546e1a`): **accept with findings**, with 0 blockers, 0 major, 6 minor findings and 3 nits, all answered test-first by 10:58 (`0151d8a` to `32aee29`; last section).

## Decisions taken by the agent, open to veto

Each is in the [decisions log](../context/decisions.md), dated, with its reasoning and fields:

- 2026-11-30, ADR 0005 section 7: `@belisama/ai` declares its own ports and depends on `@belisama/core` only while lugos is unpublished.
- 07:46: the criteria are named FR-SU… (FR-S1 already names the base schema).
- 08:04, M5-T2: entries attach through `createEditor({ features })`, plus the refusal order, the presentation of changed nodes, unknown attributes dropped, and `setJSON` without suggestions.
- 08:25, M5-T3: `queued` events through `Feature.onQueued`, a replayed apply refused `stale`, ignoring a stale suggestion, overlaps in `applyAll`, next and previous wrap, the announcements, and the styles and their three semantic tokens.
- 08:45 and 08:46 (both corrected at 09:38), 08:47, 08:48, 08:49 (corrected at 09:41), 08:51 and 08:54: the answers to the first judge.
- 09:38, 09:41 and 09:43: the answers to the re-judge. A suggestion is never applied to other text, restoration is exact or dropped, only a check during a composition binds a command, and a throwing queued change is settled `refused`.
- 09:58, M5-T4: dictation through `dictationFeature()`, one dictation per editor, bookmark mapping and the caret, the nearest text position, refused texts, and the interim widget, which is not announced.
- 10:12, M5-T5: the ports' shapes, the request text, untrusted answers and their limits, matching per cluster, ids, the snapshot, and the packaging outside the release.
- 10:30, M5-T6: the demo's fake sources, announcements through the editor's live region, no enabled-state checks during a composition, the README's keys, and the dictation timer in the page only.
- 10:58: the answers to the judge of M5: a whole-document selection replaced by dictation, the release rule for `@belisama` dependencies (ADR 0006, section 7, note), and the changeset `ignore` rule.

## Commits

On `main`, local, not pushed:

| Commits | Task |
|---|---|
| `ea177af`, `bd2e64f`, `60ed82a`, `728b0ba` | M5-T1 (ADR 0005, its acceptance, the specification) |
| `8772db7`, `771a73c` | T2 |
| `3f0b9e4`, `271a44a`, `e7519b8` | T3 |
| `4ce99d7`, `99bfadb`, `e800f5b`, `f65741e`, `43faec7`, `dc85291`, `e856853`, `3537cf7` | T3, the first judge |
| `5d4aff8`, `09b7a9f`, `f66e89a`, `14f8bec` | T3, the re-judge |
| `4412c07` | T4 |
| `9310140`, `64981cd` | T5 |
| `802c8bc`, and this report's commit | T6 (agent part) |
| `0151d8a`, `f4897c1`, `f1b597c`, `23e63bf`, `32aee29`, and the commit recording them | T6, the judge of M5 |

## What remains for the maintainer

1. ~~**MC-4** (M5-T8), below~~ — passed, reported by the maintainer on 2026-12-04 at 16:33; recorded in [manual-checks.md](manual-checks.md#evidence).
2. **M5-T7, the Vue suggestion controls**, his code, on `suggestionsOf` and the commands, once `@belisama/vue` exists (M3). Agents may review and test them.
3. **The first release of `@belisama/ai`**: a later decision of his (it is private at `0.0.0`). It comes with or after the minor version of `core` that ships `./suggestions` and `./dictation` (see *Known limits*), through ADR 0006's workflow and his explicit "yes".
4. ~~**Acceptance of this report**~~ — accepted on 2026-12-02 at 15:40; his veto on any decision above.

## Manual check for the maintainer (M5-T8)

Build and serve the demo without outgoing network:

```sh
scripts/ci-local.sh demo
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo
```

Open `http://127.0.0.1:8000/` in Chromium, then in Firefox. Use a desktop window, a French AZERTY keyboard layout and, for part A, a screen reader (Orca on GNOME: Super+Alt+S). NVDA on Windows is not available: its conflicts are avoided by shipping no default keys, and that risk stays recorded. Start each part on a freshly loaded page. Use **the keyboard only** in parts A and B.

**MC-4**

**A. Suggestions, keyboard and screen reader**

1. Tab to *Ask the fake model* (in the *Suggestions* panel) and press Enter.
   - Expected: focus is back in the editor; the screen reader says *Fake model: 4 suggestions added, 1 refused (anchor).*; in the paragraph that starts with "Suggestions:", the deletions are struck through and the insertions underlined on a tinted background; the list reads *Held suggestions (4)*.
2. Shift+Tab back to the panel, reach *Add hand-written suggestions* and press Space.
   - Expected: 4 more suggestions: the title as a level-2 heading, a new paragraph after the quote, an emphasis on "quote", and a list item whose label shows `<img src=x onerror=alert(1)>` as text (no image, no alert).
3. In the editor, press **Alt+Shift+Page Down** several times, then **Alt+Shift+Page Up** (Alt+Shift with the arrows until 2026-12-02, 21:40: Orca takes them, see [manual checks](manual-checks.md#real-keys-with-orca-in-chromium-and-firefox-2026-12-02-2130)).
   - Expected: the caret goes to each suggestion in document order, wrapping around; the current one is outlined in the text and marked *current* in the list; each is announced as "Suggestion: ‹label›. Deletes: …. Inserts: …."
4. On one suggestion, press **Alt+Shift+Enter**; then Ctrl+Z.
   - Expected: the text is replaced and *Suggestion applied.* is said; one Ctrl+Z restores the text in one step, and the suggestion does not come back.
5. On another, press **Alt+Shift+Backspace**.
   - Expected: *Suggestion ignored.*; the document is unchanged (the *JSON* panel at the bottom does not change).
6. Type a letter inside a pending suggestion (inside "a number of", for example), then press Ctrl+Z.
   - Expected: it becomes out of date: dashed lines, *out of date* in the list, *Apply current* unavailable when it is current, and the announcement *Suggestion out of date.* Ctrl+Z makes it pending again: the list says *pending*, and nothing is announced (a known limit). Record whether you would want an announcement.
7. Use the *Review* buttons: *Previous*, *Next*, *Apply current*, *Ignore current*, *Apply all*, *Ignore all*, each with Enter, and once with Space. Focus returns to the editor after each control, so each button needs its own Tab sequence from the editor (Tab, or Shift+Tab, until the button is reached).
   - Expected: each is announced with its name, and as unavailable (dimmed) when it has nothing to do; after each, focus is back in the editor; *Apply all* is one Ctrl+Z.
8. Tab into the list and use an item's *Apply* and *Ignore*.
   - Expected: they are announced with the item's label, for example "Apply, Heading level 2"; they act on that item only.
9. Throughout: Tab and Shift+Tab always leave the panels and the editor, and focus is never lost (never on the page's body).
10. With the screen reader, read the changed text with the arrow keys.
    - Record: whether it says "deletion" and "insertion" for `del` and `ins`, whether it reads the inserted widget's text, whether it reads the buttons' shortcuts (`aria-keyshortcuts`), and whether an announcement interrupts what it was saying (it should not: the live region is polite).

**B. The demo's keys on AZERTY**

1. With the AZERTY layout active, in Chromium and then in Firefox, press each of Alt+Shift+Page Down, Alt+Shift+Page Up, Alt+Shift+Enter and Alt+Shift+Backspace in the editor, with and without the screen reader running.
   - Expected: each runs its command and nothing else: no character typed, no line break or deletion, no browser menu (Firefox shows its menu bar when Alt is released alone), no switch of keyboard layout, no screen-reader command.
2. Record the shortcut that switches input sources on the workstation (GNOME's default is Super+Space; some set-ups use Alt+Shift). Record any other conflict, and what the screen reader's own keys are.

**C. Dictation during a composition**

1. Put the caret at the end of a paragraph. Tab to *Dictate* and press Enter.
   - Expected: *Dictation started: phrases go where the caret is now.*; focus is back in the editor.
2. Use *Next word* twice, then *Cancel*.
   - Expected: the words show at the caret, muted and dotted, and the document does not change (the *JSON* panel stays the same); *Cancel* removes them (*Interim words cancelled.*).
3. Use *Commit now*, then type a word, then press Ctrl+Z.
   - Expected: the phrase is inserted at the caret (*Dictated: …*); Ctrl+Z first removes the typed word, then the dictated phrase as one step, and nothing typed before it.
4. Use *Stream a phrase*. Back in the editor, at once, press the **dead key `^`** (right of P) and do not type the vowel for about four seconds, until the phrase has finished streaming. Then press `e`.
   - Expected: the dead key's pending state is not disturbed while the words stream. When the phrase ends during the composition, the page says *The dictated phrase waits for the composition to end.* After `e`, `ê` is typed once, then the phrase is inserted after it, once, and *The dictated phrase is inserted.* is said. The *Manual checks* line under the panels reads *dictationCommit: done after the composition*.
   - Record whether the dead key opened a composition. If the phrase was inserted at once and the line under the panels stayed empty, it did not; record it, then repeat with `¨` (Shift+^) and, if you have one, with a desktop IME (IBus with a pinyin engine, for example, typing `ni` without choosing a candidate).
5. Repeat step 4, but while the dead key is pending, press *Commit now* with the **mouse** (a pointer press keeps the composition).
   - Expected: the same: the phrase waits, then goes after the composed character.
6. Press *Dictate* again.
   - Expected: *Dictation ended.*; *Stream a phrase*, *Next word*, *Commit now* and *Cancel* are unavailable.
7. Repeat steps 4 and 5 in Firefox.

### Evidence

For each part, record: the date, OS and version, browser and version, keyboard layout, input method (dead keys, or which IME), screen reader and version, the result of each step (pass or fail), and notes. Report any finding: it is fixed in `core`, `ai` or the demo first, test-first, and the step is run again.

To be filled by the maintainer.

## Independent judge's verdict

**Accept with findings** (judge of M5-T4 to M5-T6 at `e546e1a`): 0 blockers, 0 major findings, 6 minor findings and 3 nits. Each was answered test-first, with the failing test named by its criterion and observed red, then green. After the answers: 724 tests under Bun and 724 under Node, every gate of `check` green, DCO clean, the API snapshots, sizes and line budgets within their targets (`./dictation` 1,338 B).

Minor findings:

1. **A hostile list threw out of `suggestFrom`** (a throwing getter on an element, a proxy whose traps throw). The list's length and elements are now read as own data properties inside a `try`; an answer that throws when read (a revoked proxy, a throwing `getOwnPropertyDescriptor`) is refused whole with `shape`, an element behind a getter is refused with `shape` at its index, and a proxy's `get` trap is never called. FR-AI2 test (`0151d8a`).
2. **The whole-character boundary check was not pinned by a test.** A FR-AI2 case: the text `a\u0300\u0301`, the quote `à`, refused with `anchor`; replacing the check by `if (true)` makes it fail (observed) (`0151d8a`).
3. **Each item normalised every textblock again.** Each textblock is now normalised once per answer; a FR-AI2 test counts the calls to `String.prototype.normalize` (1,200 before, at most characters + items after), with no timing (`0151d8a`).
4. **Release order.** Packed today, `@belisama/ai` would declare `"@belisama/core": "^0.1.0"`, while the `0.1.0` candidate of `core` lacks `./suggestions` and `./dictation`. The release mode of the tarball gate now refuses an `@belisama` dependency not packed in the same release, a range whose lowest version is not the release's own, and an import of an `@belisama` sub-path that the tarball packed beside it does not export. Unchanged for `core` and `blocks` at `0.1.0`: on `release/0.1.0` the gate gives 0 violations and the same two integrities. Recorded as a note of ADR 0006, section 7 (`32aee29`).
5. **A changeset mixing an ignored package with a versioned one** passed `check-changesets`, though `changeset version` refuses it (`getRelevantChangesets` in `@changesets/assemble-release-plan` 7.1.0; a changeset naming only ignored packages is allowed). The check now reads `.changeset/config.json` and skips packages as Changesets' `shouldSkipPackage` does (the `ignore` list, private packages when they are not versioned, a missing version), and refuses an `ignore` entry that is not a package name (`23e63bf`).
6. **Dictation over a whole-document selection (Ctrl+A) appended at the end.** It now replaces the document with one paragraph holding the text, as typing over Ctrl+A does, with the caret after the text; the interim text shows at the end of the last textblock. FR-D4 test; FR-D4's row, the README and a `patch` changeset updated (`f1b597c`).

Nits:

7. *Outcome* said calls during a composition are queued: it now says that `commit`, `cancel` and `destroy` are queued and `interim` is dropped.
8. `dictateFrom` read `transcript.text` through any getter: it now reads an own data property only (FR-AI4 test, `f4897c1`). `interim` returned `done` when the document had no textblock (only a horizontal rule): it is now `refused` (FR-D1 test, `f1b597c`).
9. The prelude of lugos's copied types in `packages/ai/README.md` now carries "© 2026 Jonathan Mercier and the lugos contributors, CeCILL-C".

Also answered: MC-4 step A.7 now says that focus returns to the editor after each control, so each button needs its own Tab sequence.

Nothing was left unanswered. MC-4 (M5-T8) remains; the maintainer accepted this report on 2026-12-02 at 15:40.
