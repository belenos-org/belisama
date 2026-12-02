# Plan

**Status: accepted with ADR 0001** on 2026-11-29 at 22:37 by the maintainer: the order of work (decided at 22:13: the non-AI rich-text editor first, M0 to M4, then a later, optional AI milestone, M5), the spike's decision rule, the abandonment criteria and the M0 foundations. [ADR 0002](../decisions/0002-editing-foundation.md), accepted on 2026-11-30 at 00:03, chose ProseMirror directly and revised the MVP bound to 12 weeks. Estimates remain judgements; later milestones are refined at each milestone exit. The milestones follow the first consumer's ticket and report E (a private document of the first consumer, section 3).

## Effort

Report E's estimates are in **weeks for one developer who knows TypeScript but not ProseMirror**. They are judgements, not measurements, and they are reused here without conversion. Report E also counted cultural blocks and both a Vue and a React adapter; belisama has generic blocks only and no React adapter, so its figures are an upper bound for those lots. Maintainer review time comes on top. The time the maintainer spends writing the Vue adapter while learning Vue is **not** estimated.

| Report E lot | Weeks | Milestone here |
|---|---|---|
| ProseMirror onboarding, schema, basic commands, toolbar | 1.5–2 | M0 spike (part), M1 |
| Blocks with node views, and adapters | 1.5–2.5 | M2 (blocks), M3 (Vue) |
| Accessible slash menu | 1–1.5 | M1 |
| Paste, Markdown import and export, public HTML | 1–1.5 | M1 |
| AI suggestions in diff (changeset, decorations, apply/ignore) | 1.5–2.5 | M5 (AI milestone) |
| Dictation with fallback | 0.5–1 | M5 (AI milestone) |
| **MVP** (report E's judgement, AI lots included) | **about 6–9** | **M0 to M3, plus the AI lots of M5** |
| Hardening: accessibility, mobile iOS and Android, IME, end-to-end tests, documentation | about 4–7 more | M4 |
| **Robust version** (same) | **about 12–16** | **M0 to M5** |

Since 2026-11-30 (00:03), "mobile" means a mobile-first, responsive design checked in Chrome DevTools device mode; real iOS and Android virtual keyboards are no longer checked ([requirements E8](requirements.md#e8-mobile-first-and-how-it-is-verified)), so report E's hardening lot is an upper bound for M4.

Since the re-prioritisation of 22:13, the AI lots (1.5–2.5 and 0.5–1 weeks) move to M5. The non-AI MVP (M0 to M3) should therefore need less than report E's 6–9 weeks, but report E gives no separate total and its lot figures are judgements, not additive measurements: the spike report re-estimates M1 to M5. The `@belisama/ai` package itself is not estimated.

Ongoing maintenance comes afterwards: ProseMirror updates and browser changes.

## Milestones and exit criteria

| Milestone | Scope | Exit criteria (all must hold) |
|---|---|---|
| **M0 — Foundations and spike** | ADR 0001; workspace and checks on the model of lugos; one-week spike on the non-AI rich-text editor; ADR 0002 | ADR 0001 accepted by the maintainer. `scripts/ci-local.sh` runs format, lint, type-check, licence (with the `@tiptap-pro` deny-list), SPDX, dependency-graph, DCO and workflow checks, and each fails on a planted violation. Spike exit criteria met ([below](#m0--spike-one-week)), with its report and measurements; since 2026-11-30 (00:03) the workstation checklist is carried over to the M1 exit. ADR 0002 (foundation) accepted — **done** on 2026-11-30 at 00:03. No remote unless approved |
| **M1 — Core MVP (non-AI)** | `core`: base schema, commands, keymap, history, input rules, headless slash menu, paste cleaning, JSON and Markdown, HTML output, extension API | Invariants 3 to 9 of [design.md](design.md#invariants-each-must-have-tests) tested (1 and 2 concern suggestions, in M5). No transaction during a composition (automated composition tests). JSON and Markdown round trips for every built-in node. No network API in library code (lint and test). Coverage thresholds set by ADR 0001 and confirmed by ADR 0002 met. The spike's [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) recorded by the maintainer (decision of 2026-11-30, 00:03). Detailed criteria: the [M1 specification](#m1--specification-approved) (approved on 2026-11-30 at 00:37) |
| **M2 — Blocks** | `blocks`: figure, gallery, quote, embed, on the public extension API only | Each block: schema, parse and render rules, Markdown mapping, slash entry, attribute validation, keyboard use. No private hook used. An embed renders no remote content without an embed policy (test). The figure carries the M0 spike's cases (removed at M1-T12, last at `6fc5814`, see the [M1 report](../reports/m1-report.md#the-spikes-shared-suite)): alternative text required and editable through a labelled field that refuses an empty value; image sources on an allow-list decided by the M2 ADR (the spike accepted raster `data:` images and refused `javascript:` and `data:text/html`); a caption; Enter in the caption continues in a new paragraph after the figure |
| **M3 — Vue adapter** (written by the maintainer) | `vue`: mount, reactive state, Vue node views and slash menu as replaceable components (suggestion controls come with M5); no component-library dependency, the styled kit lives in the host (maintainer's decision of 2026-11-30, 10:17, option A) | A demo page mounts the editor with the generic blocks and one host-defined block. Agents reviewed and tested it; the code is the maintainer's |
| **M4 — Hardening** | Accessibility, mobile, IME, end-to-end tests, guides | Keyboard-only walkthrough of every feature. Screen-reader announcements checked with at least one screen reader. Manual checks in Chrome DevTools device mode at the agreed viewport sizes and with at least one input method that composes (French dead keys, or a desktop IME), recorded as evidence (decision of 2026-11-30, 00:03). End-to-end tests for paste and composition. Package READMEs complete. *Optional:* checks on a real phone, if the editor really writes on one |
| **M5 — AI (optional)** | The maintainer asked on 2026-11-30 at 16:36 to start it as soon as possible: its ADR is drafted while he writes M3, and its implementation starts once he accepts it, without waiting for M4 (whose hardening then covers M5 too). Starts with the ADR of the AI package (scope, possible `@lugos/*` dependency, calls through adapters the host controls, which SDK-free mechanisms live in `core`). Suggestions in diff applied or ignored (`prosemirror-changeset`, stale detection), dictation inserted at the cursor, the optional `@belisama/ai` package, and the suggestion controls of the Vue adapter (written by the maintainer) | That ADR accepted by the maintainer. Invariants 1 and 2 tested; apply is one transaction and one undo step in 100 % of tests; nothing inserted during a composition (dictation and apply wait for `compositionend`). `core`, `blocks` and `vue` still have no `@lugos/*`, AI SDK or network edge (dependency-graph and network checks); lugos has no edge to belisama. Keyboard and screen-reader checks of the suggestion controls; end-to-end tests for suggestions |

**MVP = M0 to M3, without AI. Robust version = M0 to M4.** The AI milestone (M5) is optional: the editor is complete without it. Publication in `0.x` happens only with the maintainer's approval; since 2026-11-30 at 16:36 the first consumer is to depend on belisama package by package through npm ([publication readiness](#publication-readiness)).

## M0 — spike (one week)

**Question.** Should `core` build on ProseMirror directly, or on the MIT core of Tiptap (`@tiptap/core` and `@tiptap/pm` only)?

**Scope: the non-AI rich-text editor** (re-scoped by the maintainer on 2026-11-29 at 22:13). The same feature set is built on both variants, framework-agnostic (plain DOM, no Vue), in `spikes/prosemirror-direct/` and `spikes/tiptap-core/`, never published:

1. **text structure**: headings, paragraphs, bullet and ordered lists, quotation (blockquote);
2. **inline formatting**: strong, emphasis and links (with the link-protocol allow-list);
3. a **figure block** with caption and alternative text, with a node view and a Markdown mapping;
4. **cleaned paste** from a word processor and from a web page, through the schema;
5. **undo and redo**;
6. **serialisation**: canonical JSON (load with validation, save) and a Markdown round trip;
7. **keyboard behaviour**: keymap, input rules, moving into and out of the figure;
8. **IME and mobile**: ordinary typing during a composition (the editor dispatches nothing during a composition), and typing with iOS and Android virtual keyboards (withdrawn on 2026-11-30 at 00:03: mobile now means a responsive layout checked in Chrome DevTools device mode);
9. **accessibility**: keyboard-only use, and the roles and names of the editable area, the figure and its fields for screen readers.

**No longer in the spike:** the suggestion in diff and dictation. Report E notes that the AI diff has to be built on either foundation, so it does not separate them. Both move to the AI milestone (M5).

**Measurements**, recorded in the spike report:

- lines of non-test code and number of dependencies (with licences) per variant;
- bundle size, minified and gzip-compressed, built locally;
- automated composition tests on ordinary typing (synthetic `compositionstart`/`compositionend`) and their limits;
- manual checks on real iOS and Android devices and with at least one IME (since 2026-11-30, 00:03: the workstation checklist instead, see the amendment below);
- keyboard and screen-reader behaviour of the commands, the figure block and its caption and alternative-text fields;
- JSON and Markdown round-trip results, with any documented loss;
- the `argparse` version and declared licence resolved in each installed tree, checked against the named exception ([decisions.md](decisions.md), [facts.md](facts.md#licence-finding-markdown-it-and-argparse)).

**Spike exit criteria** (all must hold):

- both variants implement items 1 to 9, or the report states precisely what is missing and why;
- loading then saving gives identical JSON for every fixture; Markdown export then import gives back the same document for every node of the set, or the loss is documented;
- one undo step reverses each command of the set, and redo restores it;
- hostile paste fixtures yield no raw HTML, script, event-handler attribute or disallowed link protocol;
- automated composition tests pass on both variants, and the manual device and IME checks are recorded as evidence;
- every feature of the set is usable with the keyboard alone;
- both installed trees pass the whole-tree licence check with no exception other than the named `argparse` exception, and contain no `@tiptap-pro/*`;
- the measurements above are recorded, and ADR 0002 is written and submitted to the maintainer.

> **Amendment of 2026-11-30, 00:03 CET** (maintainer's decisions). ADR 0002 is accepted. "Mobile" now means a mobile-first, responsive design ([requirements E8](requirements.md#e8-mobile-first-and-how-it-is-verified)). The manual checks of these criteria are reduced to a **workstation checklist** run by the maintainer: Chrome DevTools device mode at two or three sizes (for example 360 × 800, 768 × 1024 and 1280 × 800), keyboard only, accents and dead keys (composition in Chrome and Safari on macOS; a desktop IME if available), real paste from Word, Google Docs and a web page, and a screen reader if available ([checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer)). It does **not** block the start of M1 but is **required before M1 exits**. Device mode does not reproduce real virtual keyboards, autocorrect, prediction or the iOS selection handles: an accepted residual risk, no longer an exit condition.

**Decision rule** (accepted with ADR 0001 on 2026-11-29 at 22:37). Prefer ProseMirror directly unless the Tiptap variant needs at least 30 % less code for the same feature set **and** passes the same IME, mobile and accessibility checks **and** brings no dependency outside the allow-list (the named `argparse` exception aside). The decision is written as ADR 0002 and needs the maintainer's acceptance.

## M0 — foundations

| # | Deliverable | Blocked by |
|---|---|---|
| T1 | ADR 0001 accepted (or amended) — **done**: accepted on 2026-11-29 at 22:37 | Maintainer |
| T2 | Bun workspace, split tsconfigs (core and blocks with `lib` DOM and `types: []`), Biome (no `node:*`, no framework import in core and blocks), Vitest, `scripts/ci-local.sh` with stages, telemetry off — **done** (pins re-verified on 2026-11-29 at 22:39, no difference) | T1 |
| T3 | Licence scan (whole tree, `OR`/`AND` expressions, `@tiptap-pro/*` and Tiptap registry deny-list, `.npmrc` check, the named `argparse` `PSF-2.0` exception with tests showing that another `PSF-2.0` package and `argparse` under another licence fail) and SPDX check, with tests — **done** (also refuses packages resolved from another registry in `bun.lock`, and registries or scopes in `bunfig.toml`) | T2 |
| T4 | `dependency-graph.json` and its check (no `@lugos/*` and no AI SDK in `core`, `blocks` or `vue`, no edge outside the graph), with tests — **done** (`core` lists no `prosemirror-*` module until ADR 0002; `vue` is a peer of the adapter; no `ai` entry) | T3 |
| T5 | Network-API lint rule for library code, with tests — **done** (Biome `noRestrictedGlobals` for the bare globals, plus `scripts/check-network.ts` on tokens for member and computed access, `sendBeacon` and remote or computed dynamic imports, in `core`, `blocks` and `vue` sources) | T2 |
| T6 | DCO check and workflow definition (no publish step), with tests — **done** (also `CODEOWNERS` and Changesets without publish; the workflow refuses publish tokens and the Tiptap registry) | T3 |
| T7 | Spike (above) and ADR 0002 — **automated part done** on 2026-11-29 at 23:24: both variants in `spikes/`, one shared suite of 95 tests green on both, measurements in the [spike report](../spikes/m0-spike-report.md). [ADR 0002](../decisions/0002-editing-foundation.md) **accepted** on 2026-11-30 at 00:03 (ProseMirror directly: the Tiptap variant needed 23.9 % less code, below 30 %). **Remaining**: the [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) (maintainer), not blocking for the start of M1, required before M1 exits | T2 |

The scripts may be adapted from lugos's (same author, same licence) by copying them into this repository; copying is not a dependency. Only the later, optional AI package may depend on `@lugos/*`.

Rules: one `git commit -s` per task, directly on `main`; planted-violation fixtures are generated in a temporary directory at test time; the remote is created only with approval.

## M1 — specification (approved)

**Status: Approved** by the maintainer on 2026-11-30 at 00:37 CET, as written. Proposed on 2026-11-30 at 00:13 CET (commit `5a118ff`; earlier versions of this page said 00:15, which was wrong). His answers to D-1 to D-12 are recorded under [Decisions to take](#decisions-to-take-adr-0003-and-the-maintainer) and in the [decisions log](decisions.md); the design ones go into ADR 0003 (task M1-T1). The touch-target size of D-8 followed at 00:43: 44 × 44 CSS pixels by default, adjustable by the host.

Sources: [ADR 0001](../decisions/0001-foundations.md) (sections 3, 5, 8 and 11: build tool, public API report, size report and the server-side HTML strategy are M1 work), [ADR 0002](../decisions/0002-editing-foundation.md) (accepted: modules, separate Markdown entry, happy-dom, size targets, coverage, consequences for M1), [requirements](requirements.md) E1, E3, E4, E7, E8, E9, E10 and E11, [design](design.md), the [spike report](../spikes/m0-spike-report.md) and its shared suite (`spikes/shared/suite.ts`), and lugos's M1 specification as a model for the format.

### Goal

`@belisama/core` becomes the **non-AI editing core of the MVP**, on ProseMirror directly, framework-agnostic and without network:

- **G1.** A host mounts the editor on a plain DOM element and writes a structured article (E1) with commands, a documented keymap, input rules and undo and redo. It receives change events and saves canonical JSON (E4).
- **G2.** Untrusted content never yields raw HTML or a disallowed link: paste (E9), Markdown import (E10) and JSON load all go through the schema and its validators.
- **G3.** A host defines its own block through the **public extension API** and registers it like a built-in node (E3): schema, parse and render rules, Markdown mapping, attribute validation, a framework-agnostic node view and slash-menu entries.
- **G4.** A **headless slash menu** (E7) with keyboard navigation and the semantics of the ARIA combobox and listbox pattern; the host or an adapter renders it.
- **G5.** **HTML output** from the same schema, usable on the server for previews and public pages (E11).
- **G6.** **Minimal, responsive styles**, mobile-first (E8), for what belisama renders.
- **G7.** The promises hold mechanically: no transaction during a composition, no network API, no side effect on import, only the `prosemirror-*` edges of ADR 0002, and the size and coverage targets of ADR 0002.

Effort (the spike's judgement, not a measurement): 2.5 to 3.5 weeks for one developer.

### Scope

1. **Base schema.** `doc`, `paragraph`, `heading` (levels: decision D-2), `blockquote` (decision D-3), `bullet_list`, `ordered_list`, `list_item`, `horizontal_rule`, `hard_break`, `text`; marks `strong`, `em`, `code` and `link`. This is the README's base schema; inline code, hard breaks and horizontal rules were losses of the spike and become built-in. A gap cursor (`prosemirror-gapcursor`) lets the caret stand next to atomic blocks.
2. **Commands.** Toggle each mark, set paragraph and heading levels, wrap in and lift from lists and quotes, sink and lift list items, insert a horizontal rule and a hard break, set and remove a validated link, undo and redo. Every programmatic command reports `done`, `queued` (a composition is in progress) or `refused` (it does not apply, or its input is invalid), as in the spike.
3. **Keymap.** The spike's shortcuts (strong, emphasis, paragraph, headings, lists, quote, undo, redo; Enter, Tab and Shift-Tab in lists), plus inline code and a hard break, documented as a table in the package README.
4. **Input rules.** The spike's rules (`# ` to `### `, `- `, `* `, `+ `, `1. `, `> `), plus `---` for a horizontal rule; Backspace right after a rule undoes it.
5. **History.** `prosemirror-history`; loading a document (JSON or Markdown) replaces the state and is not an undoable step.
6. **Cleaned paste.** HTML from word processors and web pages parsed through the schema only; Word and Google Docs quirks handled as in the spike; images dropped while `core` has no image node (the figure comes with `blocks`, M2).
7. **Validated links.** One link-protocol allow-list (http, https, mailto and relative URLs in the spike; extension: decision D-4) applied by `setLink`, paste, Markdown import, JSON load and HTML output.
8. **Canonical JSON.** `getJSON()` returns a deep copy (ADR 0002); `setJSON()` validates against the schema and the block validators and fails with a typed error, leaving the editor unchanged.
9. **Markdown, behind a separate entry point** (`@belisama/core/markdown`, ADR 0002): CommonMark through `prosemirror-markdown`, raw HTML off, a documented mapping for every built-in node and mark and for registered blocks.
10. **Composition guard.** belisama dispatches nothing during a composition; programmatic changes (commands, `setJSON`, `setMarkdown`, `setLink`, slash-menu selection, block insertion) are queued and run after `compositionend`, in order.
11. **Extension API** (shape: ADR 0003): `defineNode` and `defineMark` (ADR 0003, section 3), used by the built-ins too, with a name, a node specification, parse and render rules, a mandatory Markdown mapping, an attribute validator, an optional framework-agnostic node view, optional commands and slash-menu entries; registration at editor creation; the built-in nodes use the same public API.
12. **Headless slash menu.** Trigger detection, query, accent- and case-insensitive filtering of the registered entries, active item, keyboard navigation, selection as one transaction, and the ARIA attributes the renderer must apply (combobox and listbox pattern, polite announcements).
13. **HTML output** for server-side rendering, from the same schema (strategy: decision D-7, ADR 0003).
14. **Minimal responsive styles** (`@belisama/core/style.css` or equivalent, decision D-8): ProseMirror's required rules, wrapping of long words and URLs, no fixed width, no breakpoint of its own.
15. **Ports.** Localised strings (every user-facing string: the editable area's name, the menu's name, the announcements) supplied by the host, with defaults (decision D-9).
16. **Tooling** owed to M1 by ADRs 0001 and 0002: `dependency-graph.json` edges of `core`, package `exports` and build, public API report, size and line report, a licence check that reads every installed `name@version`, and a demo page built offline for the manual checks.

### Non-goals

- **Blocks**: figure, gallery, quote with attribution, embed, the image-picker port and the embed policy — M2 (`blocks`), on the extension API delivered here.
- **The Vue adapter** — M3, written by the maintainer. M1 only makes sure that `core` exposes what the adapter needs (state, node-view factory, slash-menu state).
- **AI**: suggestions in diff, `prosemirror-changeset`, dictation, `@belisama/ai` — M5.
- A rendered toolbar or a rendered slash menu inside `core` (headless only, unless decision D-6 adds a minimal plain-DOM renderer).
- Code blocks, tables, strikethrough, task lists, images inside text: outside the base schema. Imported Markdown keeps their text (paragraph or literal text), as in the spike.
- End-to-end browser tests (tool chosen in M4), real-phone checks (accepted residual risk), screen-reader certification.
- Document migrations or schema versioning, real-time collaboration, publication.

### Criteria

Automated criteria run on happy-dom (ADR 0002) under Bun and under Node, offline. Each has at least one test whose name starts with its ID. Fixtures are the spike's (`spikes/shared/fixtures.ts`), moved into `packages/core/test` and extended. "The test block" is a block defined only in the tests through the public API (generic name, two validated attributes, a node view and a slash entry); no product block is used.

| ID | Given | When | Then |
|---|---|---|---|
| FR-S1 | An editor created with default options | Its schema is read | It has exactly the nodes and marks of scope item 1. A JSON fixture for each loads, and saving it gives identical JSON |
| FR-C1 | Each command of scope item 2, on a fixture where it applies, then on one where it does not | It runs | Where it applies: the document matches the fixture's expected result, the command returns `done`, one undo step restores the document and redo reapplies it. Where it does not: it returns `refused` and no transaction is dispatched |
| FR-C2 | The keymap table of the package README | Each documented key is pressed (synthetic key events) | The mapped command runs; Enter, Tab and Shift-Tab split, sink and lift list items; the hard-break key inserts a `hard_break` |
| FR-C3 | An empty paragraph | Each documented input-rule trigger is typed, then Backspace | The rule produces its node; Backspace right after it restores the typed text |
| FR-C4 | An edited document | `setJSON` or `setMarkdown` loads another document, then undo runs | The loaded document stays: loading is not undoable |
| FR-P1 | The spike's five hostile paste fixtures, plus fixtures with inline code, a hard break and a horizontal rule | Each is pasted | Neither the DOM nor the JSON contains a `script`, `style`, `iframe`, `object` or `embed` element, an `on*` attribute or a disallowed URL. Word headings, strong and emphasis are kept; the Google Docs wrapper does not make everything strong; images are dropped and their surrounding text is kept |
| FR-P2 | The spike's 10 hostile URLs (`javascript:` in any case and with leading spaces, tab, newline or NUL; `vbscript:`; `data:text/html`; `file:`; empty) and the allowed forms | They reach `setLink`, paste, Markdown import and JSON load | Allowed forms become links. Hostile ones: `setLink` returns `refused`; paste and Markdown keep the text without the link; JSON load fails with the typed error |
| FR-J1 | Every JSON fixture (each built-in node and mark, and the test block) | It is loaded then saved | The saved JSON equals the fixture |
| FR-J2 | The value returned by `getJSON()` | It is mutated (attributes included) | The editor's document and the next `getJSON()` are unchanged |
| FR-J3 | The spike's six invalid documents and five non-documents, plus a test block whose attributes fail its validator | `setJSON` runs | It throws the typed document error; the document and the history are unchanged; no transaction is dispatched |
| FR-J4 | A change listener supplied by the host | One transaction changes the document; another changes only the selection | The listener is called once for the first and not for the second |
| FR-M1 | The Markdown entry and a document using every built-in node and mark, and the test block | It is exported then imported | The same document comes back. The only documented loss: heading levels above the configured maximum |
| FR-M2 | Markdown containing a code block, a table, raw HTML, strikethrough and an image inside text | It is imported | No text is lost (paragraph or literal text) and no raw HTML enters the document |
| FR-M3 | The library built with the size script | The main entry's bundle is inspected | It contains no module of `prosemirror-markdown` or `markdown-it`; the Markdown entry loads them |
| FR-M4 | A block defined without a Markdown mapping | The editor is created with it | Creation fails with the typed configuration error |
| FR-I1 | A synthetic composition in progress (`compositionstart` without `compositionend`) | Each programmatic path runs: every command, `setJSON`, `setMarkdown`, `setLink`, a test-block command and a slash-menu selection | Each returns `queued`; `view.dispatch` is called 0 times by belisama and the JSON is unchanged. After `compositionend` the queued changes run in order. An invalid document is still refused at once |
| FR-I2 | A composition in progress | A key event flagged `isComposing` (a shortcut, Enter, an arrow key in an open menu) arrives, and text that would match an input rule is composed | The keymap and the slash menu ignore the key; the input rule declines; the document is unchanged by belisama |
| FR-X1 | The test block registered at creation | It is inserted by its command and by its slash entry, saved, loaded, exported to Markdown and back, rendered to HTML and pasted as HTML | Each operation preserves its attributes and content; its node view is created on insertion and destroyed on removal |
| FR-X2 | Two blocks with the same name, a block named like a built-in node, or an invalid node specification | The editor is created | Creation fails with the typed configuration error naming the block; no DOM is touched |
| FR-X3 | The built-in nodes and marks | The default schema is rebuilt from the exported public definitions only | It equals the editor's default schema (built-ins use no private hook) |
| FR-L1 | The caret at the start of an empty textblock or after a space, then inside a word (`and/or`) and inside inline code | `/` is typed | Only the first case opens the menu, with an empty query and every registered entry in registration order |
| FR-L2 | An open menu with entries whose labels or keywords carry accents and capitals | A query is typed (for example `legende` for "Légende") | Matching ignores case and accents; with no match the list is empty and the "no result" announcement is emitted |
| FR-L3 | An open menu | ArrowDown, ArrowUp, Enter and Escape are pressed | The active item moves and stops at the first and last option (no wrapping); Home and End are left to the caret; Enter selects it; Escape closes the menu and leaves `/query` in the text; focus stays in the editable area throughout; no key reaches the document while the menu handles it |
| FR-L4 | An open menu with a query | An entry is selected by Enter or by a pointer click on its option | The `/query` text is removed and the entry's command runs in one transaction; one undo step restores the document with `/query` |
| FR-L5 | The ARIA attributes exposed by the headless menu, applied by the test renderer | The menu opens, the active item changes, the query changes and the menu closes | While open: the editable area references the listbox (`aria-controls`) and the active option (`aria-activedescendant`), with `aria-autocomplete="list"` (ADR 0003, section 6: no `aria-expanded` and no change of `role` on the editable area); the listbox has `role="listbox"` and an accessible name; each option has `role="option"`, a unique id and `aria-selected` true only when active. The opening, each change of the number of results and the closing are announced through a polite live region. When closed, the three attributes are removed |
| FR-H1 | Every JSON fixture | It is rendered with the HTML output, without any DOM global | The HTML equals the serialisation of ProseMirror's `DOMSerializer` output on happy-dom for the same document (editing-only parts excluded) |
| FR-H2 | Text and attributes containing `<`, `>`, `&`, quotes and `<script>`, and a hostile document | They are rendered | Text and attribute values are escaped; no `on*` attribute or disallowed URL is produced; a hostile document is refused with the typed document error before rendering |
| FR-H3 | Bun and Node, with no `document` or `window` global | The HTML entry is imported and used | It works; importing it defines no global |
| FR-Y1 | The stylesheet | A static test reads it | It includes ProseMirror's required rules, wraps long words, sets no width or minimum width above 320 CSS pixels and no width breakpoint, and is listed in the package's `sideEffects`. If belisama renders controls (D-6), their target size comes from one custom property whose default is `44px` (D-8) |
| FR-G1 | Each entry point of `core` | It is imported | No `globalThis` key is added, no timer starts, no listener is registered and the DOM is unchanged |
| FR-G2 | Strings supplied by the host for every user-facing text | The editor and the menu are used, and the announcements fire | No default string appears in the DOM or in the announcements |
| FR-G3 | The editable area | The editor is created with the host's label | It has `role="textbox"`, `aria-multiline="true"` and the label as its accessible name |
| FR-G4 | `dependency-graph.json` and the installed tree | `check` runs | `core`'s external edges are exactly the modules of ADR 0002 that `core` imports, at exact versions (since ADR 0006, 2026-12-01: as caret ranges whose lower bound is the version locked in `bun.lock`); a planted second installed version of a package with a refused licence fails the licence check |
| FR-G5 | The sources of `core` and its bundles | `check` and the size script run | The network check and the lint pass, and no bundle contains `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon` |

**Manual criteria** (run by the maintainer on a workstation, required before M1 exits, recorded as evidence with date, OS, browser and version, viewport, input method or screen reader, result and notes):

- **MC-1.** The spike's [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) (decision of 2026-11-30, 00:03), run on the M1 demo since the spikes were removed at 10:45, its figure checks moved to M2 ([M1 report](../reports/m1-report.md#manual-checks-for-the-maintainer)).
- **MC-2** (proposed, decision D-12). On the M1 demo page, in Chrome DevTools device mode at 360 × 800, 768 × 1024 and 1280 × 800: no horizontal scrolling with a long URL; the slash menu opened, filtered and used with the keyboard only and by tapping an option; French dead keys in a heading, a list item and the menu query; a screen reader, if available, announces the menu, its active option and the number of results.

### Non-functional requirements

Quantified only from targets already accepted (ADR 0001, ADR 0002):

- **NFR-1. Coverage** of `core`: at least 90 % of lines and 85 % of branches (Vitest with v8 on Node 22).
- **NFR-2. Size**, measured as in the spike (Bun bundler, minified, gzip -9): `core` main entry with its ProseMirror modules at most **90 KB**; with the Markdown entry at most **140 KB**. The size check fails above a target.
- **NFR-3. Code lines** of `core` (no tests, blank or comment lines, counted as in the spike): at most **3,000** at the M1 exit.
- **NFR-4. Offline and deterministic**: every stage after `install` runs with `--network=none`; no wall-clock time or randomness in tests; both runners pass the same files.
- **NFR-5. Accessibility**: WCAG 2.2 AA for what `core` renders or specifies, including reflow at 320 CSS pixels (1.4.10), a target size of at least 24 × 24 CSS pixels for its controls (2.5.8; belisama's default is 44 × 44 through a custom property the host may lower to 24 × 24, decision D-8) and no drag-only action (2.5.7). Checked by FR-L5, FR-G3, FR-Y1 and the manual criteria.

### Tasks

Each task is test-first: the tests of its criteria are written and observed failing for the right reason before the code, then refactored green. One `git commit -s` per task, directly on `main`; `scripts/ci-local.sh all` green before each commit; a short self-review per task, then the M1 report to the maintainer.

| # | Deliverable (criteria) | Owner | Blocked by |
|---|---|---|---|
| M1-T1 | This specification approved (**done** on 2026-11-30 at 00:37); [ADR 0003](../decisions/0003-core-design.md) proposed at 00:56 after an independent review, **accepted** at 01:01 (questions settled under the maintainer's rule of 01:00) — **done**; written and accepted (extension API, HTML rendering on the server, CSS strategy, slash-menu ARIA mapping and rendering, build tool and API report: decisions D-1 to D-11) | Agent writes; maintainer decides | Maintainer |
| M1-T2 | Tooling: `core` edges in `dependency-graph.json` and dependencies from the committed lockfile (`lock` stage, allow-listed versions already verified); `exports` for `.`, `./markdown`, the HTML entry and the stylesheet; build and API report (D-10); licence check of every installed `name@version` (FR-G4); size and line check adapted from `scripts/spike-metrics.ts` (NFR-2, NFR-3, FR-M3, FR-G5); an offline demo stage with a Content-Security-Policy that blocks remote requests  — **done** on 2026-11-30 at 01:10: licences read every `name@version` of Bun's store; the graph pins third-party edges to exact versions and refuses unused ones; `tsc -b` build with SPDX stamping and stylesheet copy, `api/core.d.ts` snapshot; `scripts/check-size.ts` (main ≤ 90 KB, with Markdown ≤ 140 KB, ≤ 3,000 lines, no Markdown module outside `./markdown`, no network API name in any bundle); `demo` stage with a checked Content-Security-Policy. Dependencies are added to `core`'s `package.json` by the task whose sources first import them. **Deferred** (judge, 01:25): the `./markdown`, `./html` and `./style.css` exports are added by M1-T8, M1-T9 and M1-T11 with their sources; until then FR-M3's rule has no Markdown bundle to inspect. The build empties `dist` first and stamps the SPDX header that `tsc` drops from declarations, then fails on any emitted file still without it | Agent | M1-T1 |
| M1-T3 | **Tracer bullet**: `createEditor` on a DOM element with paragraphs and text; `getJSON` copy, `setJSON` with the typed error, change listener, `destroy`; strings port; accessibility attributes; no side effect on import (FR-J2, FR-J3 in part, FR-J4, FR-G1 to FR-G3)  — **done** on 2026-11-30 at 01:14: `createEditor`, `getJSON` (deep copy), `setJSON` with `DocumentError`, `onChange`, `destroy`, the strings port, the id prefix (ADR 0003 §6), FR-G1 by a child-process import probe (`scripts/test/entries.test.ts`); FR-J2's attribute case waits for nodes with attributes (M1-T6) | Agent | M1-T2 |
| M1-T4 | Composition guard and command runner with `done`, `queued` and `refused` (FR-I1 and FR-I2 for the paths that exist; each later task adds its own paths to these tests)  — **done** on 2026-11-30 at 01:16: `setJSON` queues during a composition and runs after `compositionend` in request order, `onSettled` reports the final outcome, invalid input still throws at once, `destroy` drops the queue; FR-I2 has no key handler to test yet (M1-T6, M1-T10). Corrected at 01:25 after the judge: a change requested while earlier ones wait runs after them (request order), and the queue also runs when prosemirror-view leaves a composition without `compositionend` (key, input or pointer events) | Agent | M1-T3 |
| M1-T5 | Extension API: `defineNode`, `defineMark` and their companions, registry, typed configuration errors, attribute validators, framework-agnostic node view; the test block (FR-X1 in part, FR-X2, FR-J3) — **done** on 2026-11-30 at 01:37: `defineNode`, `defineMark`, `insertNode`, `createEditor({ extensions, nodeViews })`, `editor.run(name, ...args)`, validators on JSON load and in commands, node views with their context, the registration checks of ADR 0003 §3 (names, built-ins, Markdown mapping, commands, ProseMirror refusals, `toDOM` restriction); the test block and a test mark in `packages/core/test/support/test-block.ts`. Left to later tasks: the slash entry, Markdown, HTML and paste of FR-X1 (M1-T8 to M1-T10), `keymap` and `inputRules` (M1-T6) | Agent | M1-T4 |
| M1-T6 | Base schema on the extension API; commands, keymap, input rules, history and gap cursor (FR-S1, FR-C1 to FR-C4, FR-X3, FR-J1; FR-J2 mutating `attrs`, the only objects `toJSON` shares; state replacement keeps the plugins) — **done** on 2026-11-30 at 01:47: built-in definitions (`baseDefinitions`, option `headingLevels` with the paste mapping of ADR 0003 §2), the link mark with its allow-list on JSON load (setting links and paste stay in M1-T7), 14 commands, the keymap and the input rules documented in the package README, history (loading is not a step), gap cursor; FR-S1, FR-C1 to FR-C4, FR-X3, FR-J1, FR-J2 tested. `insertHorizontalRule` has no refusing fixture in the base schema (decisions, 01:47). An independent judge reviewed M1-T5 and M1-T6 (accept with findings, no blocker); corrected at 02:01: FR-I1 for every command and a block command, FR-I2 for every key and input rule (keys flagged `isComposing` are now filtered by belisama), mark rules that kept neither inline nodes nor marks, `toggleBlockquote` lifting the wrong wrapper, and ten minor findings (culprit naming with forward references, validation of filled content, typed errors for host code, view in the pre-check, every render checked, denied tags and resource attributes, deep freezing, `<ol start>` parsing, command coverage from the registry, malformed definitions) | Agent | M1-T5 |
| M1-T7 | Link allow-list and cleaned paste (FR-P1, FR-P2) — **done** on 2026-11-30 at 02:08: `linkProtocols` (ADR 0003 §2), `setLink` and `unsetLink`, a paste plugin that drops invalid or refused nodes and marks and keeps their text; the spike's fixtures moved to `packages/core/test/support/fixtures.ts` and extended (inline code, hard break, rule, allowed URLs). FR-P2's Markdown path is tested with the Markdown entry (M1-T8) | Agent | M1-T6 |
| M1-T8 | Markdown entry: built-in mapping, block mappings, losses documented (FR-M1 to FR-M4) — **done** on 2026-11-30 at 02:13: `@belisama/core/markdown` with `markdownCodec`, `getMarkdown` and `setMarkdown` (through `setJSON`, so queued and not undoable); CommonMark names, fenced blocks, losses and custom mappings; import never throws and keeps the text of what the schema lacks; the link check also refuses U+FFFD and hostile percent-decoded forms (decisions, 02:13) | Agent | M1-T6 |
| M1-T9 | HTML output for the server (FR-H1 to FR-H3), on the strategy of D-7 — **done** on 2026-11-30 at 02:17: `@belisama/core/html` with `renderHTML` and `htmlRenderer`; validation as `setJSON`, `DOMSerializer` rules (holes, null attributes, marks kept open, `spanning`, `blockArraysIn`), happy-dom's escaping, `href` and `cite` re-checked; FR-H3 probed in a child process with no DOM (`scripts/test/html-entry.test.ts`). The editing plugins moved to `plugins.ts`, so the HTML entry does not load them (30.6 KB gzip); the independent judge of M1-T7 to M1-T9 (accept with findings, no blocker) found two major issues (raw-text containers in server HTML; cleaned paste breaking the schema) and seven minor ones, all corrected at 02:43 (decision of 02:43) | Agent | M1-T6 |
| M1-T10 | Headless slash menu and its ARIA attributes (FR-L1 to FR-L5), with the test renderer — **done** on 2026-11-30 at 09:34: `slash` entries on node definitions (checked at registration), built-in entries for paragraph, headings, quote, both lists and the rule; `editor.menu` (`state()`, `select(id)`, `close()`), `onMenu` and `onAnnounce` options, a default polite live region; filtering without case or accents; arrows without wrapping, `Enter`, `Escape`, Home and End left to the caret; selection in one transaction and one undo step; ARIA of ADR 0003 §6 on the editable area, listbox and options; the test renderer in `packages/core/test/support/menu-renderer.ts`; FR-L1 to FR-L5, FR-I1, FR-I2, FR-X1 (slash part) and FR-G2 tested (decision of 09:34) | Agent | M1-T5 |
| M1-T11 | Minimal responsive styles (FR-Y1) and the demo page (plain DOM: toolbar, slash menu renderer, the test block) for the manual criteria — **done** on 2026-11-30 at 09:40: `@belisama/core/style.css` in `@layer belisama` (ProseMirror's required rules with their MIT notice, `.belisama-editor`, `.belisama-menu`, `.belisama-menu-option`, `.belisama-live`, `--belisama-target-size: 44px` and colour properties), `sideEffects: ["**/*.css"]` and the `./style.css` export; FR-Y1 as a static check (`scripts/lib/style.ts`) with planted violations; the demo (`scripts/ci-local.sh demo`, then serve `dist/demo/`): toolbar, slash-menu renderer, test block, JSON, Markdown and HTML outputs; checked by the agent in headless Chromium at 360 × 800 (decision of 09:40); the independent judge of 785d0aa, M1-T10 and M1-T11 (accept with findings, no blocker) found two major issues (`setJSON` left the renderer with an open menu; Markdown block markers after a hard break) and six minor ones, all corrected at 09:54 (decision of 09:54); the demo was rebuilt by atomic design at 10:22 after the maintainer's decision of 10:17 (tokens, atoms, molecules, organisms; APG toolbar, link panel, styled menu) | Agent | M1-T7, M1-T10 |
| M1-T12 | Package README (purpose, install line, minimal example, API surface, keymap table, Markdown mapping, non-goals), repository README and context truthful, coverage and size gates at their final values (NFR-1 to NFR-3), `spikes/` handled per D-11, M1 report to the maintainer with evidence for every criterion — **done** on 2026-11-30 at 10:55: package and repository READMEs updated (status, non-goals, theming, slash-menu ARIA), gates unchanged and met (336 tests under each runner, 98.19 % lines, 92.67 % branches, 78,184 B, 125,553 B with Markdown, 1,950 lines), `spikes/` and `scripts/spike-metrics.ts` removed after `6fc5814` with every reference (workspaces, Biome, Vitest, network and lint checks, `ci-local.sh`), the install stage starts from an empty `node_modules` (113 packages read by the licence check), an FR-X1 paste test, a "Bold in 3 s" composition check in the demo for MC-1, the [M1 report](../reports/m1-report.md) (decision of 10:55); the independent judge of `28541c4..abbbbff` (accept with findings, no blocker or major: 6 minor, 6 nits on FR-Y1's check, statuses, traceability and demo accessibility) was answered at 11:07 (decision of 11:07) | Agent | M1-T8, M1-T9, M1-T11 |
| M1-T13 | Manual criteria MC-1 (and MC-2 if retained), recorded as evidence; also, added on 2026-11-30 at 02:01 after the judge of M1-T5 and M1-T6: the `Mod-Alt-1` to `Mod-Alt-3` heading keys on a French AZERTY layout (prosemirror-keymap may not fall back to the base key for Ctrl+Alt on Windows) | Maintainer | MC-1: none (can run now); MC-2: M1-T11 |

M1 exits when every FR criterion has a green test under both runners, NFR-1 to NFR-5 hold, the manual criteria are recorded, and the maintainer accepts the M1 report.

### Controls

- `scripts/ci-local.sh all` (DCO, format, lint, type-check, licences, SPDX, dependency graph, network, workflow, `bun test`, Vitest with coverage) before every commit; the size and line check joins `check` in M1-T2.
- Criterion traceability: each FR ID has at least one test named `<ID>:`; the M1 report lists the test for each.
- The spike's shared suite stays green until `core`'s own tests cover its behaviours (ADR 0002), then follows D-11.
- No code in `packages/vue`; no `@lugos/*`, AI SDK or network edge in `core`.

### Decisions to take (ADR 0003 and the maintainer)

| # | Question | Proposal |
|---|---|---|
| D-1 | One ADR 0003 for M1's design questions, or one ADR per question | One ADR 0003, with one section per question |
| D-2 | Heading levels | Configurable by the host, default 1 to 3 as in the spike |
| D-3 | A plain `blockquote` in `core`, given that `blocks` adds a `quote` with author and source in M2 | Keep `blockquote` in `core` (Markdown `>`); the M2 `quote` adds attribution |
| D-4 | Link protocols | The spike's allow-list by default; the host may add protocols, never `javascript:`, `vbscript:`, `data:` or `file:` |
| D-5 | ARIA mapping of the slash menu on a `contenteditable`: keep `role="textbox"` with `aria-controls` and `aria-activedescendant`, or switch the editable area to `role="combobox"` while the menu is open | Decide in ADR 0003 from the ARIA 1.2 pattern, then confirm with a screen reader (MC-2) |
| D-6 | Headless menu only, or also a minimal plain-DOM renderer in `core` for hosts without a framework | Headless only, with attribute helpers; the demo's renderer stays in the demo |
| D-7 | HTML on the server: a pure JSON-to-HTML string renderer that interprets the array form of the render specifications (no DOM needed), or `DOMSerializer` with a DOM supplied by the host | The pure renderer, checked against `DOMSerializer` by FR-H1 |
| D-8 | CSS strategy: a plain stylesheet entry, cascade layer or not, class prefix, custom properties for theming; and the touch-target size of belisama's own controls | A plain CSS entry in `@layer belisama`, custom properties, no breakpoint; **44 × 44 CSS pixels** to be confirmed |
| D-9 | Default language of the strings | English defaults; the host supplies French |
| D-10 | Build tool and public API report (deferred to M1 by ADR 0001) | `tsc` emits JavaScript and declarations to `dist`; an API snapshot of the declarations, as in lugos |
| D-11 | `spikes/` at the M1 exit | Remove them from the workspaces and the tree once `core`'s tests cover the shared suite; Git history keeps them |
| D-12 | The extra manual criterion MC-2 on the M1 demo | Keep it: the slash menu and the styles are new since the spike |

**Maintainer's answers (2026-11-30, 00:37 CET).** The specification is approved and every proposal above is accepted as written, with two precisions:

- **D-5** (option B): the agent decides the ARIA mapping in ADR 0003 from the WAI-ARIA combobox pattern, verified at its source and dated in [facts.md](facts.md); the screen-reader check of MC-2 confirms it before M1 exits.
- **D-8**: the CSS strategy is accepted (a plain CSS entry in `@layer belisama`, custom properties, no breakpoint). The touch-target size, left open at 00:37, was **decided at 00:43 (option A)**: **44 × 44 CSS pixels by default**, through a CSS custom property that the host may lower down to the AA floor of 24 × 24 ([decisions](decisions.md), [facts](facts.md#1d-target-sizes-verified-for-d-8-2026-11-30-0038-cet)).

## M2 — specification

**Status: settled by the agent** on 2026-11-30 at 11:27 CET under the maintainer's rule of 10:36 (open to his veto), with [ADR 0004](../decisions/0004-blocks-design.md); proposed at 11:20 (`0f57325`) and revised after an independent review (11:25: reject as written; 2 blockers, 9 major and 10 minor findings, all answered). The scope is the M2 row above, accepted with ADR 0001. M2 starts before M1's exit: the maintainer asked at 11:10 why the agent stopped when nothing blocked, read as his go-ahead to work on M2 while he runs M1-T13; a finding of those checks is fixed in `core` first.

### Goal

`@belisama/blocks` gives a host the **generic blocks of an article** — figure, gallery, quote with attribution, embed — on `core`'s public extension API, with no network, no private hook, and ports (image picker, embed picker, embed policy, host validation) through which the host supplies images, links, players and rules (E1, E2, E9 to E11).

### Scope

1. **`core` additions** (ADR 0004, sections 1 to 5): resource attributes, the image check and `imageProtocols`; `runCommand` and `NodeViewContext.run`; `nodeRefusal`; the Markdown `rewrite`; the port types; isolating textblocks under core's keys.
2. **Package** `@belisama/blocks`: factories `figure`, `gallery`, `quote`, `embed`, `blocks`; `BlockStrings`; host `validate`; `style.css`; README; build, API snapshot, size, coverage and checks.
3. **The four blocks** of ADR 0004, sections 6 to 9: schema, parse and render rules, Markdown mapping, validation, commands, slash entries, keys; the figure's and the embed's node views.
4. **Demo**: the blocks, a fake image picker returning local `data:` images, an embed picker, and an embed policy that builds a placeholder element (no network).

### Non-goals

Upload, storage, resizing, dimensions read from files, responsive sources (`srcset`), decorative images, players inside belisama, Vue node views (M3), product blocks (artwork, event, venue, review: the host's).

### Criteria

Automated, on happy-dom under Bun and Node, offline; each has a test whose name starts with its ID.

| ID | Given | When | Then |
|---|---|---|---|
| FR-R1 | A definition declaring `resources: { src: 'image' }`, and one that does not | Each writes `src` on `img`, on another tag, or `srcset` | Only the first, on exactly `img`, is accepted; the others fail with the configuration error (at registration, or at the first render for a node with required attributes) |
| FR-R2 | Allowed image sources (http, https, relative, `data:image/png`, `jpeg`, `gif`, `webp` with or without parameters and in any case) and hostile ones (`javascript:` in any form, `data:image/svg+xml`, `data:image/avif`, `data:text/html`, a `data:` seen only decoded, `file:`, `vbscript:`, controls, U+FFFD, empty) | They reach JSON load, a command, paste, Markdown import and the HTML renderer | Allowed ones pass; hostile ones fail with the typed error (JSON), `refused` (command), are dropped with their text kept (paste, Markdown); the renderer never writes them, even from a `toDOM` that computes `src` |
| FR-R3 | `imageProtocols: ['blob']`, then `['javascript']` | An editor, a renderer and the Markdown entry are used | `blob:` sources pass everywhere; `javascript` is refused with the configuration error |
| FR-R4 | A node declaring `resources: { url: 'link' }` (added at 12:02, M2-T7) | Allowed targets, `null`, hostile targets and `linkProtocols: ['tel']` go through JSON, commands, paste, Markdown and the renderer | Allowed targets and `null` pass; hostile ones are refused like links on every path; `tel:` passes only with `linkProtocols`; the attribute gives no right to write `src` |
| FR-A1 | A command run with `runCommand` or `context.run` | It applies, does not apply, runs during a composition, or targets a destroyed or foreign view | `done` as its own undo step, `refused`, `queued` then `onSettled` with its name, `refused`; nothing throws |
| FR-A2 | An asynchronous slash entry whose picker resolves after a composition started, after the selection moved into a caption, after a cancel, or after the editor was destroyed | It resolves | `/query` is removed at once as one undo step; the insertion is queued until `compositionend`, lands at the selection of that moment and never inside a caption, does nothing on cancel, or is refused; focus returns to the editor |
| FR-A3 | An editor and a registered command (added at 12:40, M2-T9) | `editor.can(name, ...args)` is called | It tells whether `run` would apply now, without changing the document or the history; an unknown name is a configuration error |
| FR-K1 | A custom mapping with `rewrite`, and two of them | Markdown is imported | Rewrites run in registration order before `core`'s and receive the schema; their tokens become their nodes; without them FR-M2 holds |
| FR-V1 | `nodeRefusal` on valid and invalid nodes (schema, resource, validator, a descendant) | It is called | `null` for the valid ones, the named reason otherwise, as `setJSON` would refuse |
| FR-C5 | An isolating textblock inside a list item (flat and nested) and inside a blockquote, caret at its start, end and empty | Enter, Backspace and Delete are pressed | `core`'s list and quote keys decline; the block's own keys run; no node is deleted or merged by them |
| FR-F1 | A figure with source, alternative text, a caption with marks, a credit and dimensions | It is saved, loaded, rendered to HTML and pasted back | JSON and HTML round trips are exact; the HTML is `figure > img + figcaption` with the credit |
| FR-F2 | A figure without alternative text, with blank text, without a source, with a hostile source, or refused by the host's `validate` | It is loaded, inserted, pasted or imported | JSON load throws the typed error; `insertFigure` returns `refused`; paste and Markdown import drop the image and keep the text around it (documented loss) |
| FR-F3 | The figure's node view | The fields are reached, changed, blanked, composed in, updated by undo while focused, and the view destroyed | Tab reaches them only when the figure is selected or the caret is in its caption; Escape returns to the caption; each commit is one undo step; blank is refused (`aria-invalid="true"`, last valid value restored); nothing commits during a composition; a focused field is not overwritten; labels come from `BlockStrings`; destroy removes the listeners; the `img` has `referrerpolicy="no-referrer"` and `loading="lazy"` |
| FR-F4 | The caret in a figure's caption, at its start, middle and end, inside and outside a gallery and a list item | Enter, Shift-Enter, Backspace and Delete are pressed | Enter makes a paragraph after the figure (or the gallery) with the caret in it; Shift-Enter a hard break; Backspace and Delete never merge the caption or delete the image |
| FR-F5 | Markdown `![alt](src "caption")` alone in a paragraph, with characters to escape, then inside text, then with a source refused by `imageProtocols` | It is imported, then exported | The first becomes a figure and comes back the same; the others keep their description as text; the documented losses (caption marks and breaks, credit, dimensions) and only those occur |
| FR-F6 | A host image picker returning one image, or cancelling | "Image" is chosen in the slash menu | The figure is inserted in one undo step, or nothing but the `/query` removal happens; without `pickImages` the entry is absent |
| FR-GL1 | A gallery of figures, and an empty gallery | They are saved, loaded, rendered, exported to Markdown and back, and pasted | Each round trip is exact; the HTML is `div.belisama-gallery` with `role="group"` and a name |
| FR-GL2 | A picker returning several images, none, or some invalid | "Gallery" is chosen | A gallery of the valid ones is inserted in one undo step; with none valid, nothing is inserted |
| FR-GL3 | A gallery | Text is typed at a gap cursor between figures, a figure is deleted, the last figure is deleted, HTML is pasted inside | No figure with default or missing attributes ever exists; deleting the last figure removes the gallery |
| FR-Q1 | A quote with paragraphs, an attribution with marks and a `cite` | It is saved, loaded, rendered, exported to Markdown and back, and pasted; a foreign `<figure><table><figcaption>` is pasted | Round trips are exact; the HTML is `figure > blockquote[cite] + figcaption`; a hostile `cite` is refused like a link; the foreign figure is not read as a quote |
| FR-Q2 | The caret in a quote | "Quote with attribution" is chosen, then Enter in the empty last body paragraph, then Enter in the attribution | The quote is inserted with the caret in its body; the caret moves to the attribution, then to a new paragraph after the quote; `>` in Markdown stays a `blockquote` |
| FR-E1 | An embed with a URL and a title | It is rendered by the HTML renderer and by the editor without a policy | Both show a link only; belisama creates no `iframe`, `video`, `audio`, `img` or `src` |
| FR-E2 | An embed policy returning `{ dom, destroy }`, or `null`; then the URL changes and the node is deleted | The editor shows the embed | The host's element is shown above the link, or the link alone; the policy receives checked URLs only; it runs again on change; `destroy` is called each time its element goes |
| FR-E3 | Hostile URLs (FR-P2's list) | They reach `insertEmbed`, `setEmbed`, JSON load, paste and Markdown | Refused or dropped as for links |
| FR-B1 | `blocks`' sources and package | The checks run | Only public entries of `core`; ProseMirror edges at `core`'s exact versions (since ADR 0006: with `core`'s ranges; `core` as a `workspace:^` peer dependency) and listed in `dependency-graph.json`; no network API, no `node:*` or framework import; SPDX headers; `sideEffects` and `exports` with the stylesheet |
| FR-B2 | Every block | Its commands, slash entries and node views run during a composition | No transaction is dispatched; changes are queued (FR-I1 for the blocks) |
| FR-B3 | Strings supplied by the host for every text of `blocks` | The blocks are used | No default string of `blocks` appears in the DOM or the announcements |
| FR-B4 | `blocks`' stylesheet | FR-Y1's checker reads it with its options | It passes (one layer, no width above 320 pixels, targets from `core`'s token) |
| FR-B5 | A host `validate` on each factory | Nodes are loaded, inserted, pasted and imported | It runs after the block's own checks, on every path |

- **NFR-B1. Coverage** of `blocks`: at least 90 % of lines and 85 % of branches.
- **NFR-B2. Size** of `blocks`' own code: at most **15 KB** minified and gzip -9, `core` and ProseMirror excluded; `core` keeps NFR-2 and NFR-3.
- **NFR-B3.** WCAG 2.2 AA for what `blocks` renders (fields, gallery group, embed link), checked by FR-F3, FR-GL1, FR-B4 and MC-3.

**Manual criterion MC-3** (maintainer, on the demo, in Chrome DevTools device mode at 360 × 800 and 1280 × 800): insert an image and a gallery from the fake picker by keyboard and by tap; reach, edit and leave the alternative-text and credit fields by keyboard; Enter out of a caption; a screen reader, if available, announces the inputs inside the editable area with their labels, the image's alternative text and the gallery's name.

### Tasks

| Task | Content | Owner | Depends on |
|---|---|---|---|
| M2-T1 | This specification and [ADR 0004](../decisions/0004-blocks-design.md), independently reviewed, settled under the rule of 10:36 — **done** on 2026-11-30 at 11:27 | Agent | — |
| M2-T2 | `core`: resource attributes, the image check, `imageProtocols`, `nodeRefusal`, isolating textblocks under core's keys (FR-R1 to FR-R3, FR-V1, FR-C5) — **done** on 2026-11-30 at 11:34: `resources` on node definitions, `imageCheck` sharing the link check's rules, `src` only on `img` and re-checked by the renderer, `imageProtocols` for the editor and the renderer, `nodeRefusal`; list keys, base Enter, `setParagraph` and `setHeading` decline in isolating textblocks, the slash menu does not open there and `insertNode` inserts after them (ADR 0004, note of 11:34); 386 tests under each runner, main entry 78,836 B, 2,074 lines | Agent | M2-T1 |
| M2-T3 | `core`: `runCommand`, `NodeViewContext.run`, the Markdown `rewrite`, the port types (FR-A1, FR-K1) — **done** on 2026-11-30 at 11:37: the guard is reached through a runner plugin's state (no module registry), each run closes the history group before and after, a destroyed or foreign view is refused; rewrites run in registration order before core's, a non-function is a configuration error; `ImageChoice`, `ImagePicker`, `EmbedChoice`, `EmbedPicker`, `EmbedPolicy` exported as types; 394 tests under each runner, main entry 79,023 B, 2,145 lines | Agent | M2-T2 |
| M2-T4 | `packages/blocks` tooling: manifest, edges, build, API snapshot, size, coverage, FR-Y1 checker options, README skeleton (FR-B1, FR-B4) — **done** on 2026-11-30 at 11:41: `packages/blocks` (ESM, CeCILL-C, `sideEffects` and `./style.css`, `tsc -b` with a reference to core, `api/blocks.d.ts`); the dependency check refuses a blocks edge that is not a `prosemirror-*` module at core's exact version; the size check bundles blocks with core and ProseMirror external (target 15,000 B); Vitest thresholds per package; FR-Y1's checker takes `base` (core's sheet) for another package's stylesheet; 403 tests under each runner | Agent | M2-T1 |
| M2-T5 | Figure (FR-F1 to FR-F6, FR-A2, FR-B2, FR-B3, FR-B5) — **done** on 2026-11-30 at 11:54: `figure()` with its node view (alternative-text and credit fields), caption keys, Markdown rewrite and writer, the image-picker slash entry, styles; `insertBlock` added to `core` for nodes built with content; 437 tests under Bun and under Node; blocks 3,178 B | Agent | M2-T2 to M2-T4 |
| M2-T6 | Gallery (FR-GL1 to FR-GL3) — **done** on 2026-11-30 at 11:59: `gallery()` (`figure*`, `role="group"` with a name, fenced Markdown), `insertGallery`, the *Gallery* slash entry, Backspace and Delete on the only figure remove the gallery, grid styles; 451 tests under Bun and under Node; blocks 3,536 B | Agent | M2-T5 |
| M2-T7 | Quote with attribution (FR-Q1, FR-Q2) — **done** on 2026-11-30 at 12:06: `quote()` (three definitions: `quote`, `quote_body` with `cite`, `quote_attribution`), `insertQuote`, `setQuoteSource`, keys, scoped parse rules, styles; `core` gained `resources` of kind `'link'` (FR-R4, 64e8d14); 467 tests under Bun and under Node; blocks 4,320 B | Agent | M2-T4 |
| M2-T8 | Embed (FR-E1 to FR-E3) — **done** on 2026-11-30 at 12:11: `embed()` (a link everywhere; the host's policy element above it in the editor only, re-run on a new address and destroyed when it goes), `insertEmbed`, `setEmbed`, the *Embed* picker entry, `blocks()` for the four blocks, the shared `askHost`; 493 tests under Bun and under Node; blocks 5,126 B | Agent | M2-T4 |
| M2-T9 | Demo with the blocks; READMEs; gates; independent judge; M2 report — **done** on 2026-11-30 at 12:51: two independent judges (accept with findings; 2 major, 11 minor and 10 nits in all, answered at 12:31 and 12:50), the demo moved to `demo/` with fake pickers, `editor.can`, the [M2 report](../reports/m2-report.md); 508 tests under Bun and under Node; blocks 5,673 B | Agent | M2-T5 to M2-T8 |
| M2-T10 | MC-3 | Maintainer | M2-T9 |

M2 exits when every criterion above has a green test under both runners, NFR-B1 to NFR-B3 hold, MC-3 is recorded and the maintainer accepts the M2 report.

## M4 — specification (proposed)

Proposed on 2026-12-02 at 06:57 CET, with [ADR 0007](../decisions/0007-end-to-end-tests.md) (end-to-end tests), and revised at 07:02 after an independent review. M4 hardens what exists: `core` and `blocks` now, `vue` once the maintainer has written it (M3), and the M5 entry points once ADR 0005 is accepted. Its automated part starts while M1 to M3 wait for the maintainer, because it needs neither his code nor his checks (his message of 2026-12-02 at 06:49: "Ensuite continue ce qui n'est pas bloqué, sans t'arrêter si rien ne bloque"; precedents: M2 started before M1's exit, the M5 ADR during M3); its exit still needs his manual checks. **The end-to-end tasks (M4-T2 to M4-T5) wait for his answer to ADR 0007 section 7** (the browser's licence status); DOC-1 and DOC-2 do not.

### Goal

Show in a real browser engine what happy-dom cannot: compositions through the browser's input-method path, the native paste, layout at narrow widths, real key events, and the accessibility tree. Then complete the guides, and gather every manual check in one checklist for the maintainer.

### Criteria

End-to-end criteria run in Chromium (ADR 0007), offline, in the `e2e` stage; each has at least one test whose name starts with its ID. "The page" is an end-to-end page of `e2e/pages/` hosting `core` and `blocks` through their public entries.

| ID | Given | When | Then |
|---|---|---|---|
| E2E-C1 | A freshly loaded paragraph (empty history) with the caret inside it | A dead-key composition (`´` then `é`, `^` then `ê`) and a multi-step composition (three updates, then a commit) run through CDP | The text holds the committed characters only, once; the document has no other change; one undo step removes the composed text |
| E2E-C2 | A composition in progress in a paragraph, a list item, a heading, a figure caption and the quote's attribution | Keys pressed during it reach the page as an IME delivers them (key down 229, `"Process"`), and the composed text starts with `/` or matches an input rule | No keymap command runs, the slash menu does not open and no input rule fires before `compositionend`; after the commit the document is the expected one |
| E2E-C3 | A composition in progress | The host runs a command, `setLink`, an image-picker answer and an embed-picker answer; separately, `setJSON` | Each returns `queued` and is applied after `compositionend`, in order, without losing or duplicating the composed text; the queued `setJSON` replaces the document after `compositionend`, never during it |
| E2E-C4 | A composition in the figure's alternative-text and credit fields | It is committed, then the field commits (`change` or Enter) | The field holds the committed text; the node's attributes change once, after `compositionend` and the field's commit, as one undo step |
| E2E-P1 | The page in a secure context | `text/html` and `text/plain` are written on the clipboard and the native paste command runs, into a paragraph, a list item, a caption and a quote | The native `paste` event carried the hostile markup (checked first); the document matches the expected JSON; neither the DOM nor the JSON holds a `script`, `style`, `iframe`, `object` or `embed` element, an `on*` attribute or a disallowed URL |
| E2E-P2 | Office-suite HTML fixtures (a word processor's and an online document editor's, written by hand from their public formats) and Markdown-looking plain text | They are pasted natively | What core's README promises survives (the word processor's headings, strong and emphasis; the online editor's lists and links); styles, classes and comments do not; plain text is inserted as text |
| E2E-P3 | The whole suite, with the origin guard on the page, its workers and frames | Any request is made to another origin than `https://belisama.test` | That test fails; a planted page loading `https://example.org/x.png` proves it |
| E2E-N1 | The page at 320 × 640 CSS pixels with touch emulation, a long URL, a figure, a gallery and an embed | It is laid out | The document's scroll width does not exceed its client width |
| E2E-N2 | The same page with the default target size, then with `--belisama-target-size: 24px` | Every element that belisama's stylesheets size as a target (`.belisama-menu-option` on the page's menu renderer, the figure's fields) is measured | Each is at least 44 CSS pixels high, then at least 24 (the stylesheets set `min-height` only; the width follows the content, and WCAG 2.5.8's spacing exception covers narrower targets) |
| E2E-N3 | Touch emulation | The slash menu is opened by typing `/` and an option of the page's renderer is tapped | The entry's command runs, as with a pointer click |
| E2E-K1 | The page, with real key events only | Every documented key of core's keymap and of the blocks runs, and the slash menu and the figure's fields are reached and used | Each does what the READMEs say; focus is never lost (always inside the page) nor trapped (Tab and Shift-Tab leave every field) |
| E2E-A1 | Chromium's accessibility tree | The editor is created, the slash menu opens and its active option moves, a figure is selected | The editable area is a multi-line textbox with the host's label; the menu is a listbox with options and an active descendant; the figure's fields have names, and the required alternative text says so |
| E2E-A2 | The polite live region and the figure's status region | The menu opens, filters to no result and closes; a blank alternative text is committed | `menuOpened`, `menuResults(0)` and `menuClosed` appear in the live region, once each, in the host's strings; the figure's message appears in its status region |

**Documentation criteria**: every package README has the sections of AGENTS.md (purpose, install line, minimal example, API surface, non-goals), and its examples are type-checked by a test (DOC-1); a guide for hosts, `docs/guides/`, covers defining a block, ports and policies, theming, and composition safety for a host's own commands (DOC-2).

**Manual criteria** (the maintainer, on a workstation): **MC-5** covers only what MC-1 to MC-3 do not: a screen reader (Orca on Linux, or NVDA) on the demo, an operating-system IME (a desktop IME, or French dead keys) in Firefox as well as Chromium, and the features added since M2. MC-1 to MC-3 keep their milestones.

### Tasks

| Task | Content | Owner | Depends on |
|---|---|---|---|
| M4-T1 | This specification and ADR 0007, independently reviewed (accept with findings, answered at 07:02); ADR 0007 §7 waits for the maintainer | Agent; §7 by the maintainer | — |
| M4-T2 | The end-to-end image, the CDP client and page helpers (with unit tests), the smoke file, the `e2e` stage, `ci.yml`, the image-pin rule, a first page and the planted proofs | Agent | M4-T1 and the maintainer's answer to ADR 0007 §7 |
| M4-T3 | E2E-C1 to E2E-C4 | Agent | M4-T2 |
| M4-T4 | E2E-P1 to E2E-P3 | Agent | M4-T2 |
| M4-T5 | E2E-N1 to E2E-N3, E2E-K1, E2E-A1, E2E-A2 | Agent | M4-T2 |
| M4-T6 | DOC-1, DOC-2; gates; independent judge; M4 report (automated part). **DOC-1 done** on 2026-12-02 at 07:05: `scripts/check-readmes.ts` in `check` (after `typecheck`) checks the five sections of each package README and type-checks every `ts` example of every README against the built packages, in `dist/readme-examples/`; free names come from `<!-- example-prelude … -->` comments, which the page does not show; a `ts indicative` block is not checked (7 tests, 557 in all; planted proof: `editor.runn` in blocks' README fails it). The root README's *Quick look* was wrong for blocks (`figure` passed as a definition, not called): it now uses `blocks({ … })`, and its M5 part is a separate indicative block ; **DOC-2 written** at 07:08: [`docs/guides/`](../guides/) — defining a block, ports and policies, theming, composition safety — whose 6 examples the same check type-checks (14 in all); the two blocks of the first guide were also run once on happy-dom (not kept as a test); an independent judge of DOC-1 and DOC-2 (07:15: accept with findings, 2 major — a package README whose only example is indicative, or a package without a README, passed — 6 minor, 4 nits) was answered at 07:16: `checkDocs` in `scripts/lib/readmes.ts` requires a README per package folder and a checked example under *Minimal example*, refuses indented `ts` fences and malformed prelude comments, and names a missing `tsc` (13 tests); the guides were corrected (`setJSON` and undo, a real refusal, queued changes that may be refused, the sample render, `light-dark()` fallbacks, the target size is a height); package READMEs link to GitHub by absolute address, since `docs/` is not in the tarballs | Agent | DOC-1, DOC-2: M4-T1; the rest: M4-T3 to M4-T5 |
| M4-T7 | End-to-end tests of `@belisama/vue` (after M3) and of the M5 entry points (after ADR 0005) | Agent | M3, M5 |
| M4-T8 | MC-5 | Maintainer | M4-T6 |

M4 exits when every E2E criterion and DOC-1 have a green test, DOC-2 is written and reviewed, M4-T7 is done for what exists, MC-5 is recorded and the maintainer accepts the M4 report.

## M5 — specification

**Status: written by the agent** on 2026-12-02 at 07:46 CET, strictly from [ADR 0005](../decisions/0005-suggestions-dictation-ai.md) sections 1 to 8, which the maintainer **accepted** on 2026-12-02 at 07:30 ("ADR 0005: accepté"); M5's implementation starts. The suggestion criteria are named **FR-SU…** rather than FR-S…, because FR-S1 already names the base schema of M1 and a test name must lead to one criterion ([decisions](decisions.md), 2026-12-02 07:46).

### Goal

A host can show **suggestions** as a diff in the text — from a person, a rule or a model — and apply or ignore them, and insert **dictated text** at the caret, with `core` alone, no network and no AI SDK (E5, E6). An optional package, `@belisama/ai`, turns a model's structured answer and a transcript into that data through ports the host supplies.

### Scope

1. **`@belisama/core/suggestions`** (ADR 0005, sections 1 to 5): the `Suggestion` data and its validation with typed refusal reasons; showing through `prosemirror-changeset` decorations with belisama's own token encoder; mapping and staleness by slice comparison; overlaps; the commands `addSuggestions`, `applySuggestion`, `ignoreSuggestion`, `nextSuggestion`, `previousSuggestion`, `applyAll`, `ignoreAll`, through the composition guard; `SuggestionEvent` outcomes; announcements; `suggestionsOf(state)`; styles.
2. **`@belisama/core/dictation`** (section 6): `dictation(editor)` and its controller (`interim`, `commit`, `cancel`), with a mapped bookmark.
3. **`@belisama/ai`** (section 7): `answerSchema`, `suggestFrom`, `requestSuggestions` and `dictateFrom` through host ports; README adapters for lugos's ports.
4. **Amendments and gates** (section 8): `prosemirror-changeset` declared `^2.4.6` and locked at 2.4.6 for `./suggestions` only; the size and line budgets of the new entries; `dependency-graph.json` gains `@belisama/ai` → `@belisama/core`; the network check covers `ai`.
5. **Demo** with a fake suggestion source and fake dictated text, offline; READMEs; MC-4 for the maintainer.

### Non-goals

Persistent suggestion marks or suggestions that survive saving (ADR 0005 section 9); default keys for the suggestion commands; speech recognition or audio capture in belisama; prompts, providers or acceptance policies of belisama's own (principle 12); a dependency on `@lugos/*` while lugos is unpublished; real-time collaboration; Vue controls (M5-T7, the maintainer's).

### Criteria

Automated, on happy-dom under Bun and Node, offline; each has at least one test whose name starts with its ID. "The plugin" is the suggestion plugin installed in an editor; "a payload" is a value given to `addSuggestions`, untrusted.

| ID | Given | When | Then |
|---|---|---|---|
| FR-SU1 | Valid payloads of each replacement kind — `text` inside one textblock, `inline` nodes (text with marks, a hard break, an inline atom) inside one textblock, `blocks` between blocks of one parent — with `expected` equal to `doc.textBetween(from, to, '\n', '\uFFFC')`, and a label longer than 80 characters | `addSuggestions(list)` runs | Each is held as `pending` with its range, kept slice and label cut to 80 characters; the document is unchanged; one `pending` event per item |
| FR-SU2 | Payloads that break a rule: not an object, an id that is not a non-empty string, a range that is not two numbers, a replacement of no kind or of two kinds, a label or `expected` that is not a string | They are added | Each is refused with the reason `shape`, reported in its own event, never held nor shown; valid items of the same list are held |
| FR-SU3 | A range outside the document, reversed, not whole numbers, or crossing an isolating node's boundary (a caption) | It is added | Refused with `range` |
| FR-SU4 | An `expected` that differs from the range's text, including a leaf read as U+FFFC and two ranges whose plain text reads alike | It is added | Refused with `mismatch`, never shown; `stale` is never used for it |
| FR-SU5 | A `text` replacement holding `\n` or `\r`, a `text` or `inline` range spanning blocks, a `blocks` range whose ends are not between blocks of one parent, block nodes in `inline`, inline nodes in `blocks` | It is added | Refused with `shape` |
| FR-SU6 | Fragments with an unknown node or mark, an attribute value the schema refuses, a node or mark its validator refuses, a hostile image source or link, or content the parent would not take as it is (ProseMirror would wrap, split or drop it) | They are added | Refused with `schema`; they are read by an internal `fragmentFromJSON` with the same checks as `setJSON`, and only a replace that inserts exactly that slice is accepted |
| FR-SU7 | An id already held, or twice in one list; a replacement identical to the range | They are added | Refused with `duplicate`, then with `unchanged` |
| FR-SU8 | Pending suggestions that delete, insert and replace text, inline leaves and blocks | They are shown | Deleted spans are inline decorations `del.belisama-suggestion-deleted` on the current text; inserted text is an `<ins class="belisama-suggestion-inserted" contenteditable="false">` widget holding text only; an inline leaf shows as a text placeholder such as `[image: A cat]` (its `leafText`, else its type name and `alt`); inserted blocks are `div.belisama-suggestion-inserted-block` widgets at block boundaries, one paragraph of text per block; the document, its JSON and the history are unchanged (invariant 1) |
| FR-SU9 | Replacements that change only a mark's attribute (a link's target), a node's attribute (a heading level) or an image's source | They are added | Each shows as a change: belisama's token encoder includes marks with their attributes and nodes with theirs; a replacement whose change set is empty is refused with `unchanged` |
| FR-SU10 | A suggestion inserting a figure-like node (an `img` in its `toDOM`, an image resource) and an embed-like one (a link resource), defined in the tests | It is shown | No `img`, `iframe`, `video`, `audio`, `source`, `link` or `script` element is created: the widgets hold text only and never a node's rendering (principle 4; the validation's render check only reads the array form `toDOM` returns, as for `setJSON`) |
| FR-SU11 | A pending suggestion | Text is typed before it, after it, exactly at either edge, and inside it; a mark or an attribute changes inside it; the change is undone | Typing outside or at an edge moves its range (`from` mapped with association 1, `to` with −1) and keeps it `pending`; any change of the slice in the range, marks and attributes included (`Slice.eq`), makes it `stale`, still shown with the class `belisama-suggestion-stale`, with a `stale` event; restoring the kept slice makes it `pending` again, with a `pending` event |
| FR-SU12 | Two overlapping suggestions | They are added, then one is applied | Both are held and shown; applying one makes the other `stale` through the same comparison |
| FR-SU13 | Text being typed (an open undo group) | A suggestion is added, ignored, or the current one moves | One transaction carries only the plugin's metadata, with `addToHistory: false` and without `closeHistory`; one undo still removes the typed text as one step |
| FR-SU14 | A composition in progress | `addSuggestions`, `applySuggestion`, `ignoreSuggestion`, `nextSuggestion`, `previousSuggestion`, `applyAll` and `ignoreAll` run | Each returns `queued` and dispatches nothing (invariant 3); after `compositionend` each runs against the then current state and checks its preconditions again; a suggestion that became stale meanwhile is refused at apply |
| FR-SU15 | A pending suggestion | It is applied by id and as the current one | One transaction replaces the range, run as `applySuggestion:<id>` through `runCommand`, as one undo step (invariant 2, asserted in every apply test); the slice is checked again first; a stale one is refused; undo restores the text and the suggestion does not come back |
| FR-SU16 | A pending suggestion | It is ignored | Its decorations go; the document is untouched; an `ignored` event |
| FR-SU17 | A host's `onEvent` callback | Suggestions are refused, queued, applied, ignored, become stale and pending again; a state is applied without a view | Each outcome reaches the callback once, as a `SuggestionEvent`, from the plugin view's `update`; `addSuggestions` reports each item separately; the pure state `apply` emits nothing |
| FR-SU18 | Several pending suggestions, some overlapping | `applyAll`, then `ignoreAll`, run | `applyAll` takes the pending ones in descending position, skips those overlapping one already taken (they become stale), and forms one transaction and one undo step; `ignoreAll` removes every pending one in one state-only transaction |
| FR-SU19 | The seven commands | They run through `editor.run` and `editor.can`; every key is pressed | They behave as above; none is bound to a key; without an id they act on the current suggestion: the one last reached by next or previous while the caret is still inside it, else the innermost one holding the caret, else the first in document order |
| FR-SU20 | The polite live region and host strings | The caret enters a suggestion; one is applied, ignored, becomes stale | "Suggestion: label. Deletes: …. Inserts: …." with each text cut to 80 characters, then the apply, ignore and stale announcements, all through the live region and from new `Strings` entries with English defaults; with the host's strings, no default text appears |
| FR-SU21 | Labels and texts holding markup (`<img src=x onerror=…>`, `<script>`) | They are shown, announced and returned | They appear as text only (`textContent`, the announcer), never as elements nor in an attribute |
| FR-SU22 | Suggestions in each state | `suggestionsOf(state)` is called | It returns, in document order, each held suggestion's id, state, range, label, the text it deletes and the text it inserts, and which is current; an empty list on a state without the plugin; nothing in the state changes |
| FR-SU23 | The stylesheet | FR-Y1's checker reads it | It passes; component tokens `--belisama-suggestion-deleted-*` and `--belisama-suggestion-inserted-*` read semantic ones; deletions are struck through and insertions have a background and a bottom border (not colour alone, WCAG 1.4.1) |
| FR-SU24 | The entries of `core` | They are bundled and imported | `./suggestions` alone loads `prosemirror-changeset`; the main entry contains none of its modules; importing `./suggestions` has no side effect (FR-G1) |
| FR-D1 | A dictation controller | `interim(text)` runs, twice | A text widget at the insertion point shows the latest text; the document and the history are unchanged; the transaction is state-only (`addToHistory: false`) |
| FR-D2 | Typed text, then dictation | `commit(text)` runs, then undo | The text is inserted in one transaction and the interim widget goes; undo removes the dictated phrase only (one undo step per commit, closed on both sides) |
| FR-D3 | An interim text | `cancel()` runs | The widget goes; the document is unchanged; state-only transaction |
| FR-D4 | The bookmark, with a caret, a text selection, a node selection (a figure, an embed), and text edited elsewhere meanwhile | Dictation starts, the document changes, then `commit` runs | The bookmark comes from the selection at the start and after each commit and is mapped through every transaction; a text selection is replaced as typing would; a node selection is never replaced: the text goes after the node; a bookmark outside a textblock inserts at the nearest valid text position |
| FR-D5 | Text holding `\n` or `\r` | It is committed | Refused, nothing inserted; other text is inserted exactly as received |
| FR-D6 | A composition in progress | `interim` and `commit` run | `interim` is dropped; `commit` is queued by the guard and inserts after `compositionend` at the bookmark mapped through the composition |
| FR-D7 | The sources and bundle of `./dictation` | The network and size checks run | No audio capture, recogniser or network API is named |
| FR-AI1 | `answerSchema` | It is read | A JSON Schema for a list of `{ quote, replacement, label? }` |
| FR-AI2 | Untrusted answers (not a list, missing fields, extra types) and quotes found once, never, twice, across textblocks, or equal only after NFC normalisation | `suggestFrom(answer, state)` runs | Malformed answers are refused; a quote found exactly once after NFC normalisation inside one textblock becomes a `Suggestion` whose range comes from walking the textblock's text nodes; zero or several matches are refused with `anchor`; positions given by a model are never used |
| FR-AI3 | A host `ask` port (fake, offline) and an abort signal | `requestSuggestions({ ask, instructions, state, range?, signal })` runs | The request holds the host's instructions, the text to work on and `answerSchema`; the answer goes through `suggestFrom`; the signal reaches the port |
| FR-AI4 | A host `transcribe` port (fake) and a dictation controller | `dictateFrom(transcribe, audio, controller)` runs | The port receives the audio; the text of its result is committed to the controller |
| FR-AI5 | `@belisama/ai`'s sources, manifest and README | The checks run | No network API (`NETWORK_FREE_PACKAGES` includes `ai`); its only `@belisama/*` edge is `@belisama/core` in `dependency-graph.json`; no `@lugos/*` and no AI SDK; the README's lugos adapters are type-checked (DOC-1) |

- **NFR-S1. Size** of `./suggestions`: at most **15 KB** minified and gzip -9 with `prosemirror-changeset`, measured with the modules already shipped by `.` and the other `prosemirror-*` modules external, so that the number is its own (ADR 0005 section 8).
- **NFR-S2. Size** of `./dictation`: at most **3 KB**, measured the same way; `@belisama/ai`: at most **8 KB** of its own code.
- **NFR-S3. Code lines:** `./suggestions` at most **900**, `./dictation` at most **200**, each counted apart; the **3,000** of NFR-3 keeps applying to the modules of `core`'s existing entries.
- **NFR-S4. Dependency:** `prosemirror-changeset` declared `^2.4.6` and locked at 2.4.6 (ADR 0006 section 2), MIT, imported only by the modules of `./suggestions`, listed in `dependency-graph.json`. Tested on the repository itself by the `NFR-S4:` tests of `scripts/test/suggestions-dependency.test.ts` (added on 2026-12-02 at 08:55), besides the dependency-graph, licence and size checks (FR-SU24).
- **NFR-S5.** `core` keeps NFR-1 (coverage), its new entries included, and NFR-2 and NFR-3 for its existing entries. Proved by gates rather than by a test of its own: the coverage thresholds of `vitest.config.ts` (90 % of lines and 85 % of branches over `packages/core/src/**`, `./suggestions` included), enforced by the `test-node` stage, and NFR-2 and NFR-3 by `scripts/check-size.ts` in the `check` stage, both run by `scripts/ci-local.sh all`.

**Manual criterion MC-4** (maintainer, on the demo): keyboard review of suggestions with a screen reader; the demo's opt-in keys on AZERTY; dictation during a composition with dead keys. NVDA on Windows is not available on the workstation: its key conflicts are avoided by shipping no default keys, and the remaining risk is recorded.

### Tasks

| Task | Content | Owner | Depends on |
|---|---|---|---|
| M5-T1 | ADR 0005, independently reviewed — proposed at 16:50, reviewed (reject as written), revised at 16:57; **done**: accepted by the maintainer on 2026-12-02 at 07:30; this specification written at 07:46 | Agent; acceptance by the maintainer | — |
| M5-T2 | `core/suggestions`: data, validation, show (changeset decorations), map and staleness (FR-SU1 to FR-SU11; the adding parts of FR-SU12, FR-SU13, FR-SU14, FR-SU17 and FR-SU21; FR-SU22; FR-SU24; NFR-S1, NFR-S3 and NFR-S4) — **done** on 2026-12-02 at 08:04: `createEditor({ features })` lets an entry add plugins and commands (`8772db7`); `prosemirror-changeset` 2.4.6 (MIT) declared `^2.4.6`, used only by `./suggestions`; `suggestions({ onEvent })`, `addSuggestions` through `editor.run` (a state-only transaction, `addToHistory: false`), `suggestionsOf(state)`; the six refusal reasons, an internal `fragmentFromJSON`, an exact raw replace step, belisama's token encoder, text-only `del`, `ins` and block widgets, mapping with the edge rule, staleness by `Slice.eq` and back to pending (decisions, 08:04); the size check measures `./suggestions` with the modules of `.` and its ProseMirror modules external, and counts its lines apart; 29 tests of `suggestions.test.ts`, 602 under Bun and under Node; core 98.25 % of lines and 92.34 % of branches; `./suggestions` 6,563 B and 405 code lines, main entry 79,936 B and 2,337 lines | Agent | M5-T1 accepted |
| M5-T3 | Apply, ignore, outcomes, compositions, keyboard, announcements, styles (what M5-T2 leaves of FR-SU12 to FR-SU23) — **done** on 2026-12-02 at 08:25: a queued change that runs another through the guard runs it at once (`3f0b9e4`); `applySuggestion(id?)` (one transaction and one undo step, as `applySuggestion:<id>` through `runCommand`, stale refused, re-checked when replayed), `ignoreSuggestion(id?)`, `applyAll`, `ignoreAll` (descending, overlaps skipped and stale, one step), `nextSuggestion` and `previousSuggestion` (wrapping, selection only), the current-suggestion rule, outcomes (`queued` when the call is queued, through the new `Feature.onQueued`; `refused` with the reason `stale` for a replayed apply), announcements from four new `Strings` entries, the class `belisama-suggestion-current`, styles and three semantic tokens, no default key and an opt-in keymap in the README; a stale range reduced to a point finds its text again in the changes around it (an undo) (`271a44a`; [decisions](decisions.md), 08:25); 24 tests in `suggestion-review.test.ts`, 630 under Bun and under Node; core 98.37 % of lines and 92.96 % of branches; `./suggestions` 8,073 B and 633 code lines, main entry 80,186 B and 2,372 lines | Agent | M5-T2 |
| M5-T4 | `core/dictation` (FR-D1 to FR-D7, NFR-S2, NFR-S3) | Agent | M5-T1 accepted |
| M5-T5 | `@belisama/ai`: answer schema, text anchoring, `requestSuggestions` and `dictateFrom` through host ports; README adapters for lugos (FR-AI1 to FR-AI5, NFR-S2) | Agent | M5-T2, M5-T4 |
| M5-T6 | Demo with a fake suggestion source and fake dictation; READMEs; gates; independent judge; M5 report | Agent | M5-T3, M5-T4 |
| M5-T7 | Vue suggestion controls | Maintainer | M5-T3, M3 |
| M5-T8 | MC-4 (keyboard and screen-reader review of suggestions, default keys on AZERTY, dictation during a composition) | Maintainer | M5-T6 |

M5 exits when every criterion above has a green test under both runners, NFR-S1 to NFR-S5 hold, MC-4 is recorded and the maintainer accepts the M5 report.

## Publication readiness

The maintainer's answers of 2026-11-30 at 16:36: the first consumer depends on belisama package by package through npm; the npm scope `@belisama` is reserved now; the repository is public on GitHub, on his personal account. Each step that leaves this machine waits for his explicit approval in the conversation.

| Task | Content | Owner | Depends on |
|---|---|---|---|
| P-T1 | Licence copies in every package, checked; repository metadata in the manifests; both licence texts re-verified over HTTPS — **done** on 2026-11-30 at 16:46 ([decisions](decisions.md), [facts](facts.md#1j-npm-scope-github-and-licence-texts-checked-for-publication-2026-11-30-1636-1645-cet)) | Agent | — |
| P-T2 | Create the npm organisation `belisama` on npmjs.com, free plan for public packages (the command line cannot); the agent then verifies it with `npm org ls belisama` — **done** by the maintainer on 2026-12-01 (reported at 20:01; the scope exists on the registry; membership to verify once his npm session is valid again) | Maintainer | — |
| P-T3 | Create the public repository `belenos-org/belisama` (option A, chosen on 2026-12-01 at 21:14), push `main`, turn on private vulnerability reporting, update `SECURITY.md`, watch the first run of `.github/workflows/ci.yml` — **done** on 2026-12-01 at 21:18: `belenos-org/belisama` created public and `main` pushed (approved at 21:14), private vulnerability reporting on, `SECURITY.md` updated; the first GitHub run failed on one test whose expected order depended on the file system's directory order (`scanNetwork`, fixed test-first in `7b3abf4`), and the second run is green (511 tests under Bun and Node) | Agent, after his explicit "yes" | P-T1 |
| P-T4 | First `0.x` publication of `@belisama/core` and `@belisama/blocks`, by [ADR 0006](../decisions/0006-releases.md) (proposed at 22:09, reviewed: accept with findings, revised and **accepted** at 22:17 under the rule of 10:36): no pre-release identifier, first version `0.1.0` on `latest`, provenance from GitHub Actions, the maintainer's dispatch and approval. Split into P-T4a to P-T4d, then P-T5 | Agent prepares; publication after his explicit "yes" | P-T2, P-T3 |
| P-T4a | Packed-tarball gate in `check` (`scripts/check-pack.ts`) — **done** on 2026-12-01 at 22:06 (`b0f230a`, 12 tests; planted proofs: an undeclared import, a DOM access at import time and a broken declaration each fail it); it found `dist/.tsbuildinfo` in both tarballs, now excluded from `files` | Agent | — |
| P-T4b | Ranges and peers (ADR 0006 §2): caret ranges on `prosemirror-*` with the locked version as lower bound, `blocks` → `core` as a `workspace:^` peer dependency, the dependency check and its tests, `bunfig.toml`, lockfile, READMEs' install lines — **done** on 2026-12-01 at 22:19: `lockedVersions` reads `bun.lock`, the check requires `^<locked version>` and `workspace:^` peers (4 new tests, 526 in all); the lockfile changed only in the workspace manifests (no resolved version moved); the packed `blocks` declares `"@belisama/core": "^0.0.0"` as a peer; Bun 1.4.5 links the workspace peer for `blocks`' own tests | Agent | P-T4 |
| P-T4c | Versions (ADR 0006 §1, §3): Changesets `fixed` group, `CHANGELOG.md` in `files`, a check refusing `major` changesets below `1.0.0`, `--release` and `--out` in the tarball gate — **done** on 2026-12-01 at 22:22: `fixed` group, `CHANGELOG.md` in `files`, `scripts/check-changesets.ts` in `check`, the release mode (a version, not private, a changelog) and `--out`, with a summary per tarball (name, version, files, ranges, `sha512`); 7 new tests, 533 in all. Rehearsed on a throw-away copy: a `minor` changeset on `core` and `changeset version` give `0.1.0` to both packages, keep `workspace:^`, write both changelogs (it needs git, so it runs on the host, not in the Bun image); with `private` lifted, `check-pack.ts --release` passes, `blocks` declaring `"@belisama/core": "^0.1.0"`; two rebuilds gave the same `sha512`, so the maintainer can compare a local pack with the workflow's | Agent | P-T4b |
| P-T4d | `release.yml` and the job-aware workflow check (ADR 0006 §4, §5) — **done** on 2026-12-01 at 22:26: `.github/workflows/release.yml` (dispatch only, input `publish` false by default, `permissions: {}`; `pack` runs every gate and `release-pack`, records the version and each `sha512`, uploads the tarballs; `publish`, guarded, in the environment `npm`, `id-token: write` only, Node 24.23.0 with npm 11.21.3 pinned by digest, checks each integrity, skips a published version, publishes `core` then `blocks` with provenance, compares the registry's integrity); the workflow check reads jobs by indentation and enforces ADR 0006 §5, and scans `scripts/` and the manifests' `scripts` for publish commands (10 new tests); the `release-pack` stage of `ci-local.sh` keeps only tarballs that pass. The two integrity methods (openssl on the runner, node in the container) were checked to agree. The dry run (`publish: false`) belongs to P-T5: before the release commit the release mode refuses `0.0.0` and `private`, as it should. An independent judge of P-T4a to P-T4d accepted them with findings (2 major: job keys that the reader missed, a guard accepted at step level; 5 minor; 6 nits), all answered at 22:37 with 7 more tests (550 in all); see [ADR 0006, Review](../decisions/0006-releases.md#review) | Agent | P-T4c |
| P-T5 | First publication: the release commit (lift `private`, `0.1.0`, changelogs) — **prepared** on 2026-12-02 at 06:51 on the local branch `release/0.1.0` (`692bba1` after its rebase at 07:17, gates green, reproducible tarballs; see the [session context](README.md#current-state-2026-12-02-0717-cet)), waiting for his "yes" —, its tag, a dry run of the release workflow (`publish: false`), and the maintainer's steps of ADR 0006 §8 — before January 2027, when npm ends token publication The maintainer said "yes" on 2026-12-02 at 07:30. The first push of `release.yml` (07:33) showed that GitHub refused the file: `runner.environment` was set at job level, where the `runner` context does not exist ("Unrecognized named-value: 'runner'"); fixed test-first by moving it into the publish step, and the workflow check now refuses the `runner` context outside steps (2 tests) **Agent's part done** at 07:38: the release commit `bd73111` on `main` (pushed, CI green), the annotated tag `v0.1.0` pushed, and the dry run of `release.yml` (`publish: false`, run 46826086082) green: its `pack` job printed `@belisama/core@0.1.0` `sha512-rmi3JPy8AjaBgU0XpBAAEsP10o7pr1JQASU0jozcQ1YJPb+crhy6k2YG2AmTqSNOFyQFQLO7BjPEvrK2fT8Wmg==` and `@belisama/blocks@0.1.0` `sha512-ssUtP4YzwmruBgGFlac/hMGtgSG0SFme75Y3rFFGXw32gesnny2k2bRKRnvHEnDRLeA0rEn00v36qRw+szQgXw==`, the same as the local `release-pack` (reproducible across machines), and skipped `publish`; no environment exists yet. **Waiting for the maintainer's steps 1 to 4 and 6 of ADR 0006 §8** (npm login, 2FA, the protected environment `npm`, the one-day token; then dispatch with `publish: true` and approve) | Maintainer's "yes" (given), then agent and maintainer | P-T4d |

## Abandonment and change criteria

Accepted with ADR 0001 on 2026-11-29 at 22:37; the bound of criterion 2 was revised from 13.5 to 12 weeks by ADR 0002, accepted on 2026-11-30 at 00:03.

Report to the maintainer and reconsider the approach if any of these holds:

1. **The spike favours Tiptap's core** under the decision rule above: switch the foundation (ADR 0002), keep the same packages and promises.
2. **The MVP (M0 to M3) exceeds 12 weeks**, that is the spike's re-estimate of 5.5 to 8 weeks plus 50 % (ADR 0002, accepted on 2026-11-30 at 00:03; it replaces the 13.5 weeks derived from report E, whose estimate included the AI lots now in M5).
3. **IME or mobile**: a defect that loses or corrupts text in a target browser, at a target viewport size or with a target input method cannot be fixed within two weeks. Real phone keyboards are an accepted residual risk since 2026-11-30 (00:03), not a target.
4. **A free editor appears** that meets every requirement — whole-tree free licences, no hosted or paid part, AI diff, Vue 3 support, IME and mobile safety — with demonstrated maturity.
5. **Maintenance** takes more than 25 % of the first consumer's development time over two quarters.
6. **ProseMirror stops being maintained** (no npm release of its core modules for 12 months).
7. **A security flaw** in the core cannot be fixed within 7 days.

## Way of working

- **One milestone at a time.** Each ends with a short report to the maintainer: evidence for every exit criterion, design changes, the next milestone.
- **Test first**, red before green, small commits.
- **Write an ADR** for every open design question when it is reached.
- **Keep `README.md` truthful.** When a design changes, change the README in the same commit.
