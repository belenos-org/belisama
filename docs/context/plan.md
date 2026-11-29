# Plan

**Status: accepted with ADR 0001** on 2026-11-29 at 22:37 by the maintainer: the order of work (decided at 22:13: the non-AI rich-text editor first, M0 to M4, then a later, optional AI milestone, M5), the spike's decision rule, the abandonment criteria and the M0 foundations. [ADR 0002](../decisions/0002-editing-foundation.md), accepted on 2026-11-30 at 00:03, chose ProseMirror directly and revised the MVP bound to 12 weeks. Estimates remain judgements; later milestones are refined at each milestone exit. The milestones follow the familly ticket `familly-fuw.13` and report E (`/home/jmercier/Codes/me/familly/docs/beartmagazine-veille/editeurs-open-source.md`, section 3).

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
| **M1 — Core MVP (non-AI)** | `core`: base schema, commands, keymap, history, input rules, headless slash menu, paste cleaning, JSON and Markdown, HTML output, extension API | Invariants 3 to 9 of [design.md](design.md#invariants-each-must-have-tests) tested (1 and 2 concern suggestions, in M5). No transaction during a composition (automated composition tests). JSON and Markdown round trips for every built-in node. No network API in library code (lint and test). Coverage thresholds set by ADR 0001 and confirmed by ADR 0002 met. The spike's [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) recorded by the maintainer (decision of 2026-11-30, 00:03). Detailed criteria: the M1 specification, once approved |
| **M2 — Blocks** | `blocks`: figure, gallery, quote, embed, on the public extension API only | Each block: schema, parse and render rules, Markdown mapping, slash entry, attribute validation, keyboard use. No private hook used. An embed renders no remote content without an embed policy (test) |
| **M3 — Vue adapter** (written by the maintainer) | `vue`: mount, reactive state, Vue node views and slash menu as replaceable components (suggestion controls come with M5) | A demo page mounts the editor with the generic blocks and one host-defined block. Agents reviewed and tested it; the code is the maintainer's |
| **M4 — Hardening** | Accessibility, mobile, IME, end-to-end tests, guides | Keyboard-only walkthrough of every feature. Screen-reader announcements checked with at least one screen reader. Manual checks in Chrome DevTools device mode at the agreed viewport sizes and with at least one input method that composes (French dead keys, or a desktop IME), recorded as evidence (decision of 2026-11-30, 00:03). End-to-end tests for paste and composition. Package READMEs complete. *Optional:* checks on a real phone, if the editor really writes on one |
| **M5 — AI (later, optional)** | Starts with the ADR of the AI package (scope, possible `@lugos/*` dependency, calls through adapters the host controls, which SDK-free mechanisms live in `core`). Suggestions in diff applied or ignored (`prosemirror-changeset`, stale detection), dictation inserted at the cursor, the optional `@belisama/ai` package, and the suggestion controls of the Vue adapter (written by the maintainer) | That ADR accepted by the maintainer. Invariants 1 and 2 tested; apply is one transaction and one undo step in 100 % of tests; nothing inserted during a composition (dictation and apply wait for `compositionend`). `core`, `blocks` and `vue` still have no `@lugos/*`, AI SDK or network edge (dependency-graph and network checks); lugos has no edge to belisama. Keyboard and screen-reader checks of the suggestion controls; end-to-end tests for suggestions |

**MVP = M0 to M3, without AI. Robust version = M0 to M4.** The AI milestone (M5) comes afterwards and is optional: the editor is complete without it. Publication in `0.x` happens only once stable, and only with the maintainer's approval.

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
