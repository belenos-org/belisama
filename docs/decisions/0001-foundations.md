# ADR 0001 — Foundations

- **Status:** **Proposed** on 2026-11-29. Not accepted: it waits for the maintainer's decision.
- **Decider:** Jonathan Mercier (maintainer)
- **Sources:**
  - [decisions log](../context/decisions.md), entries of 2026-11-29;
  - [requirements](../context/requirements.md), [design](../context/design.md), [plan](../context/plan.md) and [external facts](../context/facts.md);
  - report E: `/home/jmercier/Codes/me/familly/docs/beartmagazine-veille/editeurs-open-source.md`;
  - amendment of 19:55: `/home/jmercier/Codes/me/familly/docs/beartmagazine-architecture.md`, section 2;
  - `/home/jmercier/Codes/me/familly/docs/beartmagazine-veille.md`, sections on the editor and question 1;
  - familly ticket `familly-fuw.13`;
  - the model repository `/home/jmercier/Codes/me/lugos`, in particular its ADR 0001.

## Context

belisama is a small, free TypeScript editing library built on ProseMirror for structured articles, with suggestions applied or ignored as a diff, dictation and a slash menu. Its first consumer is the editing studio of an online cultural magazine, used by one non-technical editor.

Before any code exists, it needs a foundation that enforces its promises mechanically: free software down to the last dependency, no telemetry, no network call in the library, a framework-agnostic core, and editing that stays safe with input methods and on mobile.

The maintainer decided on 2026-11-29 that the library lives in its own repository **on the model of lugos**. This ADR therefore reuses lugos's foundations wherever the problem is the same, and departs from them where an editing library differs: a browser target, DOM-dependent tests, an adapter written by the maintainer, and a foundation that a spike must settle.

## Decisions

### 1. Name, licence, positioning and scope

- **Name.** `belisama`, after Belisama, the Gaulish goddess of the arts and of light (validated 2026-11-29 at 19:56). Packages are planned as `@belisama/*`. The npm scope is **not** reserved.
- **Licence.** CeCILL-C v1.0 (SPDX `CECILL-C`), with `LICENSE` and `LICENSE.fr` identical to lugos's.
  - Every source file (`.ts`, `.js`, `.mjs`, `.vue`) starts with an SPDX header: `// SPDX-License-Identifier: CECILL-C`, or `<!-- SPDX-License-Identifier: CECILL-C -->` where `//` is not valid. Markdown files carry none, as in lugos.
  - Every `package.json` declares `"license": "CECILL-C"`.
  - CeCILL-C is free according to the FSF but **not OSI-approved**; belisama is never described as OSI-approved.
- **Positioning.**
  - **No paid edition and no toll.** No "pro" extension, no private registry, no licence key, no hosted service.
  - **No network.** The library never opens a connection. AI calls, speech recognition, uploads and storage belong to the host application, which hands results over as typed data.
  - **Framework-agnostic core** with thin adapters; Vue 3 is the only adapter planned.
  - **Generic.** The library knows nothing about the first consumer. Product blocks (artwork, event, venue, review) live in the host application and use the public extension API.
- **Packages.** `core`, `blocks` and `vue`, as described in the [README](../../README.md). Adding a package requires an ADR.
- **MVP scope.** M0 to M3 (about 6 to 9 weeks per report E, a judgement, not a measurement). The robust version is M0 to M4 (about 12 to 16 weeks). Accepting this ADR confirms that scope.
- **Abandonment and change criteria.** The seven criteria in [plan.md](../context/plan.md#abandonment-and-change-criteria-proposal), reviewed at each milestone exit.
- **Out of scope at first:** real-time collaboration, a page builder, any hosted service, any AI client, a React adapter.

### 2. Foundation: ProseMirror, with a spike before committing

- The editing engine is **ProseMirror (MIT)**. belisama never reimplements `contenteditable`.
- Whether `core` uses ProseMirror **directly** or through the **MIT core of Tiptap** (`@tiptap/core`, `@tiptap/pm`, never `@tiptap-pro/*`) is decided by the **one-week M0 spike** described in [plan.md](../context/plan.md#m0--spike-one-week-proposed), and recorded in **ADR 0002**.
- The spike's three features are the hard parts of the library: a figure block, a suggestion applied or ignored in one transaction, and dictation that never touches the document during a composition. Its measurements are code volume, dependencies and licences, bundle size, IME and mobile behaviour, and keyboard and screen-reader behaviour.
- Spike code lives in `spikes/`, carries SPDX headers, passes the licence check and is never published.

### 3. Repository layout

- **Workspaces.** Bun workspaces with the glob `packages/*`. M0 contains a placeholder `packages/core` and the spike directories.
- **Package shape.** Each package has `src/`, `test/`, a `README.md` (purpose, install line, minimal example, API surface, non-goals) and a `package.json` with `"type": "module"`, explicit `exports`, `"sideEffects": false` and `"license": "CECILL-C"`.
- **Browser-only libraries.** `packages/core` and `packages/blocks` are type-checked with their own tsconfig: `lib` `ES2023` and `DOM`, `types: []`. `process`, `Buffer` and `Bun` therefore do not type-check there. Test files use a separate tsconfig.
- **The Vue adapter** (`packages/vue`) is written by the maintainer. Its tooling (SFC compilation, type-checking of `.vue` files) is decided in the M3 ADR.
- **Repository tooling** lives in `scripts/`, is never published, and uses only Web APIs and `node:*` modules (never `Bun.*`), so it runs on both runtimes. It may be **copied** and adapted from lugos (same author, same licence); belisama never depends on lugos.

### 4. Toolchain and pins

The toolchain is **identical to lugos's**: Bun, Biome, TypeScript, Vitest and `scripts/ci-local.sh` running pinned containers. The pins below are **lugos's pins of 2026-11-29**, used as the starting point. They were not re-checked for belisama: M0 task T2 re-verifies each (version, licence, image digest) before pinning, and records any difference here before acceptance or in an amendment.

| Tool | Starting pin (from lugos) | Licence | Role |
|---|---|---|---|
| Bun | 1.4.5, `docker.io/oven/bun:1.4.5-slim`, by multi-architecture index digest | MIT | Runtime, package manager, everyday test runner |
| Node | 22.23.5, `docker.io/library/node:22.23.5-bookworm-slim`, by index digest | MIT | Vitest and coverage |
| TypeScript | 7.0.2 | Apache-2.0 | Type-checking |
| Vitest | 5.1.2, with `@vitest/coverage-v8` 5.1.2 | MIT | Coverage gate |
| Vite | 7.3.8 (peer of Vitest) | MIT | Held at 7.x: lugos found that Vite 8 depends on `lightningcss` (MPL-2.0) |
| Biome | 2.6.9 | MIT OR Apache-2.0 | Formatter and linter |
| Changesets | `@changesets/cli` 3.1.0 | MIT | Changelog and versioning |

Dependencies are pinned to exact versions, the lockfile is committed, installs use `--frozen-lockfile`, `DO_NOT_TRACK=1` is set and `bunfig.toml` sets `telemetry = false`.

### 5. Tests and coverage

- **Same files, two runners**, as in lugos: test files import from `'vitest'`; `bun test` runs them every day; Vitest on Node 22 runs the same files and enforces coverage (lugos found that `bun test` does not measure branch coverage).
- **Coverage target (proposal):** at least 90 % of lines and 85 % of branches on `core`, as in lugos. To be confirmed after the spike, because DOM-heavy code is harder to cover.
- **DOM environment.** Unit tests of commands, plugins and serialisers run on documents and states without a DOM where possible. Tests that need a DOM use an in-process DOM implementation, **chosen in M0** after a licence and behaviour check (candidates not yet verified).
- **End-to-end tests.** Composition, paste and mobile behaviour need a real browser engine. The tool is chosen in M0 or M4 after a licence check; manual checks on real devices are recorded as evidence.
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
- **Known conflict.** `prosemirror-markdown` → `markdown-it` 15 → `argparse` 3, declared `PSF-2.0`, which is outside the allow-list. The spike proposes a way out; widening the allow-list is the maintainer's decision.
- **Implementation**: `scripts/check-licences.ts` and `scripts/check-spdx.ts`, adapted from lugos.

### 8. Dependency graph

- **Source of truth:** `dependency-graph.json`, mirrored by the README diagram and [design.md](../context/design.md#package-boundaries).
- **Allowed edges:** `core` → approved `prosemirror-*` modules only; `blocks` → `core`; `vue` → `core`, with `vue` 3 as a peer.
- **Refused:** any edge not listed; a package missing from the file; `@lugos/*` anywhere (and lugos never depends on belisama); AI SDKs and service clients; deep imports (`@belisama/x/src/...`); relative imports that leave their package.
- **Implementation:** `scripts/check-deps.ts`, a custom TypeScript script with no dependency, adapted from lugos.

### 9. One pipeline, run locally and later in CI

- `scripts/ci-local.sh` is the single definition of the gates, in stages: `install` (with network), then `check` (format, lint, type-check, licences, SPDX, dependency graph), `test-bun` and `test-node`, all without network.
- A DCO check runs on the host on every commit range. A static test checks any workflow file: images pinned by digest, actions by commit SHA, and **no publish command**.
- A hosted CI workflow exists only once a remote is approved; it calls the same stages.

### 10. Releases

- Nothing is published before the maintainer approves it. During development, the first consumer uses belisama from a local path or, once a remote exists, from git (open question 3).
- Publication in `0.x` happens once the library is stable, with versions following semver and a changelog (Changesets for `changeset` and `changeset version` only; `changeset publish` is not used, as in lugos).
- The provenance mechanism and the registry account are decided before the first publication.

### 11. Deferred work

| Item | Milestone |
|---|---|
| Foundation choice (ProseMirror directly or Tiptap's MIT core) | M0 spike, ADR 0002 |
| Markdown parser and mapping of custom blocks | M0 spike, ADR 0002 |
| DOM test environment and end-to-end tool | M0 (DOM), M4 (end to end) |
| Build tool, public API report, package size report | M1 |
| Server-side HTML rendering strategy | M1 |
| Vue adapter tooling | M3 |
| Accessibility target level and device matrix | M4 |
| Remote host, visibility, hosted CI | When the maintainer approves a remote |
| npm scope and first publication | When the maintainer approves |

## Consequences

**Positive.**

- One command reproduces every gate locally, offline after install, as in lugos.
- The licence, `@tiptap-pro`, network and dependency-graph rules are enforced mechanically from the first line of code.
- The foundation is chosen on measurements, not on preference, and the hardest risks (diff, dictation, IME) are tested in the first week.

**Costs.**

- An editing library is harder to test offline and headless than lugos: IME and mobile need real browsers and devices, which costs maintainer time.
- The whole-tree licence policy already conflicts with the usual Markdown stack, and may conflict with test tooling (DOM implementations, browser automation).
- Two runners for the same tests, as in lugos.

**Follow-ups.**

- The maintainer accepts, amends or rejects this ADR, and answers the open questions in the [decisions log](../context/decisions.md#open-questions-for-the-maintainer).
- M0 task T2 re-verifies every pin of section 4.
- ADR 0002 records the spike's decision.
