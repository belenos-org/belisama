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

## Current state (2026-11-29, 22:13 CET)

- **Repository.** It is local only: branch `main`, **no remote**. Nothing is published and no npm name or scope is reserved.
- **Contents.** `README.md` (intended features), `AGENTS.md`, the CeCILL-C licence (`LICENSE` in English, `LICENSE.fr` in French, identical to lugos), `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore`, `.editorconfig`, this folder and [ADR 0001](../decisions/0001-foundations.md).
- **Decisions of 22:13** ([decisions.md](decisions.md)).
  - `argparse` (declared `PSF-2.0`) is allowed by a **named exception**; `PSF-2.0` itself is not added to the allow-list.
  - lugos will probably become a dependency later, but only of a separate, optional AI package (provisional name `@belisama/ai`), never of `core`, `blocks` or `vue`; lugos never depends on belisama.
  - Work starts with the **non-AI rich-text editor**; suggestions in diff and dictation move to a later AI milestone (M5).
- **ADR 0001 is proposed, not accepted.** It was amended at 22:13 to record those decisions and waits for the maintainer.
- **There is no code**, no `package.json`, no dependency installed and no CI yet.
- **Next steps.**
  1. The maintainer reviews and accepts (or amends) ADR 0001 and answers the open questions in [decisions.md](decisions.md#open-questions-for-the-maintainer).
  2. M0 foundations: workspace, checks and `scripts/ci-local.sh`, on the model of lugos.
  3. M0 spike (one week) on the non-AI rich-text editor: ProseMirror directly versus the MIT core of Tiptap, with its decision recorded in ADR 0002.
  4. M1 to M4 without AI; the AI milestone (M5) starts with the ADR of the AI package.
- **Tracker.** belisama has no issue tracker: milestones and tasks live in [plan.md](plan.md). The first consumer's repository tracks this work as `familly-fuw.13` (read-only from here).

## Who decides

The maintainer is Jonathan Mercier. Product, licence, naming, dependency-policy and publication decisions are his. He also writes the Vue adapter (`packages/vue`). Anything that leaves this machine needs his explicit approval in the current conversation: creating a remote repository, pushing, reserving an npm name or scope, publishing, or spending money. See [environment.md](environment.md#actions-that-need-explicit-approval).
