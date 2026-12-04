# Contributing to belisama

Thank you for helping. Read [AGENTS.md](AGENTS.md) first: it is the engineering contract for every contributor, human or AI agent. This page covers the practical steps.

> belisama is pre-alpha. The workspace, the checks and `scripts/ci-local.sh` are in place since milestone M0; the editor core, `@belisama/core`, came with M1 ([plan](docs/context/plan.md)).

## Licence and sign-off (DCO)

- belisama is released under CeCILL-C v1.0. By contributing, you agree that your contribution is released under the same licence.
- Every commit must carry a `Signed-off-by:` line certifying the [Developer Certificate of Origin 1.1](https://developercertificate.org/). Add it with `git commit -s`. The `dco` stage of `scripts/ci-local.sh` refuses commits without it.
- Every source file (`.ts`, `.js`, `.mjs`, `.vue`) starts with `// SPDX-License-Identifier: CECILL-C` (or `<!-- SPDX-License-Identifier: CECILL-C -->` in a Vue single-file component), and every `package.json` declares `"license": "CECILL-C"`.
- Every package directory holds byte-identical copies of the root `LICENSE` and `LICENSE.fr`, listed in its `files`, so that each npm archive carries the licence text. The SPDX check fails when a copy is missing or differs: copy the root files again.
- The `check` stage packs every package with `bun pm pack` and checks what a consumer would install: no `workspace:` range left, only `package.json`, `README.md`, `CHANGELOG.md`, the licences and `dist/` shipped, every export target present, every package imported by `dist/` declared in the manifest, and every entry importable without a DOM and type-checked with `skipLibCheck` off. A failure there means the published package would be broken even if the workspace works.

## Workflow

1. **Test first.**
   - Write a failing test and check that it fails for the right reason.
   - Write the smallest change that makes it pass, then refactor.
2. **Keep tests deterministic.** Tests never use the network, wall-clock time or randomness.
3. **Test editing behaviour where it happens.** Commands and plugins are tested on documents and transactions. IME composition, paste and narrow-screen behaviour need end-to-end tests, and manual checks are recorded as evidence. Manual checks run on a workstation: narrow screens in the device mode of Chrome DevTools, composition with dead keys or a desktop IME, a screen reader when available. Real phones are not required.
4. **Run every gate before you commit.** You will need podman (or `CONTAINER=docker`):

   ```sh
   scripts/ci-local.sh all
   ```

   It runs, in pinned containers and offline after install: the DCO check, format and lint (Biome), type-checking, the licence (with the `@tiptap-pro` and registry rules), SPDX, dependency-graph, network-API and workflow checks, `bun test`, Vitest on Node with coverage, and the end-to-end tests in headless Chromium (`e2e`; `install` builds their image once, from `scripts/e2e.Containerfile`). Each stage can be run alone: `dco`, `install`, `check`, `test-bun`, `test-node`, `e2e`. `perf` is not part of `all`: it measures load and interaction times against a local server, without gating ([performance report](docs/reports/performance.md)).
5. **Write commits that are small and focused.** Use an imperative English subject, and add the `Signed-off-by` line.

## The Vue adapter

`packages/vue` is written by the maintainer. Reviews, tests and tooling are welcome there; code changes are proposed to the maintainer rather than committed directly. See [AGENTS.md](AGENTS.md#authorship-rule-for-packagesvue).

## Product-specific blocks

Blocks that belong to one product's content model are not accepted here. Build them in your application with the extension API. Generic blocks that many structured articles need can be proposed in an issue first.

## Dependencies

- Allowed licences, for the whole tree including development tools: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CeCILL-B and CeCILL-C.
- `@tiptap-pro/*`, any private editor registry and any dependency that calls home or bundles a hosted service are refused, whatever their licence.
- The committed lockfile pins every installed version. Published manifests declare third-party packages as caret ranges whose lower bound is the locked version, and `@belisama/*` packages as `workspace:^` peer dependencies, so that a host installs one copy of each (ADR 0006, section 2); the dependency check enforces both.
- A new package needs an ADR in [`docs/decisions/`](docs/decisions/).

## Security

Never put secrets, tokens or personal data in code, tests, fixtures or issues. Report vulnerabilities privately: see [SECURITY.md](SECURITY.md).
