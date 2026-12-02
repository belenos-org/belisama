# M1 report — `@belisama/core`, the non-AI editing core

Written by the agent on 2026-11-30 (M1-T12) for the maintainer. M1 is **done on the agent's side**: every automated criterion of the [M1 specification](../context/plan.md#m1--specification-approved) has a green test under Bun and under Node, and NFR-1 to NFR-4 hold. M1 **exits** only when the maintainer has run and recorded the [manual checks](#manual-checks-for-the-maintainer) (M1-T13: MC-1, MC-2 and the AZERTY heading keys, which also close NFR-5) and accepted this report ([exit rule](../context/plan.md#tasks)).

> **Report accepted by the maintainer on 2026-12-02 at 15:40** ("les rapports sont acceptés"). The milestone exits once its manual checks are recorded.

## Outcome

- `@belisama/core` ([README](../../packages/core/README.md)) provides: the base schema built on the public extension API (`defineNode`, `defineMark`); 14 commands, a keymap and input rules; history and gap cursor; link allow-list and cleaned paste; canonical JSON with typed errors; a composition guard (`done`, `queued`, `refused`); a headless slash menu with its ARIA attributes and polite announcements; three entries — `.` (editor), `./markdown` and `./html` (server rendering without a DOM) — and `./style.css` (one `@layer belisama`, ProseMirror's required rules, a theming contract of semantic and component tokens).
- A demo page built offline (`scripts/ci-local.sh demo`, then serve `dist/demo/`): an APG toolbar, a link panel, a slash-menu renderer, the test block, two brands and three colour schemes, a "Bold in 3 s" composition check, and JSON, Markdown and HTML outputs. Its Content-Security-Policy blocks every remote request.
- The M0 spikes were removed (decision D-11): every behaviour of their shared suite is covered by `core`'s tests except the figure, which moves to M2 ([below](#the-spikes-shared-suite)).

## Gates (final values)

Measured by `scripts/ci-local.sh all` (pinned containers, every stage after `install` with `--network=none`) on the commit that adds this report.

| Gate | Target | Measured |
|---|---|---|
| Tests, Bun 1.4.5 | all green | 336 pass, 0 fail (28 files) at `abbbbff`; 361 after the judge's corrections (25 more FR-Y1 cases) |
| Tests, Node 22 with Vitest 5.1.2 | all green, same files | 336 pass, 0 fail (28 files) at `abbbbff`; 361 after the judge's corrections |
| NFR-1 coverage of `core` (v8) | ≥ 90 % lines, ≥ 85 % branches | 98.19 % lines, 92.67 % branches (96.56 % statements, 97.2 % functions) |
| NFR-2 size, main entry with its ProseMirror modules (minified, gzip -9) | ≤ 90,000 B | 78,184 B |
| NFR-2 size, main entry with `./markdown` | ≤ 140,000 B | 125,553 B (`./markdown` alone 58,107 B) |
| `./html` entry | — (reported) | 31,165 B |
| NFR-3 code lines of `core` | ≤ 3,000 | 1,950 |
| Licences of the installed tree | allow-list, plus the `argparse` exception | 113 packages, 0 violations, no `@tiptap-pro/*`, no Tiptap at all |
| Network check (`core`, `blocks`, `vue`, demo) and bundle scan | 0 | 0 |
| SPDX, dependency graph, API snapshot, format, lint, type-check, DCO, workflow | pass | pass |

Per-file coverage of `core` (lines / branches): `builtins` 97.54 / 89.24, `composition` 100 / 100, `definitions` 100 / 100, `editor` 100 / 96.66, `html` 95.74 / 91.13, `json` 100, `markdown` 96.35 / 82.35, `menu` 100 / 96.03, `paste` 96.96 / 93.54, `plugins` 100, `registry` 99.28 / 96.29, `strings` 100, `urls` 100 / 94.11. The branch threshold is global; `markdown.ts` alone is below 85 % (its uncovered branches are defensive fallbacks of prosemirror-markdown's writers).

## Functional criteria and their tests

Each ID has at least one test whose name starts with it; the count is the number of such names (a parameterised name counts once), and the files are those holding them. Test files are in `packages/core/test/` unless marked `scripts/`.

| ID | Tests | Files |
|---|---|---|
| FR-S1 | 3 | `schema`, `keyboard` |
| FR-C1 | 4 | `commands`, `links-paste` |
| FR-C2 | 4 | `keyboard` |
| FR-C3 | 4 | `keyboard` |
| FR-C4 | 2 | `keyboard`, `markdown` |
| FR-P1 | 9 | `links-paste` |
| FR-P2 | 5 | `links-paste`, `markdown` |
| FR-J1 | 1 | `schema` ("FR-S1, FR-J1: loads each fixture and saves it unchanged") |
| FR-J2 | 2 | `editor`, `schema` |
| FR-J3 | 8 | `editor`, `extension`, `schema` |
| FR-J4 | 1 | `editor` |
| FR-M1 | 9 | `markdown` |
| FR-M2 | 3 | `markdown` |
| FR-M3 | 2 | `scripts/size` |
| FR-M4 | 2 | `extension` |
| FR-I1 | 8 | `composition`, `ime`, `markdown`, `menu` |
| FR-I2 | 4 | `ime`, `menu` |
| FR-X1 | 7 | `extension` (command, node view, JSON), `menu` (slash entry), `links-paste` (pasted as HTML and copied back); the test block's Markdown and HTML paths are tested under FR-M1 (`markdown`) and FR-H1 (`html`) |
| FR-X2 | 18 | `extension`, `menu`, `schema` |
| FR-X3 | 1 | `schema` |
| FR-L1 | 4 | `menu` |
| FR-L2 | 2 | `menu` |
| FR-L3 | 3 | `menu` |
| FR-L4 | 4 | `menu` |
| FR-L5 | 5 | `menu` |
| FR-H1 | 2 | `html` |
| FR-H2 | 4 | `html` |
| FR-H3 | 1 | `scripts/html-entry` (child process, no DOM global) |
| FR-Y1 | 4 named (5 after the judge), 29 in the file (54 after) | `scripts/style` (planted violations of the static check) |
| FR-G1 | 2 | `scripts/entries` (child-process import probe) |
| FR-G2 | 2 | `editor`, `menu` |
| FR-G3 | 1 | `editor` |
| FR-G4 | 7 | `scripts/deps`, `scripts/licences` |
| FR-G5 | 2 | `scripts/size` |

To list them: `grep -rn "FR-L4" packages/core/test scripts/test`.

## Non-functional requirements

| NFR | Status | Evidence |
|---|---|---|
| NFR-1 coverage | holds | [Gates](#gates-final-values); thresholds in `vitest.config.ts` |
| NFR-2 size | holds | `scripts/check-size.ts`, targets in `scripts/lib/size.ts` |
| NFR-3 code lines | holds | same script, 1,950 of 3,000 |
| NFR-4 offline and deterministic | holds | `scripts/ci-local.sh` runs every stage after `install` with `--network=none`; tests use no clock or randomness (ids come from `idPrefix`); both runners read the same 28 files |
| NFR-5 accessibility (WCAG 2.2 AA) | automated part holds; **manual part pending** | FR-G3, FR-L5, FR-Y1 (reflow, 44 px targets through `--belisama-target-size`, no width breakpoint); contrast of every demo brand × scheme computed ≥ 4.5:1 for text and ≥ 3:1 for focus, selection and borders (decisions 09:40 and 10:41); keyboard and reflow probed by the agent in headless Chromium. Screen reader, dead keys and touch: MC-1 and MC-2 |

## Exit criteria of M1 (plan)

| Criterion | Status |
|---|---|
| Invariants 3 to 9 of [design.md](../context/design.md#invariants-each-must-have-tests) tested | 3 (no transaction during a composition): FR-I1, FR-I2. 4 (JSON valid or typed error): FR-J3. 5 (no raw HTML, script, handler or unsafe link from paste or import): FR-P1, FR-P2, FR-M2, FR-H2. 6 (Markdown round trip or documented loss): FR-M1. 7 (no side effect on import): FR-G1. 8 (no `node:*` or framework import): `scripts/test/lint.test.ts`. 9 (no network API): `scripts/test/network.test.ts`, `scripts/test/lint.test.ts`, FR-G5 |
| No transaction during a composition (automated tests) | FR-I1 counts `view.dispatch` calls for every command, `setJSON`, `setMarkdown`, `setLink`, a test-block command and a slash-menu selection |
| JSON and Markdown round trips for every built-in node | FR-S1/FR-J1 and FR-M1 |
| No network API in library code (lint and test) | 0 violations |
| Coverage thresholds | 98.19 % / 92.67 % |
| Workstation checklist recorded by the maintainer | **pending** (M1-T13) |
| Maintainer accepts this report | **accepted by the maintainer on 2026-12-02 at 15:40** ("les rapports sont acceptés") |

## The spikes' shared suite

The M0 spikes and their shared suite (95 tests per variant) were removed after commit `6fc5814` (decision D-11). To read them: `git show 6fc5814:spikes/shared/suite.ts`. Each group maps to `core`'s tests:

| Spike group | Covered in `core` by |
|---|---|
| accessibility: named multi-line textbox | FR-G3 (`editor`) |
| accessibility: figure, alternative-text field | **M2** (figure is a `blocks` node) |
| text structure and inline formatting | FR-C1 (`commands`), FR-C2 (`keyboard`) |
| links: allowed forms, 10 hostile URLs | FR-P2 (`links-paste`, `markdown`), FR-C1 for `setLink`, plus malformed-escape and U+FFFD cases |
| figure (insertion, alt text, sources, caption, Enter) | **M2** |
| undo and redo of each change | FR-C1 (one undo step, redo), FR-C4 (loading not undoable), FR-L4 |
| keyboard: shortcuts, `Mod-Alt-0`, list Enter/Tab/Shift-Tab, input rules, Backspace | FR-C2, FR-C3 (`keyboard`) |
| IME composition: queue, order, invalid refused | FR-I1, FR-I2 (`composition`, `ime`, `menu`, `markdown`) |
| paste: hostile fixtures, Word, Google Docs, safe links | FR-P1 (`links-paste`; fixtures moved to `test/support/fixtures.ts` and extended) |
| canonical JSON: round trip, six invalid documents, five non-documents | FR-J1, FR-J3 (`schema`, `editor`) |
| Markdown: round trip, escaping, titles, levels 4–6, every node, no raw HTML or unsafe link | FR-M1, FR-M2, FR-P2 (`markdown`) |

One change of meaning: the spike's "`heading1` toggles on and off" became `setHeading(level)`, which is refused on a heading of that level (FR-C1), as the M1 specification sets. The figure's cases (alternative text required, image-source allow-list, caption, Enter after the caption) are carried to the [M2 row of the plan](../context/plan.md#milestones-and-exit-criteria); the M2 ADR also decides the `img src` rule, which the `toDOM` restriction of ADR 0003 §7 refuses today.

## Documented losses and limits

- **Markdown** (package README): heading levels above the configured maximum come back at the maximum; leading and trailing spaces of a text block are dropped; an address with spaces comes back percent-encoded (`/a b` → `/a%20b`).
- **Not measured by the agent**: real input methods and dead keys (happy-dom only simulates `compositionstart`/`compositionend`), screen readers, real clipboards (the paste fixtures are hand-written), touch, and Safari. The demo was probed in headless Chromium over the DevTools Protocol (keyboard flows, link panel, menu ARIA, no horizontal scroll at 360 and 1280 CSS pixels, brand and scheme screenshots): this is not MC-1 or MC-2.
- `light-dark()` in the stylesheet is used from memory as Baseline 2024, not re-verified at its source (decision 10:41).
- Identical consecutive announcements are not repeated by the default live region (decision 09:54).

## Independent reviews

Four judge rounds before this task, each by a delegated agent on a read-only copy, each "accept with findings", no blocker; every finding was corrected and tested:

| Round | Range | Findings | Corrected in |
|---|---|---|---|
| 1 | M1-T2 to M1-T4 | several, recorded in the plan | `f06704d` |
| 2a | M1-T5, M1-T6 | four behavioural issues (composition coverage of commands and keys, mark rules, `toggleBlockquote`) and ten minor | `03f409f` (decision 02:01) |
| 2b | M1-T7 to M1-T9 | 2 major (raw-text containers in server HTML; paste breaking the schema), 7 minor | `785d0aa` (decision 02:43) |
| 3 | `785d0aa`, M1-T10, M1-T11 | 2 major (`setJSON` with an open menu; block markers after a hard break), 6 minor | `28541c4` (decision 09:54) |

A fifth round on `28541c4..abbbbff` (theming, demo rebuild, this task) accepted them with findings: 6 minor (holes in FR-Y1's static check, statuses that claimed too much, traceability details, demo tooltips, boundary and ARIA details) and 6 nits, answered on 2026-11-30 at 11:07 (decision of 11:07).

## Decisions taken by the agent, open to veto

All are in the [decisions log](../context/decisions.md) with their reasoning and sources: 01:01 (ADR 0003 questions), 01:37 (M1-T5), 01:47 (M1-T6), 02:01 (judge of M1-T5/T6), 02:13 (M1-T8: link check of decoded forms), 02:43 (judge of M1-T7 to T9), 09:34 (slash menu), 09:40 (styles and demo), 09:54 (judge round 3), 10:41 (theming contract), 10:55 (M1-T12) and 11:07 (judge of M1-T12); the 10:55 row covers the removal of the spikes, the clean install, MC-1 on the M1 demo and the figure checks moved to M2.

## Commits

From the specification to this report, on `main`, local only: `5a118ff` (specification), `0c77288` (approval), `f33551d` (D-8), `ee203da` and `e7224fe` (ADR 0003), `2d04558`, `8dcfd5d`, `74335f2` (M1-T2), `3315dce` (T3), `ec54fd0` (T4), `f06704d` (judge), `5e32991` (T5), `866b3ca` (T6), `03f409f` (judge), `95233f2` (T7), `0f9d89e` (T8), `a8b28f7` and `8982f85` (T9), `785d0aa` (judge), `19a79a6` (T10), `0324857` (T11), `28541c4` (judge), `5087ab6`, `77f77be`, `77bc6e2`, `ed6b984`, `6fc5814` (UI decision, demo, theming), then the M1-T12 commits.

## Re-estimate (judgement, not measurement)

M0 and M1 were written by an agent in one long session, which says nothing about human effort; the spike report's figures stay the reference. Remaining for the MVP: M1-T13 (the maintainer's checks, a few hours); M2 `blocks` 1 to 1.5 weeks (figure prototyped in the spike; gallery, embed policy, image-picker port and its ADR are new); M3 `vue` 1 to 2 weeks of adapter work plus the maintainer's learning time. M4 stays at 4 to 7 weeks. Elapsed so far: M0 and M1 took about 15 hours of calendar time (2026-11-29 at 20:01 to 2026-11-30 at 11:00), mostly agent work. The MVP (M0 to M3) stays within the 12-week bound of abandonment criterion 2 (ADR 0002) with margin; M4 is outside that bound.

## Manual checks for the maintainer

Run on a workstation (decision of 2026-11-30, 00:03). Build and serve the demo without outgoing network:

```sh
scripts/ci-local.sh demo                                       # builds dist/demo/
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo
# open http://127.0.0.1:8000/
```

For each check record: date, OS, browser and version, viewport, input method or screen reader, result and notes (in this file under "Evidence", or in a message the agent will record).

**MC-1** (the spike's workstation checklist, on the M1 demo, figure checks moved to M2):

1. **Viewports**, Chrome DevTools device mode with touch, at 360 × 800, 768 × 1024 and 1280 × 800: no horizontal scrolling, including after typing a long URL in a paragraph; a tap places the caret; a long press selects a word; the toolbar, the link panel and the menu options stay usable by touch; nothing needs a drag.
2. **Keyboard only**: Tab into the toolbar, move with the arrows, Home and End, Tab into "Article body"; use every shortcut shown in the button tooltips; Enter, Tab and Shift-Tab in a list; open the link panel, submit and cancel it; focus is never lost or trapped.
3. **Accents and composition**: French text with dead keys (`^` then `e`; Option-e then `e` on macOS) in a paragraph, a heading, a list item and the slash-menu query: no lost, doubled or misplaced character. A desktop IME if available. Press **"Bold in 3 s"** and start composing before it fires: the status shows `queued`, the composed text stays intact, bold applies after the composition.
4. **Real paste** from Word or LibreOffice Writer, from Google Docs and from a web page: structure kept, no script or handler, unsafe links removed.
5. **Screen reader, if available** (Orca, NVDA or VoiceOver): the editor is announced as "Article body", editable, multi-line; toolbar buttons with their names and pressed states.

**MC-2** (slash menu and styles), at the same three viewports: type `/` at the start of a paragraph; filter (`tit`, `liste` without accent if strings are French, or `head`); move with the arrows; Enter selects; Escape closes and leaves `/query`; tap an option; with a screen reader, the menu's opening, the active option and the number of results are announced. Switch the brand and the scheme: text, focus ring and active option stay readable.

**AZERTY heading keys** (added at 02:01): on a French AZERTY layout, `Ctrl-Alt-1` to `Ctrl-Alt-3` (`Cmd-Alt` on macOS) set a heading 1 to 3. prosemirror-keymap may not fall back to the base key for Ctrl+Alt on Windows; record the OS.

### Evidence

*To be filled by the maintainer.*
