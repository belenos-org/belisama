# M0 spikes

Code of the M0 spike (plan task T7): the same non-AI rich-text editor built twice, to choose the foundation of `core`. **Never published.** Results: [spike report](../docs/spikes/m0-spike-report.md); decision: [ADR 0002](../docs/decisions/0002-editing-foundation.md) (proposed).

- [`prosemirror-direct/`](prosemirror-direct/README.md) — on the ProseMirror modules directly.
- [`tiptap-core/`](tiptap-core/README.md) — on `@tiptap/core`, `@tiptap/pm` and MIT extensions.
- `shared/` — test-only code: the happy-dom setup (`dom.ts`), the common surface (`contract.ts`), the fixtures, the behavioural suite run against both variants (`suite.ts`) and the demo page (`demo.ts`).

Both variants are workspaces so that their dependencies are locked and pass the whole-tree licence check. They follow the rules of `core`: SPDX headers, Biome rules (no framework or Node.js import, no explicit `any`, no network global) and the network check on `src/` and `demo/`. They are not in `dependency-graph.json`, which lists only the published packages; no package may depend on them.

```sh
scripts/ci-local.sh test-bun   # or test-node: runs both suites with the rest
scripts/ci-local.sh spikes     # measurements, and demo pages in dist/spikes/<variant>/
```
