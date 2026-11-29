# Plan

**Status: proposed.** Nothing in this plan is approved yet. The milestones follow the familly ticket `familly-fuw.13` and report E (`/home/jmercier/Codes/me/familly/docs/beartmagazine-veille/editeurs-open-source.md`, section 3).

## Effort

Report E's estimates are in **weeks for one developer who knows TypeScript but not ProseMirror**. They are judgements, not measurements, and they are reused here without conversion. Report E also counted cultural blocks and both a Vue and a React adapter; belisama has generic blocks only and no React adapter, so its figures are an upper bound for those lots. Maintainer review time comes on top. The time the maintainer spends writing the Vue adapter while learning Vue is **not** estimated.

| Report E lot | Weeks | Milestone here |
|---|---|---|
| ProseMirror onboarding, schema, basic commands, toolbar | 1.5–2 | M0 spike (part), M1 |
| Blocks with node views, and adapters | 1.5–2.5 | M2 (blocks), M3 (Vue) |
| Accessible slash menu | 1–1.5 | M1 |
| Paste, Markdown import and export, public HTML | 1–1.5 | M1 |
| AI suggestions in diff (changeset, decorations, apply/ignore) | 1.5–2.5 | M0 spike (part), M1 |
| Dictation with fallback | 0.5–1 | M0 spike (part), M1 |
| **MVP** | **about 6–9** | **M0 to M3** |
| Hardening: accessibility, mobile iOS and Android, IME, end-to-end tests, documentation | about 4–7 more | M4 |
| **Robust version** | **about 12–16** | **M0 to M4** |

Ongoing maintenance comes afterwards: ProseMirror updates and browser changes.

## Milestones and exit criteria

| Milestone | Scope | Exit criteria (all must hold) |
|---|---|---|
| **M0 — Foundations and spike** | ADR 0001; workspace and checks on the model of lugos; one-week spike; ADR 0002 | ADR 0001 accepted by the maintainer. `scripts/ci-local.sh` runs format, lint, type-check, licence (with the `@tiptap-pro` deny-list), SPDX, dependency-graph, DCO and workflow checks, and each fails on a planted violation. Spike report with measurements. ADR 0002 (foundation) accepted. No remote unless approved |
| **M1 — Core MVP** | `core`: base schema, commands, keymap, history, input rules, suggestions (apply/ignore, stale), dictation, headless slash menu, paste cleaning, JSON and Markdown, HTML output, extension API | Invariants 1 to 9 of [design.md](design.md#invariants-each-must-have-tests) tested. Apply is one transaction and one undo step in 100 % of tests. No transaction during a composition (automated composition tests). JSON and Markdown round trips for every built-in node. No network API in library code (lint and test). Coverage thresholds set by ADR 0001 met |
| **M2 — Blocks** | `blocks`: figure, gallery, quote, embed, on the public extension API only | Each block: schema, parse and render rules, Markdown mapping, slash entry, attribute validation, keyboard use. No private hook used. An embed renders no remote content without an embed policy (test) |
| **M3 — Vue adapter** (written by the maintainer) | `vue`: mount, reactive state, Vue node views, slash menu and suggestion controls as replaceable components | A demo page mounts the editor with the generic blocks and one host-defined block. Agents reviewed and tested it; the code is the maintainer's |
| **M4 — Hardening** | Accessibility, mobile, IME, end-to-end tests, guides | Keyboard-only walkthrough of every feature. Screen-reader announcements checked with at least one screen reader. Manual checks on real iOS and Android devices and with at least one IME, recorded as evidence. End-to-end tests for paste, composition and suggestions. Package READMEs complete |

**MVP = M0 to M3. Robust version = M0 to M4.** Publication in `0.x` happens only once stable, and only with the maintainer's approval.

## M0 — spike (one week, proposed)

**Question.** Should `core` build on ProseMirror directly, or on the MIT core of Tiptap (`@tiptap/core` and `@tiptap/pm` only)?

**Same feature set on both variants**, framework-agnostic (plain DOM, no Vue), in `spikes/prosemirror-direct/` and `spikes/tiptap-core/`, never published:

1. a **figure block**: image URL, alternative text, caption and credit, with a node view and Markdown mapping;
2. a **suggestion applied or ignored**: diff decorations from `prosemirror-changeset`; apply in one transaction and one undo step; ignore leaves the document unchanged; stale after an overlapping edit;
3. **dictation at the cursor**: interim decoration, committed insertion, nothing inserted during a composition.

**Measurements**, recorded in the spike report:

- lines of non-test code and number of dependencies (with licences) per variant;
- bundle size, minified and gzip-compressed, built locally;
- automated composition tests (synthetic `compositionstart`/`compositionend`) and their limits;
- manual checks on real iOS and Android devices and with at least one IME (devices to be named by the maintainer, open question 5);
- keyboard and screen-reader behaviour of the suggestion controls;
- the Markdown dependency question (`markdown-it` and `argparse`, see [facts.md](facts.md#licence-finding-markdown-it-and-argparse)).

**Decision rule (proposal).** Prefer ProseMirror directly unless the Tiptap variant needs at least 30 % less code for the same three features **and** passes the same IME and mobile checks **and** brings no dependency outside the allow-list. The decision is written as ADR 0002 and needs the maintainer's acceptance.

## M0 — foundations (after ADR 0001 is accepted)

| # | Deliverable | Blocked by |
|---|---|---|
| T1 | ADR 0001 accepted (or amended) | Maintainer |
| T2 | Bun workspace, split tsconfigs (core and blocks with `lib` DOM and `types: []`), Biome (no `node:*`, no framework import in core and blocks), Vitest, `scripts/ci-local.sh` with stages, telemetry off | T1 |
| T3 | Licence scan (whole tree, `OR`/`AND` expressions, `@tiptap-pro/*` and Tiptap registry deny-list, `.npmrc` check) and SPDX check, with tests | T2 |
| T4 | `dependency-graph.json` and its check (no `@lugos/*`, no edge outside the graph), with tests | T3 |
| T5 | Network-API lint rule for library code, with tests | T2 |
| T6 | DCO check and workflow definition (no publish step), with tests | T3 |
| T7 | Spike (above) and ADR 0002 | T2 |

The scripts may be adapted from lugos's (same author, same licence) by copying them into this repository; belisama never depends on lugos.

Rules: one `git commit -s` per task, directly on `main`; planted-violation fixtures are generated in a temporary directory at test time; the remote is created only with approval.

## Abandonment and change criteria (proposal)

Report to the maintainer and reconsider the approach if any of these holds:

1. **The spike favours Tiptap's core** under the decision rule above: switch the foundation (ADR 0002), keep the same packages and promises.
2. **The MVP (M0 to M3) exceeds 13.5 weeks**, that is the upper estimate of 9 weeks plus 50 %.
3. **IME or mobile**: a defect that loses or corrupts text on a target device cannot be fixed within two weeks.
4. **A free editor appears** that meets every requirement — whole-tree free licences, no hosted or paid part, AI diff, Vue 3 support, IME and mobile safety — with demonstrated maturity.
5. **Maintenance** takes more than 25 % of the first consumer's development time over two quarters.
6. **ProseMirror stops being maintained** (no npm release of its core modules for 12 months).
7. **A security flaw** in the core cannot be fixed within 7 days.

## Way of working

- **One milestone at a time.** Each ends with a short report to the maintainer: evidence for every exit criterion, design changes, the next milestone.
- **Test first**, red before green, small commits.
- **Write an ADR** for every open design question when it is reached.
- **Keep `README.md` truthful.** When a design changes, change the README in the same commit.
