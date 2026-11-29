# Contributing to belisama

Thank you for helping. Read [AGENTS.md](AGENTS.md) first: it is the engineering contract for every contributor, human or AI agent. This page covers the practical steps.

> belisama is at the design stage. The workspace, the checks and `scripts/ci-local.sh` arrive with milestone M0 ([plan](docs/context/plan.md)). Until then, contributions are limited to design documents and ADRs.

## Licence and sign-off (DCO)

- belisama is released under CeCILL-C v1.0. By contributing, you agree that your contribution is released under the same licence.
- Every commit must carry a `Signed-off-by:` line certifying the [Developer Certificate of Origin 1.1](https://developercertificate.org/). Add it with `git commit -s`. From M0 on, a check refuses commits without it.
- Every source file (`.ts`, `.js`, `.mjs`, `.vue`) starts with `// SPDX-License-Identifier: CECILL-C` (or `<!-- SPDX-License-Identifier: CECILL-C -->` in a Vue single-file component), and every `package.json` declares `"license": "CECILL-C"`.

## Workflow

1. **Test first.**
   - Write a failing test and check that it fails for the right reason.
   - Write the smallest change that makes it pass, then refactor.
2. **Keep tests deterministic.** Tests never use the network, wall-clock time or randomness.
3. **Test editing behaviour where it happens.** Commands and plugins are tested on documents and transactions. IME composition, paste and mobile behaviour need end-to-end tests, and manual checks on real devices are recorded as evidence.
4. **Run every gate before you commit** (from M0 on). You will need podman (or `CONTAINER=docker`):

   ```sh
   scripts/ci-local.sh all
   ```

   It is planned to run, in pinned containers and offline after install: format and lint (Biome), type-checking, licence, SPDX and dependency-graph checks, `bun test`, and Vitest with coverage.
5. **Write commits that are small and focused.** Use an imperative English subject, and add the `Signed-off-by` line.

## The Vue adapter

`packages/vue` is written by the maintainer. Reviews, tests and tooling are welcome there; code changes are proposed to the maintainer rather than committed directly. See [AGENTS.md](AGENTS.md#authorship-rule-for-packagesvue).

## Product-specific blocks

Blocks that belong to one product's content model are not accepted here. Build them in your application with the extension API. Generic blocks that many structured articles need can be proposed in an issue first.

## Dependencies

- Allowed licences, for the whole tree including development tools: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CeCILL-B and CeCILL-C.
- `@tiptap-pro/*`, any private editor registry and any dependency that calls home or bundles a hosted service are refused, whatever their licence.
- Dependencies are pinned to exact versions, and the lockfile is committed.
- A new package needs an ADR in [`docs/decisions/`](docs/decisions/).

## Security

Never put secrets, tokens or personal data in code, tests, fixtures or issues. Report vulnerabilities privately: see [SECURITY.md](SECURITY.md).
