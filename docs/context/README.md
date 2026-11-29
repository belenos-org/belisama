# Session context — start here

This folder gives a new working session (human or AI agent) everything it needs to build belisama without access to the conversations that produced it. Read it in this order:

1. [../../AGENTS.md](../../AGENTS.md) — the engineering contract (non-negotiable rules).
2. [decisions.md](decisions.md) — what the maintainer has decided, with dates. These decisions are not to be reopened without asking.
3. [requirements.md](requirements.md) — what the first consumer needs, and what is out of scope.
4. [design.md](design.md) — layers and package boundaries (including the later, optional AI package), build-versus-reuse choices, the extension API and the suggestion model of the AI milestone. The words used in code and docs are defined in [glossary.md](glossary.md).
5. [facts.md](facts.md) — external facts with their sources and dates, plus what remains unverified.
6. [plan.md](plan.md) — milestones (the non-AI editor first, AI later), the M0 spike, exit criteria, effort and abandonment criteria.
7. [environment.md](environment.md) — machine, toolchain, identities, and what needs explicit approval.
8. `local.md`, if present. It is git-ignored and holds private research notes and local paths. It is never committed.

## Current state (2026-11-29, 22:51 CET)

- **Repository.** It is local only: branch `main`, **no remote**. Nothing is published and no npm name or scope is reserved.
- **Contents.** `README.md` (intended features), `AGENTS.md`, the CeCILL-C licence (`LICENSE` in English, `LICENSE.fr` in French, identical to lugos), `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore`, `.editorconfig`, this folder, [ADR 0001](../decisions/0001-foundations.md), and the M0 workspace and tooling (`package.json`, `bun.lock`, `dependency-graph.json`, `packages/core`, `scripts/`, `.github/`, `.changeset/`).
- **ADR 0001 is accepted** (2026-11-29, 22:37), with the proposals it contained: the spike's decision rule (Tiptap's core only with at least 30 % less code for the same feature set, accessibility included), the abandonment criteria (13.5-week MVP bound, revised at the M0 exit), coverage of 90 % of lines and 85 % of branches on `core` (confirmed after the spike) and the accessibility target WCAG 2.2 AA (devices still open for M4). Plan task T1 is done.
- **Purpose** (22:37). belisama aims at an **editing ecosystem that is entirely free software, with no toll**; the editing library is its first building block. See [decisions.md](decisions.md).
- **Earlier decisions of 22:13.** `argparse` (declared `PSF-2.0`) is allowed by a **named exception**; lugos may later be a dependency of the optional AI package only; work starts with the **non-AI rich-text editor**, AI comes in M5.
- **M0 foundations T1 to T6 done** ([plan](plan.md#m0--foundations)); `scripts/ci-local.sh all` is green (2026-11-29, 22:51). Done: T1; T2 — Bun workspace with a placeholder `packages/core`, split tsconfigs, Biome (no `node:*` and no Vue or React import in `core` and `blocks`, no explicit `any` in package sources), Vitest with coverage, `bunfig.toml` (telemetry off, exact installs) and `scripts/ci-local.sh` (`dco` since T6, `install`, `check`, `test-bun`, `test-node`, `all`) in pinned containers; toolchain pins re-verified with no difference; T3 — whole-tree licence check (SPDX expressions, the named `argparse` `PSF-2.0` exception, `@tiptap-pro/*` and foreign registries refused in the installed tree, `bun.lock`, `.npmrc` and `bunfig.toml`) and SPDX check (including `.vue` headers); T4 — `dependency-graph.json` (`core` with no edge until the spike decides, `blocks` → `core`, `vue` → `core` with `vue` as a peer, no `ai` entry) and its check (no `@lugos/*` or AI SDK in `core`, `blocks` or `vue` in any field or import, no edge outside the graph, no deep or outgoing relative import, no cycle); T5 — no network API in the sources of `core`, `blocks` and `vue` (Biome for bare globals, `scripts/check-network.ts` for member access, `sendBeacon` and remote dynamic imports); T6 — DCO check (`dco` stage), `.github/workflows/ci.yml` (images by digest, actions by SHA, no publish command or token; it runs nowhere until a remote is approved) and its static check, `CODEOWNERS`, Changesets without publish. No editor code yet: no ProseMirror or Tiptap dependency before the spike (T7).
- **Next steps.**
  1. M0 spike (T7, one week) on the non-AI rich-text editor: ProseMirror directly versus the MIT core of Tiptap, with its decision recorded in ADR 0002.
  2. M1 to M4 without AI; the AI milestone (M5) starts with the ADR of the AI package.
  3. The maintainer answers the remaining open questions in [decisions.md](decisions.md#open-questions-for-the-maintainer) when they become blocking.
- **Tracker.** belisama has no issue tracker: milestones and tasks live in [plan.md](plan.md). The first consumer's repository tracks this work as `familly-fuw.13` (read-only from here).

## Who decides

The maintainer is Jonathan Mercier. Product, licence, naming, dependency-policy and publication decisions are his. He also writes the Vue adapter (`packages/vue`). Anything that leaves this machine needs his explicit approval in the current conversation: creating a remote repository, pushing, reserving an npm name or scope, publishing, or spending money. See [environment.md](environment.md#actions-that-need-explicit-approval).
