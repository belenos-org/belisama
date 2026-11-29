# ADR 0002 — Editing foundation

- **Status:** **Accepted** on 2026-11-30 at 00:03 CET by the maintainer, Jonathan Mercier, as written (see [Acceptance](#acceptance)). Proposed on 2026-11-29 at 23:30 CET, after the M0 spike (plan task T7).
- **Decider:** Jonathan Mercier (maintainer)
- **Sources:** [M0 spike report](../spikes/m0-spike-report.md) (measurements of 2026-11-29, 23:01 to 23:24 CET); [ADR 0001](0001-foundations.md), sections 2, 5, 7, 8 and 11; [plan](../context/plan.md#m0--spike-one-week); [design](../context/design.md); report E (`/home/jmercier/Codes/me/familly/docs/beartmagazine-veille/editeurs-open-source.md`, section 3).

## Acceptance

On 2026-11-30 at 00:03 CET the maintainer accepted this ADR as written ("ProseMirror en direct : OK"). Every point of the [decision](#decision) is accepted:

1. **Foundation**: ProseMirror directly; abandonment criterion 1 is not triggered.
2. **Modules of `core`**: the `prosemirror-*` modules listed in point 2, added to `dependency-graph.json` when M1 starts.
3. **Markdown**: `prosemirror-markdown` behind a separate entry point of `core`, with the named `argparse` exception of ADR 0001, unchanged.
4. **DOM test environment**: happy-dom.
5. **Size targets**: `core` main entry at most 90 KB (140 KB with the Markdown entry), `blocks` at most 15 KB and `vue` at most 10 KB on top of `core`, minified and gzip -9; `core`'s own code at most 3,000 code lines at the M1 exit.
6. **Coverage** of `core` confirmed: at least 90 % of lines and 85 % of branches.
7. **Abandonment bound**: the MVP bound (M0 to M3) is revised from 13.5 to **12 weeks**.

The same decision set (2026-11-30, 00:03) redefines **mobile** as a **mobile-first, responsive design**, checked in Chrome DevTools device mode ([decisions log](../context/decisions.md), [requirements E8](../context/requirements.md#use-cases-by-priority)). The spike's manual checks therefore shrink to a [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) that the maintainer runs: it does not block the start of M1 but is required before M1 exits ([plan](../context/plan.md#m0--foundations)). Real virtual keyboards are no longer a requirement nor an exit condition (see [Risks](#consequences)).

## Context

ADR 0001 chose ProseMirror as the editing engine and left one question to a one-week spike: does `core` use ProseMirror **directly**, or through the **MIT core of Tiptap** (`@tiptap/core`, `@tiptap/pm`, never `@tiptap-pro/*`)? Its accepted decision rule: prefer ProseMirror directly unless the Tiptap variant needs **at least 30 % less code** for the same feature set, **and** passes the same IME, mobile and accessibility checks, **and** brings no dependency outside the allow-list (the named `argparse` exception aside).

ADR 0001 also deferred to the spike the Markdown parser, the DOM test environment, the size targets (AGENTS.md, principle 13), the confirmation of the coverage thresholds and the revision of the 13.5-week MVP bound.

The spike built the same non-AI rich-text editor twice (`spikes/prosemirror-direct/`, `spikes/tiptap-core/`) and ran one shared behavioural suite of 95 tests against both.

## Options

**A. ProseMirror directly.** `core` owns its schema, commands, keymap, input rules and Markdown mapping, on `prosemirror-*` modules and `prosemirror-markdown`.

**B. Tiptap's MIT core.** `core` configures and extends Tiptap extensions, with `@tiptap/markdown`.

| Measure (spike) | A | B |
|---|---|---|
| Code lines we wrote | 485 | 369 (−23.9 %; −26.6 % without the files identical in both) |
| Custom block (figure) | 143 | 165 (+15.4 %) |
| Runtime packages, licences | 22: 20 MIT, 1 BSD-2-Clause, `argparse` (named exception) | 31, all MIT |
| Library bundle, minified + gzip -9 | 119,506 B | 144,918 B (+21.3 %) |
| Shared suite (95 tests), simulated IME, accessibility attributes | all pass | all pass |
| Real devices, real IMEs, screen readers | not measured | not measured |

B needed adaptations to reach the same behaviour: validated heading levels and link URLs, a Markdown link parser that refuses `javascript:` (Tiptap's accepts it), figures from Markdown images, a fallback for inline code (dropped otherwise), and state replacement so that loading is not undoable. B still drops fenced code blocks and tables from imported Markdown, with their text.

## Decision

1. **Foundation: option A, ProseMirror directly.** Under the accepted rule, option B fails the first condition (23.9 % < 30 %). The other two conditions do not change the outcome. Abandonment criterion 1 (the spike favours Tiptap's core) is **not** triggered.
2. **Modules of `core`** (edges to add to `dependency-graph.json` when M1 starts, exact versions): `prosemirror-model`, `prosemirror-state`, `prosemirror-view`, `prosemirror-transform`, `prosemirror-commands`, `prosemirror-history`, `prosemirror-keymap`, `prosemirror-inputrules`, `prosemirror-schema-list`, `prosemirror-gapcursor` and `prosemirror-markdown`. `prosemirror-schema-basic` is optional (M1 may copy its few node specs instead). `core` imports no other package: the spike reached `markdown-it` only through `prosemirror-markdown`'s default parser, so `core` keeps to "approved `prosemirror-*` modules only" (ADR 0001, section 8).
3. **Markdown: `prosemirror-markdown`** (CommonMark, raw HTML off), with the named `argparse` exception of ADR 0001, unchanged. M1 puts Markdown behind a separate entry point (for example `@belisama/core/markdown`): Markdown adds about 47 KB gzip -9 to the spike's 120 KB (72 KB without it), and hosts that do not use Markdown should not load it.
4. **DOM test environment: `happy-dom`** (21.0.4 in the spike, MIT, whole subtree allowed), registered by the test files with JavaScript evaluation, file loading and navigation disabled. End-to-end and device tests remain for M4 (ADR 0001, section 5).
5. **Size targets** (AGENTS.md, principle 13), measured by the same script as the spike, Bun bundler, minified and gzip -9:
   - `core` main entry, with its ProseMirror modules: at most **90 KB** (spike without Markdown: 72.2 KB, before the slash menu, the extension API and HTML output); with the Markdown entry: at most **140 KB** (spike: 119.5 KB);
   - `blocks`: at most **15 KB** on top of `core`;
   - `vue`: at most **10 KB** on top of `core`, Vue excluded;
   - `core`'s own code: at most **3,000 code lines** at the M1 exit, slash menu and extension API included (spike: 485).
6. **Coverage**: confirm ADR 0001's thresholds for `core` (90 % of lines, 85 % of branches). The spike's DOM-heavy sources reached 98.5 % of lines and 89.9 % of branches on happy-dom.
7. **Abandonment bound**: revise the MVP bound of criterion 2 from 13.5 to **12 weeks**: the spike's re-estimate of the MVP (M0 to M3, without AI) is 5.5 to 8 weeks for one developer, a judgement, plus 50 %. The maintainer's time learning Vue is not counted, as before.

## Consequences

**Positive.**

- One abstraction fewer between belisama and ProseMirror; no commercial upstream with a paid tier; a 21 % smaller bundle and 9 fewer runtime packages.
- Custom blocks, which are belisama's purpose, cost less on ProseMirror directly than through Tiptap's node API.
- Imported Markdown never loses text silently: constructs outside the schema become paragraphs or literal text.

**Costs.**

- About 116 more lines in the spike for what Tiptap's extensions provide (standard commands, shortcuts, input rules, Markdown of standard nodes), to maintain ourselves.
- The `argparse` exception stays, as long as `markdown-it` keeps it in its dependencies.
- ProseMirror still has one main maintainer (report E); its releases must be watched (abandonment criterion 6).

**Consequences for M1.**

- Start from the spike's ProseMirror variant, rewritten test-first in `packages/core`, and keep `spikes/shared/suite.ts` as the acceptance suite until `core` has its own tests.
- `getJSON` returns a copy: ProseMirror's `toJSON` shares the attribute objects of the live document (spike finding).
- Keep the composition guard: programmatic changes are queued during a composition and run after `compositionend`.
- The figure moves to `blocks` (M2) through the extension API; its editing view must keep the caption as the figure's accessible name (to check with a screen reader).
- Extend `scripts/check-licences.ts` to read every installed `name@version`, not one entry per name (`bun pm licenses` hides second versions).
- Delete or archive `spikes/` once `core` covers its features; the spikes stay unpublished meanwhile.

**Risks.**

- **Not yet verified**: real desktop input methods (French dead keys, a desktop IME), screen readers, real clipboard paste, narrow viewports, and arrow-key and focus behaviour around the figure. The maintainer runs the [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) before M1 exits. A defect found there applies to both options alike (they share ProseMirror's view and the same guard), but could change the M4 estimate.
- **Accepted residual risk** (maintainer, 2026-11-30 at 00:03): real virtual keyboards on iOS and Android, autocorrect, word prediction and iOS selection handles are not tested. Chrome DevTools device mode emulates the screen size, the device pixel ratio, touch input and the user agent, but runs desktop Chrome and none of those keyboards. This behaviour is no longer a requirement nor an exit condition; it is re-examined if the editor really writes on a phone (optional M4 item).
- The line counts come from one implementation written by an agent in one session; the attribution to features is a judgement, the totals are not.
- happy-dom is not a browser: it lacked `CSSStyleSheet.rules`, which the tests add; other gaps may hide behaviour.

## Follow-ups

- ~~The maintainer accepts, amends or rejects this ADR, including the size targets, the coverage confirmation and the 12-week bound.~~ Accepted as written on 2026-11-30 at 00:03.
- The maintainer runs and records the [workstation checklist](../spikes/m0-spike-report.md#manual-checklist-for-the-maintainer) (open question 5 of the [decisions log](../context/decisions.md#open-questions-for-the-maintainer), resolved at 00:03): not blocking for the start of M1, required before M1 exits.
- M1 starts once its specification ([plan](../context/plan.md)) is approved by the maintainer.
