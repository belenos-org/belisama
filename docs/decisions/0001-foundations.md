# ADR 0001 — Foundations

- **Status:** **Accepted** on 2026-11-29 at 22:37 CET by the maintainer, Jonathan Mercier, with every proposal it contained accepted as written (see [Acceptance](#acceptance)). Proposed on 2026-11-29; amended at 22:13 to record two maintainer decisions (the `argparse` exception; lugos and the order of work) in sections 1, 2, 7, 8 and 11.
- **Decider:** Jonathan Mercier (maintainer)
- **Sources:**
  - [decisions log](../context/decisions.md), entries of 2026-11-29, including the two decisions of 22:13;
  - [requirements](../context/requirements.md), [design](../context/design.md), [plan](../context/plan.md) and [external facts](../context/facts.md);
  - report E, a private document of the first consumer;
  - amendment of 19:55: the first consumer's architecture notes (private), section 2;
  - the first consumer's technology watch (private), sections on the editor and question 1;
  - the first consumer's ticket;
  - the model repository [lugos](https://github.com/belenos-org/lugos), in particular its ADR 0001.

## Acceptance

On 2026-11-29 at 22:37 CET the maintainer accepted this ADR ("oui je valide") and stated the purpose of belisama: **an editing ecosystem that is 100 % free software, with no toll**. The proposals this ADR contained are accepted as written:

1. **Spike decision rule** ([plan](../context/plan.md#m0--spike-one-week)). `core` builds on ProseMirror directly unless the Tiptap variant needs **at least 30 % less code for the same feature set**, **and** passes the same IME, mobile and accessibility checks, **and** brings no dependency outside the allow-list (the named `argparse` exception aside). ADR 0002 records the outcome and still needs the maintainer's acceptance.
2. **Abandonment and change criteria**: the seven criteria of the [plan](../context/plan.md#abandonment-and-change-criteria), including the MVP bound of **13.5 weeks**, to be **revised at the M0 exit** with the spike's re-estimate.
3. **Coverage**: at least **90 % of lines and 85 % of branches on `core`**, to be **confirmed after the spike** (section 5).
4. **Accessibility target: WCAG 2.2 level AA.** The device and input-method matrix stays open until M4 (open question 5 of the [decisions log](../context/decisions.md#open-questions-for-the-maintainer)).

Accepting this ADR also confirms the MVP scope (section 1) and allows M0 foundations (tasks T2 to T6 of the plan) to start. The open questions of the decisions log, other than question 1, are not settled by this acceptance.

## Context

belisama is a small, free TypeScript editing library built on ProseMirror for structured articles, with a slash menu; suggestions applied or ignored as a diff and dictation are planned for a later, optional AI milestone. Its first consumer is the editing studio of an online cultural magazine, used by one non-technical editor.

Before any code exists, it needs a foundation that enforces its promises mechanically: free software down to the last dependency, no telemetry, no network call in `core`, `blocks` and `vue`, a framework-agnostic core, and editing that stays safe with input methods and on mobile.

The maintainer decided on 2026-11-29 that the library lives in its own repository **on the model of lugos**. This ADR therefore reuses lugos's foundations wherever the problem is the same, and departs from them where an editing library differs: a browser target, DOM-dependent tests, an adapter written by the maintainer, and a foundation that a spike must settle.

## Decisions

### 1. Name, licence, positioning and scope

- **Name.** `belisama`, after Belisama, the Gaulish goddess of the arts and of light (validated 2026-11-29 at 19:56). Packages are planned as `@belisama/*`. The npm scope is **not** reserved.
- **Licence.** CeCILL-C v1.0 (SPDX `CECILL-C`), with `LICENSE` and `LICENSE.fr` identical to lugos's.
  - Every source file (`.ts`, `.js`, `.mjs`, `.vue`) starts with an SPDX header: `// SPDX-License-Identifier: CECILL-C`, or `<!-- SPDX-License-Identifier: CECILL-C -->` where `//` is not valid. Markdown files carry none, as in lugos.
  - Every `package.json` declares `"license": "CECILL-C"`.
  - CeCILL-C is free according to the FSF but **not OSI-approved**; belisama is never described as OSI-approved.
- **Purpose** (maintainer, 2026-11-29 at 22:37). belisama exists to build an **editing ecosystem that is entirely free software, with no toll**: no paid tier, no "pro" extensions, no private registry, no licence key, no hosted service required, and no feature behind a toll. The editing library (`core`, `blocks`, `vue`) is its first building block. Other packages of the ecosystem may follow, each through its own ADR; the core stays small and every other package stays optional.
- **Positioning.**
  - **No paid edition and no toll.** No "pro" extension, no private registry, no licence key, no hosted service.
  - **No network in `core`, `blocks` and `vue`.** These packages never open a connection. AI calls, speech recognition, uploads and storage belong to the host application, which hands results over as typed data. In the later AI package, calls go only through adapters (for example lugos's) that the host supplies and controls.
  - **No AI client in `core`, `blocks` or `vue`; AI later** (decision of 22:13). These packages never depend on `@lugos/*` nor on any AI SDK or client, and stay usable without AI. AI integration — suggestions in diff, dictation and a separate, optional package (provisional name `@belisama/ai`) that may build on lugos — is a later milestone (section 11) with its own ADR. lugos never depends on belisama.
  - **Framework-agnostic core** with thin adapters; Vue 3 is the only adapter planned.
  - **Generic.** The library knows nothing about the first consumer. Product blocks (artwork, event, venue, review) live in the host application and use the public extension API.
- **Packages.** `core`, `blocks` and `vue`, as described in the [README](../../README.md). Adding a package requires an ADR, including the optional AI package planned for the AI milestone.
- **MVP scope.** M0 to M3, **without AI**: the rich-text editor first (decision of 22:13). Report E's estimate of about 6 to 9 weeks (a judgement, not a measurement) included the AI diff and dictation, now moved to the AI milestone, so it is an upper bound here. The robust version is M0 to M4 (report E: about 12 to 16 weeks, AI included). The AI milestone (M5) comes afterwards and is optional. Accepting this ADR confirms that scope.
- **Abandonment and change criteria.** The seven criteria in [plan.md](../context/plan.md#abandonment-and-change-criteria), reviewed at each milestone exit. The 13.5-week MVP bound is revised at the M0 exit (accepted on 2026-11-29 at 22:37).
- **Out of scope at first:** real-time collaboration, a page builder, any hosted service, any AI client in `core`, `blocks` or `vue`, AI features before the AI milestone, a React adapter.

### 2. Foundation: ProseMirror, with a spike before committing

- The editing engine is **ProseMirror (MIT)**. belisama never reimplements `contenteditable`.
- Whether `core` uses ProseMirror **directly** or through the **MIT core of Tiptap** (`@tiptap/core`, `@tiptap/pm`, never `@tiptap-pro/*`) is decided by the **one-week M0 spike** described in [plan.md](../context/plan.md#m0--spike-one-week), and recorded in **ADR 0002**, under the decision rule accepted with this ADR (Tiptap's core only if it needs at least 30 % less code for the same feature set, accessibility included, with the same IME and mobile results and no dependency outside the allow-list).
- The spike covers the **non-AI rich-text editor** (re-scoped by the maintainer on 2026-11-29 at 22:13): headings, paragraphs, strong, emphasis and links, lists, quotation, a figure block with caption and alternative text, cleaned paste, undo and redo, canonical JSON and a Markdown round trip, keyboard behaviour, IME behaviour on ordinary typing, mobile behaviour, and accessibility. Its measurements are code volume, dependencies and licences, bundle size, IME and mobile behaviour, and keyboard and screen-reader behaviour; its exit criteria are in the plan.
- Suggestions in diff and dictation are **not** in the spike: report E notes that the AI diff has to be built on either foundation, so it does not separate them. They belong to the AI milestone (section 11).
- Spike code lives in `spikes/`, carries SPDX headers, passes the licence check and is never published.

### 3. Repository layout

- **Workspaces.** Bun workspaces with the glob `packages/*`. M0 contains a placeholder `packages/core` and the spike directories.
- **Package shape.** Each package has `src/`, `test/`, a `README.md` (purpose, install line, minimal example, API surface, non-goals) and a `package.json` with `"type": "module"`, explicit `exports`, `"sideEffects": false` and `"license": "CECILL-C"`.
- **Browser-only libraries.** `packages/core` and `packages/blocks` are type-checked with their own tsconfig: `lib` `ES2023` and `DOM`, `types: []`. `process`, `Buffer` and `Bun` therefore do not type-check there. Test files use a separate tsconfig.
- **The Vue adapter** (`packages/vue`) is written by the maintainer. Its tooling (SFC compilation, type-checking of `.vue` files) is decided in the M3 ADR.
- **Repository tooling** lives in `scripts/`, is never published, and uses only Web APIs and `node:*` modules (never `Bun.*`), so it runs on both runtimes. It may be **copied** and adapted from lugos (same author, same licence); copying is not a dependency, and the tooling never depends on lugos.

### 4. Toolchain and pins

The toolchain is **identical to lugos's**: Bun, Biome, TypeScript, Vitest and `scripts/ci-local.sh` running pinned containers. The pins below are **lugos's pins of 2026-11-29**, used as the starting point. M0 task T2 re-verifies each (version, licence, image digest) before pinning, and records any difference here in an amendment.

> **Amendment of 2026-11-29, 22:39 CET (task T2).** Every pin below was re-verified: versions and declared licences on the npm registry, image index digests with `skopeo`. **No difference** from lugos's pins; the evidence is in [facts.md](../context/facts.md#1b-toolchain-pins-re-verified-for-m0-task-t2-2026-11-29-2239-cet).

| Tool | Starting pin (from lugos) | Licence | Role |
|---|---|---|---|
| Bun | 1.4.5, `docker.io/oven/bun:1.4.5-slim`, by multi-architecture index digest | MIT | Runtime, package manager, everyday test runner |
| Node | 22.23.5, `docker.io/library/node:22.23.5-bookworm-slim`, by index digest | MIT | Vitest and coverage |
| TypeScript | 7.0.2 | Apache-2.0 | Type-checking |
| Vitest | 5.1.2, with `@vitest/coverage-v8` 5.1.2 | MIT | Coverage gate |
| Vite | 7.3.8 (peer of Vitest) | MIT | Held at 7.x: lugos found that Vite 8 depends on `lightningcss` (MPL-2.0) |
| Biome | 2.6.9 | MIT OR Apache-2.0 | Formatter and linter |
| Changesets | `@changesets/cli` 3.1.0 | MIT | Changelog and versioning |

Dependencies are pinned to exact versions (since [ADR 0006](0006-releases.md), 2026-12-01: the committed lockfile pins the installed versions and published manifests declare caret ranges on them), the lockfile is committed, installs use `--frozen-lockfile`, `DO_NOT_TRACK=1` is set and `bunfig.toml` sets `telemetry = false`.

### 5. Tests and coverage

- **Same files, two runners**, as in lugos: test files import from `'vitest'`; `bun test` runs them every day; Vitest on Node 22 runs the same files and enforces coverage (lugos found that `bun test` does not measure branch coverage).
- **Coverage target** (accepted on 2026-11-29 at 22:37): at least 90 % of lines and 85 % of branches on `core`, as in lugos. To be confirmed after the spike, because DOM-heavy code is harder to cover.
- **DOM environment.** Unit tests of commands, plugins and serialisers run on documents and states without a DOM where possible. Tests that need a DOM use an in-process DOM implementation, **chosen in M0** after a licence and behaviour check (candidates not yet verified).
- **End-to-end tests.** Composition, paste and mobile behaviour need a real browser engine. The tool is chosen in M0 or M4 after a licence check; manual checks on real devices are recorded as evidence.

> **Amendment of 2026-11-30, 00:03 CET** (maintainer's decision, [decisions log](../context/decisions.md)). "Mobile" now means a mobile-first, responsive design, checked by hand in the device mode of Chrome DevTools; manual checks run on a workstation and no real device is required. Real virtual keyboards are an accepted residual risk ([requirements E8](../context/requirements.md#e8-mobile-first-and-how-it-is-verified)). ADR 0002, accepted at the same time, confirms the coverage thresholds above and chooses happy-dom as the DOM environment.
- **Determinism.** No network, wall-clock time or randomness in tests. Every stage after install runs with `--network=none`.

### 6. Formatting and linting

Biome formats and lints the repository, as in lugos:

- `noNodejsModules` is an error in `packages/core/**` and `packages/blocks/**`;
- `noExplicitAny` is an error in `packages/*/src/**`;
- imports of framework packages (`vue`, `react`) are refused in `packages/core/**` and `packages/blocks/**`;
- use of network APIs (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`) is refused in library source, by lint where Biome allows it and by a test otherwise.

### 7. Licence and dependency policy

- **Allow-list** for the **whole tree, development dependencies included**: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CECILL-B and CECILL-C.
- **SPDX expressions.** With `OR`, at least one licence must be allowed; with `AND`, all of them. Missing, unknown, `UNLICENSED` and `SEE LICENSE IN …` values fail.
- **Name deny-list**, independent of licences: `@tiptap-pro/*` everywhere, checked in the installed tree and in the lockfile. Any `.npmrc` that declares an extra registry (for example a private Tiptap registry) or a `TIPTAP_PRO_TOKEN` fails the check. No hosted Tiptap service is ever configured.
- **ProseMirror modules** are MIT, as are the Tiptap core packages considered by the spike ([facts](../context/facts.md)).
- **Named exception for `argparse`** (decided by the maintainer on 2026-11-29 at 22:13). `prosemirror-markdown` → `markdown-it` 15 → `argparse` `^3`, declared `PSF-2.0` and used only by the command-line `bin` of `markdown-it`. The licence check allows exactly this package under this licence, by name. `PSF-2.0` is **not** added to the allow-list: any other `PSF-2.0` package fails, and so does `argparse` under another declared licence (for example `Python-2.0`, declared by 2.0.x and 3.0.0). The exception is reviewed if `argparse`'s licence or its use changes. The check has a test for each case.
- **Implementation**: `scripts/check-licences.ts` and `scripts/check-spdx.ts`, adapted from lugos.

### 8. Dependency graph

- **Source of truth:** `dependency-graph.json`, mirrored by the README diagram and [design.md](../context/design.md#package-boundaries).
- **Allowed edges:** `core` → approved `prosemirror-*` modules only; `blocks` → `core`; `vue` → `core`, with `vue` 3 as a peer.
- **Later, optional AI package** (provisional name `@belisama/ai`): `ai` → `core`, and `ai` → `@lugos/*` only if the ADR of the AI package decides so. It is the only place where `@lugos/*` may ever appear. The package does not exist before that ADR; until then the check refuses `@lugos/*` everywhere.
  - *Note of 2026-12-02* ([ADR 0005](0005-suggestions-dictation-ai.md), sections 7 and 8, accepted on 2026-12-02 at 07:30): the package list gains **`@belisama/ai`** (`packages/ai`), created in M5-T5 with the single edge `ai` → `core` in `dependency-graph.json`; no `@lugos/*` while lugos is unpublished. It is private and outside the `0.1.0` release; its first release is a later decision of the maintainer.
- **Refused:** any edge not listed; a package missing from the file; `@lugos/*`, AI SDKs, AI clients and service clients in `core`, `blocks` and `vue`; any edge from lugos to belisama (no cycle); deep imports (`@belisama/x/src/...`); relative imports that leave their package.
- **Implementation:** `scripts/check-deps.ts`, a custom TypeScript script with no dependency, adapted from lugos.

### 9. One pipeline, run locally and later in CI

- `scripts/ci-local.sh` is the single definition of the gates, in stages: `install` (with network), then `check` (format, lint, type-check, licences, SPDX, dependency graph), `test-bun` and `test-node`, all without network.
- A DCO check runs on the host on every commit range. A static test checks any workflow file: images pinned by digest, actions by commit SHA, and **no publish command**.
- A hosted CI workflow runs only once a remote is approved; it calls the same stages.

> **Clarification of 2026-11-29, 22:51 CET (task T6, as plan task T6 requires).** The workflow definition `.github/workflows/ci.yml` is committed now, as in lugos, so that the static workflow check runs on it from M0; with no remote, it runs nowhere. It pins images by digest and `actions/checkout` by commit SHA (`3d3c42e5aac5ba805825da76410c181273ba90b1`, tag `v7.0.1`, re-checked with the GitHub API on 2026-11-29), and contains no publish command or publish token.

### 10. Releases

- Nothing is published before the maintainer approves it. During development, the first consumer uses belisama from a local path or, once a remote exists, from git (open question 3).
- Publication in `0.x` happens once the library is stable, with versions following semver and a changelog (Changesets for `changeset` and `changeset version` only; `changeset publish` is not used, as in lugos).
- The provenance mechanism and the registry account are decided before the first publication.

### 11. Deferred work

| Item | Milestone |
|---|---|
| Foundation choice (ProseMirror directly or Tiptap's MIT core) | M0 spike, ADR 0002 |
| Markdown parser (no longer blocked by the licence policy) and mapping of custom blocks | M0 spike, ADR 0002 |
| DOM test environment and end-to-end tool | M0 (DOM), M4 (end to end) |
| Build tool, public API report, package size report | M1 |
| Server-side HTML rendering strategy | M1 |
| Vue adapter tooling | M3 |
| Device and input-method matrix (the accessibility target, WCAG 2.2 AA, was accepted on 2026-11-29 at 22:37) | M4 |
| ADR of the AI package: scope, possible `@lugos/*` dependency, calls through adapters the host controls, which SDK-free mechanisms live in `core` | Start of the AI milestone (M5) |
| AI milestone: suggestions in diff (`prosemirror-changeset`), dictation at the cursor, the optional `@belisama/ai` package | M5, after M4 |
| Remote host, visibility, hosted CI | When the maintainer approves a remote |
| npm scope and first publication | When the maintainer approves |

## Consequences

**Positive.**

- One command reproduces every gate locally, offline after install, as in lugos.
- The licence, `@tiptap-pro`, network and dependency-graph rules are enforced mechanically from the first line of code.
- The foundation is chosen on measurements, not on preference, and the hardest editing risks (IME, mobile, paste, serialisation, accessibility) are tested in the first week. The AI diff is built in M5 on whichever foundation wins.

**Costs.**

- An editing library is harder to test offline and headless than lugos: IME and mobile need real browsers and devices, which costs maintainer time.
- The whole-tree licence policy already needed a named exception for the usual Markdown stack (`argparse`), and may conflict with test tooling (DOM implementations, browser automation).
- Two runners for the same tests, as in lugos.

**Follow-ups.**

- ~~The maintainer accepts, amends or rejects this ADR.~~ Accepted on 2026-11-29 at 22:37. The other open questions of the [decisions log](../context/decisions.md#open-questions-for-the-maintainer) remain.
- ~~M0 task T2 re-verifies every pin of section 4.~~ Done on 2026-11-29 at 22:39: no difference (section 4).
- ADR 0002 records the spike's decision.
- The ADR of the AI package opens the AI milestone (M5).
