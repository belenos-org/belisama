# AGENTS.md — engineering contract for belisama

These rules apply to every contributor, human or AI agent. They are stable. The current state of the work lives in [docs/context/](docs/context/README.md) and in `docs/decisions/`, never in this file.

## Start here

A new session reads [docs/context/README.md](docs/context/README.md) first. It covers the decisions, requirements, design, verified facts, plan and environment. If `docs/context/local.md` exists, read it too: it holds private notes, is git-ignored, and must never be committed or quoted in public documentation.

## Mission

belisama exists to build an **editing ecosystem that is entirely free software, with no toll** (maintainer's decision of 2026-11-29, 22:37): no paid tier, no "pro" extensions, no private registry, no licence key, no hosted service required, and no feature behind a toll.

Its first building block is a small, fully free TypeScript editing library built on ProseMirror for structured articles, with a slash menu, and AI-assisted suggestions and dictation planned for a later, optional milestone (see [README.md](README.md)). The core stays small and every other package stays optional. Further packages of the ecosystem may come later, each through its own ADR. Every change must keep these promises:

1. free software (CeCILL-C), with free dependencies only, and nothing behind a toll;
2. no telemetry;
3. no network calls in `core`, `blocks` and `vue`;
4. a framework-agnostic core;
5. JSON as the canonical format, with Markdown import and export;
6. accessible, mobile-first (responsive) and IME-safe editing.

## Status

The project is pre-alpha. The README describes the intended features. The current milestone and its state are in [docs/context/README.md](docs/context/README.md) and the [plan](docs/context/plan.md). [ADR 0001](docs/decisions/0001-foundations.md) was **accepted** by the maintainer on 2026-11-29 at 22:37.

**Order of work** (maintainer's decision of 2026-11-29, 22:13): the non-AI editor first — M0 foundations and spike, M1 `core`, M2 `blocks`, M3 `vue`, M4 hardening — then an optional AI milestone (M5): suggestions in diff, dictation and the AI package. Do not start AI work before M5 and its ADR. Since 2026-11-30 at 16:36 the maintainer wants M5 to start as soon as possible: its ADR may be drafted at any time, and its implementation starts once he accepts it.

## Non-negotiable principles

1. **Licence.** All code is CeCILL-C v1.0 (`LICENSE`, `LICENSE.fr`).
   - Every source file (`.ts`, `.js`, `.mjs`, `.vue`) starts with an SPDX header: `// SPDX-License-Identifier: CECILL-C`, or `<!-- SPDX-License-Identifier: CECILL-C -->` where `//` comments are not valid.
   - Each `package.json` declares `"license": "CECILL-C"`.
   - CeCILL-C is free according to the FSF but **not OSI-approved**. Never describe belisama as OSI-approved.
2. **Dependencies.** Allowed licences, for the whole tree including development tools: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CeCILL-C and CeCILL-B.
   - Anything else is refused by the licence check, except the single named exception below: GPL, AGPL, MPL, source-available, Elastic, SSPL, BUSL, "enterprise" directories, `UNLICENSED`, `SEE LICENSE IN`, or a licence key.
   - **`@tiptap-pro/*` is forbidden anywhere in the tree**, whatever its licence, and so is any package from a private Tiptap registry. **No hosted Tiptap service** may be used or configured: no cloud documents, no collaboration or AI service, no `TIPTAP_PRO_TOKEN`, no extra registry in `.npmrc`.
   - Never add a dependency that calls home, bundles a hosted service or needs a licence key.
   - Adding a licence to the allow-list is the maintainer's decision.
   - **Container images are system tools, not dependencies** (maintainer's decision of 2026-12-02, 07:30, ADR 0007 option A): the allow-list binds the tree that the package manager resolves. The pinned images (Bun, Node, and the end-to-end image with Debian's Chromium) contain free software only (Debian `main`, never `contrib`, `non-free` or Google Chrome), are pinned by digest or by snapshot timestamp, and send no telemetry.
   - **One named exception** (maintainer's decision of 2026-11-29, 22:13): the package `argparse`, declared `PSF-2.0`, pulled transitively by `prosemirror-markdown` → `markdown-it` 15 → `argparse` `^3` and used only by the command-line `bin` of `markdown-it`. The exception is by package name **and** licence: `PSF-2.0` is not added to the allow-list, any other `PSF-2.0` package is refused, and the exception is reviewed if `argparse`'s licence or its use changes.
3. **No telemetry.** No analytics, no beacons, no update checks, no crash reports, in the library and in the repository tooling.
4. **No network I/O in `core`, `blocks` and `vue`.**
   - Their code never calls `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, a remote `import()`, or any API that sends data.
   - Audio capture, transcription, AI calls, uploads and storage belong to the host application. They reach the editor as typed data. In the later, optional AI package, calls go only through adapters (for example lugos's) that the host supplies and controls; that package's ADR sets its rules.
   - The library never creates an element that loads a remote resource on its own initiative. URLs come from the document or from the application, and embeds render as a link or placeholder unless the application supplies an embed policy.
5. **Framework-agnostic core.**
   - `packages/core` and `packages/blocks` use only the DOM, ProseMirror and their own code. No Vue, no React, no `node:*` import and no runtime-specific global (`process`, `Buffer`, `Bun`).
   - Framework code lives in an adapter package (`packages/vue`).
6. **Ports and adapters.**
   - Everything the library needs from outside (an image picker, an embed policy, localised strings, a clock or id generator) is an interface owned by the core and supplied by the application.
   - Packages never import each other's internals; only exported entry points.
   - The allowed dependency edges will live in `dependency-graph.json` (mirrored by the README diagram) and be enforced by a check from M0 on.
7. **No AI in the core packages; lugos only in the optional AI package.** `core`, `blocks` and `vue` never depend on `@lugos/*` nor on any AI SDK or client, and stay usable without AI. AI integration comes later in a separate, optional package (provisional name `@belisama/ai`), which may depend on `@lugos/*`; that is decided by its own ADR at the start of the AI milestone. lugos never depends on belisama (no cycle).
8. **Generic blocks only.** Blocks that belong to one product's content model — for the first consumer: artwork, event, venue, review — **do not belong in this repository**. They live in the host application and use the public extension API. `packages/blocks` uses that same public API, with no private hooks.
9. **IME safety.** Never modify the document during an input-method composition. Suggestions, dictation and any programmatic change wait for `compositionend`. Each such path has a test.
10. **Accessibility.**
    - Every feature works with the keyboard alone: menus, suggestions, blocks, dialogs.
    - Menus, popups, suggestions and node views have roles, names and states that screen readers announce. Announcements go through a polite live region.
    - Focus is never lost or trapped.
11. **Untrusted content.** Pasted HTML, imported Markdown, loaded JSON and suggestion payloads (including AI output) are untrusted. They are parsed through the schema; raw HTML is never inserted; link protocols are allow-listed.
12. **Mechanisms, not policies.** belisama never hard-codes a business rule: what may be published, who may accept a suggestion, which embeds are allowed. It provides the hooks.
13. **Small core.** No central god-object and no hidden global state. Size targets are set in the ADR that follows the M0 spike. Adding a new package requires an ADR.

## Authorship of `packages/vue`

Since 2026-12-05 at 18:09 the Vue 3 adapter is **written by agents**, like the other packages (maintainer's decision: "Tu codes toi la bibliothèque et non moi"). Until then it was reserved to the maintainer, who was learning Vue 3 through it; [docs/context/m3-learning-path.md](docs/context/m3-learning-path.md) stays as an explanation of the adapter's Vue concepts.

- Its work follows the same workflow as the rest: specification, tests first (written to read as developer documentation), then the code, then an independent judge.
- The maintainer keeps the decisions listed under *Asking the maintainer a question* and the manual checks (MC-6).

## Repository layout (target)

```text
packages/
  core/     schema base, commands, plugins, serialisers, extension API
  blocks/   figure, gallery, quote, embed
  vue/      Vue 3 adapter (written by the maintainer)
  ai/       optional AI package @belisama/ai (exists since M5-T5, ADR 0005)
scripts/    repository tooling (licences, SPDX, dependency graph, DCO, ci-local.sh)
docs/context/    session context
docs/decisions/  ADRs (context, options, decision, consequences)
```

Each package has `src/`, `test/`, a `README.md`, its own `package.json` (ESM only, explicit `exports`, `"sideEffects": false`, or `["**/*.css"]` for a package that ships a stylesheet) and no side effects on import of its JavaScript; a stylesheet is the only file with a side effect (ADR 0003, section 10).

## Development workflow

- **Test first.** Write a failing test, observe it fail for the right reason, write the minimal code to pass, then refactor. A change without a test that would have caught its absence is incomplete.
- **Deterministic, offline tests.** Tests never depend on the network, wall-clock time or randomness. Every gate after install runs in a container without network.
- **Editing behaviour is tested as behaviour.** Commands and plugins are tested on documents and transactions. IME composition, paste and narrow-screen behaviour get end-to-end tests where a unit test cannot reproduce them, plus manual checks recorded as evidence. Manual checks run on a workstation: narrow screens in the device mode of Chrome DevTools, composition with dead keys or a desktop IME, a screen reader when available. Real phones and their virtual keyboards are not required (maintainer's decision of 2026-11-30, 00:03; see [requirements E8](docs/context/requirements.md#e8-mobile-first-and-how-it-is-verified)).
- **Checks before every commit** (in place from M0):
  - format and lint;
  - type-check (`strict`, no `any` in public APIs);
  - tests and coverage;
  - licence scan and `@tiptap-pro` deny-list;
  - SPDX check;
  - dependency-graph check;
  - network-API check (`core`, `blocks`, `vue`);
  - DCO and workflow checks.

  One command runs them all in pinned containers: `scripts/ci-local.sh all`.
- **Public API.** Changes to exported types update the package README in the same change. Breaking changes are allowed during `0.x` and recorded in the changelog.
- **Commits.** Small and focused, with imperative English messages and a `Signed-off-by:` line (DCO, `git commit -s`).

## Security

- No secrets, tokens, credentials or personal data in code, tests, fixtures, logs, examples or issues.
- Treat every input as untrusted (principle 11). Sanitisation and schema parsing are tested with hostile fixtures.
- Report vulnerabilities privately (see [SECURITY.md](SECURITY.md)). Never open a public issue for one.

## Documentation

- Public documentation is in English and describes belisama on its own terms.
- Every package README contains a purpose, an install line, a minimal example, its API surface and its non-goals.
- Examples are illustrative until the milestone that executes them in CI.

## Actions that need explicit approval

Ask the maintainer and wait for an explicit "yes" in the current conversation before:

- creating a remote repository, changing its visibility, or pushing to it;
- reserving an npm scope or package name;
- publishing (`npm publish`, `bun publish`, `changeset publish`), tagging a release, or changing dist-tags;
- spending money (paid services, paid APIs, devices);
- adding a dependency outside the allow-list;
- rewriting history, force-pushing or deleting tags.

Local commits on `main` are fine. CI never publishes by itself.

## Asking the maintainer a question

(Maintainer's rule of 2026-11-30, 01:00, refined at 10:36.) The maintainer delegates the routine decisions that belong to the expertise needed for the work. Before asking him a clarifying question, for every task:

1. Identify the decision to take, the fields of expertise it involves and the information that is missing.
2. Ask whether an experienced specialist could take a reliable decision with the available context, the accessible sources and established practice. Check the relevant sources when they can fill the gap.
3. If the decision can be taken, take it and continue. When several options are valid and the choice is reversible, take the one that best serves the maintainer's goal. Record the decision with its reasoning and sources (dated, in `docs/context/decisions.md` or the relevant ADR), state the assumption when it has a concrete effect on the result, and tell the maintainer in the next report. A decision taken this way stays open to his veto.
4. Ask only when information or a preference that only he can give would change the result appreciably, or when his authorisation is needed: the actions listed above, writing code in `packages/vue`, starting the AI milestone, adding a package, product scope and purpose, and facts or checks that only he holds (for example the manual checklists). Then ask the most targeted question possible, and move on with whatever does not depend on the answer.

## Scope guard

belisama must stay a library. Stop and write an ADR before any of the following:

- adding a server, a hosted component or any network call;
- adding real-time collaboration;
- adding a framework adapter other than Vue;
- adding a dependency heavier than the feature it serves.

If maintaining belisama starts to cost more than the features it brings, the right answer may be to fall back to an existing free editor core rather than grow this one.

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:970c3bf2 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/SYNC_CONCEPTS.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   bd dolt push
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->

<!-- BEGIN BEADS CODEX SETUP: generated by bd setup codex -->
## Beads Issue Tracker

Use Beads (`bd`) for durable task tracking in repositories that include it. Use the `beads` skill at `.agents/skills/beads/SKILL.md` (project install) or `~/.agents/skills/beads/SKILL.md` (global install) for Beads workflow guidance, then use the `bd` CLI for issue operations.

### Quick Reference

```bash
bd ready                # Find available work
bd show <id>            # View issue details
bd update <id> --claim  # Claim work
bd close <id>           # Complete work
bd prime                # Refresh Beads context
```

### Rules

- Use `bd` for all task tracking; do not create markdown TODO lists.
- Run `bd prime` when Beads context is missing or stale. Codex 0.129.0+ can load Beads context automatically through native hooks; use `/hooks` to inspect or toggle them.
- Keep persistent project memory in Beads via `bd remember`; do not create ad hoc memory files.

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/SYNC_CONCEPTS.md for details and anti-patterns.
<!-- END BEADS CODEX SETUP -->
