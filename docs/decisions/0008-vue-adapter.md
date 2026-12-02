# ADR 0008 — The Vue 3 adapter: tooling, tests and its contract with `core` (M3)

- **Status:** **Proposed** on 2026-12-02 at 16:20 CET by the agent (plan task M3-T1), when the maintainer started M3 ("go … M3 (Vue)", 15:40). Sections 3 to 8 are choices an experienced specialist can take from the sources below; the agent takes them under the rule of 10:36, open to the maintainer's veto. **Section 2 (how components are written) and section 6 (Vue node views for the generic blocks) are the maintainer's**: the first is a learning choice, the second was left to him by ADR 0004.
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `@belisama/vue` (`packages/vue`), written by the maintainer (AGENTS.md, *Authorship rule*); its tooling, tests and checks, which agents maintain; and the one change to `@belisama/core` it needs (section 4).
- **Sources:** [ADR 0001](0001-foundations.md) ("its tooling … is decided in the M3 ADR", the allowed edges); [ADR 0002](0002-editing-foundation.md) section 5 (`vue` at most 10 KB on top of `core`, Vue excluded); [ADR 0003](0003-core-design.md) (extension API, ports, headless slash menu, node views); [ADR 0004](0004-blocks-design.md) (node views by node name, design question 8); [ADR 0005](0005-suggestions-dictation-ai.md) (`suggestionsOf`, the controls in `vue`); [ADR 0006](0006-releases.md); [ADR 0007](0007-end-to-end-tests.md); the [plan's M3 row](../context/plan.md#milestones-and-exit-criteria); the facts of [§1q](../context/facts.md#1q-vue-3-tooling-under-typescript-7-2026-12-02-1541-1610-cet).

## Context

M3 is the Vue 3 adapter: mount, reactive state, Vue node views and a slash menu as replaceable components, no component library (decision of 2026-11-30, 10:17, option A); its exit is a demo page that mounts the editor with the generic blocks and one host-defined block. The maintainer writes it to learn Vue 3; agents maintain its tooling, write and run tests against it, and review it.

Three facts shape the tooling ([§1q](../context/facts.md#1q-vue-3-tooling-under-typescript-7-2026-12-02-1541-1610-cet), verified on 2026-12-02):

1. **`vue-tsc` does not run on TypeScript 7.** The repository builds with TypeScript 7.0.2, the Go compiler, which ships no JavaScript API. `vue-tsc` 3.3.14 patches the JavaScript source of `tsc`, and `@volar/typescript` declares the peer `typescript <7`. Upstream's answers: install TypeScript 6 beside 7 (`@typescript/typescript6`) or use `typescript-native-bridge`; Vue Language Tools v4, which plugs into TypeScript 7.1's own checker, is alpha and TypeScript 7.1 is in beta.
2. **`@vue/test-utils` is refused by the licence check**: through `js-beautify` it pulls `glob`, `minimatch`, `minipass`, `path-scurry` and `lru-cache`, all `BlueOak-1.0.0`, outside the allow-list. `@testing-library/vue` depends on it.
3. **Vue's template compiler needs `new Function` at run time** if templates are compiled in the browser; the demo's Content-Security-Policy (`script-src 'self'`) forbids it. Templates must be compiled at build time (SFCs) or replaced by render functions.

`vue` 3.5.46 and `@vue/compiler-sfc`, `vue-tsc` 3.3.14 and `@vitejs/plugin-vue` 6.1.1, with their whole trees, are within the allow-list (MIT, BSD-2-Clause, BSD-3-Clause, ISC), have no install scripts and call no network.

## Decisions

### 1. Package shape

- `@belisama/vue`: ESM only, explicit `exports`, `"sideEffects": false`, `"license": "CECILL-C"`, `LICENSE` and `LICENSE.fr`, its README with the sections of AGENTS.md and a type-checked minimal example (DOC-1).
- **Edges** (already in `dependency-graph.json`): `@belisama/core` as a peer (`workspace:^`), `vue` as a peer, range **`^3.5.0`**, and both as development dependencies. No other runtime dependency: no `prosemirror-*` import, not even `import type` (the graph lists no external edge for `vue`); the types the adapter needs come from `@belisama/core` (`ReturnType<NodeViewFactory>` for a node view, for instance). No component library, no CSS framework.
- **Importing it touches no DOM** (no side effect on import), so a server-rendered host (the first consumer uses Nuxt) can import it; the editor is created in `onMounted` and destroyed in `onBeforeUnmount`.
- **Size**: at most **10 KB** minified and gzip -9 on top of `core`, `vue` and `@belisama/core` excluded (ADR 0002 section 5), measured by `check-size.ts` like the other entries.

### 2. How components are written — **the maintainer's choice**

| Option | What it means for him | Tooling it needs |
|---|---|---|
| **A. Render functions** (`defineComponent` and `h()` in `.ts`) — **recommended for now** | The Composition API (`ref`, `computed`, `watch`, `onMounted`, `provide`/`inject`, slots, `emit`) is learnt as in single-file components; only the markup is written as `h('ul', { role: 'listbox' }, items)` rather than as a template | None beyond `vue`: the TypeScript 7 build, type-check, API report, size and pack checks, and both test runners work unchanged |
| **B. Single-file components** (`.vue` with `<template>` and `<script setup lang="ts">`) | What Vue's documentation and Nuxt teach first | `@typescript/typescript6` beside TypeScript 7, only for `vue-tsc` (type-check and declarations); `@vue/compiler-sfc` in `scripts/build.ts`; `@vitejs/plugin-vue` for Vitest and a `Bun.plugin` preload for `bun test`; a template rule in the network check (a literal `<img src="https://…">` in a template is not seen by the script lexer). Two compilers, and a JavaScript-API toolchain upstream is replacing |
| C. TSX (`jsxImportSource: "vue"`) | Markup in JSX, closer to React than to Vue's documentation | Not tried; the network check's lexer was not written for JSX text |

Both A and B are allowed by the licence rules; the choice is reversible component by component, since a render function and an SFC have the same public type. **Recommendation: A now**, B re-examined when TypeScript 7.1 is stable and Vue Language Tools v4 (or a `vue-tsc` for it) is released, or earlier if the maintainer prefers learning with templates and accepts option B's tooling, which agents then set up.

### 3. Tests

- Component tests mount with Vue's own `createApp(Component, props).mount(element)` on happy-dom, under **both** runners, like every other package. No `@vue/test-utils` (fact 2); a small helper in `packages/vue/test/support/` (mount, `nextTick`, unmount) is agent tooling.
- happy-dom is registered before `vue` is imported (`@vue/runtime-dom` reads `document` on import): each test file imports `test/support/dom.ts` first, as in `core` and `blocks`.
- End-to-end tests (M4-T7) use ADR 0007's driver and a page of `e2e/pages/` that mounts the adapter; agents write them against the maintainer's adapter.
- Coverage thresholds for `packages/vue` are set by the agents from the first measured value, as for the other packages; the tests are the agents' or the maintainer's, the code is his.

### 4. One change to `core`: `onUpdate`

The adapter needs to know when the state changes **without a document change**: a selection move updates the toolbar's `can()` and active marks; a suggestion becoming current changes `suggestionsOf(state)`. `core` offers `onChange` (document changes only) and `onMenu`; a feature plugin would need `Plugin` from `prosemirror-state`, which `vue` may not import.

**Decision:** `createEditor` gains `onUpdate?: (editor: Editor) => void`, called once after every state update the view applies (document, selection or plugin state), after `onChange`. It is a mechanism, not a policy, and it adds no state: the adapter reads `editor.view.state`, `editor.can`, `editor.menu.state()` and `suggestionsOf` from it and copies what it shows into `shallowRef`s. Written test-first by an agent in `core` (allowed by the authorship rule), with a patch changeset; it does not change `onChange`.

### 5. What the adapter consumes

Only the public entry points: `createEditor` and its options (`strings`, `idPrefix`, `extensions`, `nodeViews`, `onChange`, `onUpdate`, `onMenu`, `onAnnounce`, `onSettled`, `features`), `Editor` (`run`, `can`, `menu`, `getJSON`, `setJSON`, `destroy`), the ports and `Strings`, `NodeViewFactory`, `MenuState` and `MenuItem`, `@belisama/core/suggestions` and `@belisama/core/dictation` for the M5 controls. Every change goes through `editor.run` (never `view.dispatch`), so the composition guard holds for the adapter as for the core (AGENTS.md principle 9; [composition guide](../guides/composition-safety.md)). The slash menu component renders `MenuState` and keeps ADR 0003's ARIA mapping (the editable area stays `role="textbox"` with `aria-controls` and `aria-activedescendant`).

### 6. Vue node views for the generic blocks — **the maintainer's choice** (ADR 0004, question 8)

- **A. No** (recommended for M3): `vue` provides the mechanism, turning a Vue component into a `NodeViewFactory` registered by node name; `blocks` keeps its DOM node views, which work under Vue unchanged; the demo's host-defined block uses the mechanism. `vue` keeps no edge to `@belisama/blocks`.
- **B. Yes**: `vue` ships components for figure, gallery, quote and embed; it needs an edge `@belisama/vue` → `@belisama/blocks` (peer) added to `dependency-graph.json`, and the size budget covers them.

### 7. Checks and release

Agents add `packages/vue` to the checks when its first file lands: `tsconfig.build.json` and the root `typecheck`, `SIZE_TARGETS` and `measure()` in `check-size.ts`, the coverage `include` and thresholds of `vitest.config.ts`, `check-pack.ts`'s consumer. The SPDX, network, dependency-graph, DOC-1 and workflow checks already cover a new package (`.vue` included); with option B the network check gains a template rule. **Release:** `@belisama/vue` is private and in the Changesets `ignore` list, like `@belisama/ai`, until the maintainer decides its first release (ADR 0006 then applies: a peer `^` on `core`, the release-tag check).

### 8. Telemetry and network

Vue's devtools hook is a local global, off in production builds (`__VUE_PROD_DEVTOOLS__` false); the demo's build defines Vue's three compile-time flags. `vue` stays in `NETWORK_FREE_PACKAGES` and `AI_FREE_PACKAGES`.

## Options not chosen

- **`@vue/test-utils`** or **`@testing-library/vue`**: refused by the licence check (`BlueOak-1.0.0` in their trees). Adding `BlueOak-1.0.0` to the allow-list is the maintainer's decision; it is not needed, since `createApp().mount()` is enough.
- **`unplugin-vue`**: needs Vite 8, which pulls `lightningcss` (`MPL-2.0`).
- **Templates compiled in the browser**: need `new Function`, forbidden by the pages' Content-Security-Policy, and ship the compiler.
- **Downgrading the repository to TypeScript 6**: undoes ADR 0002's tool choice for one package.
- **A `Feature` plugin in `vue` instead of `onUpdate`**: needs a `prosemirror-state` edge for `vue`.

## Consequences

- With option A, M3 adds `vue` as the only new package to the tree; the repository's tooling is unchanged apart from lists.
- `core` gains one option (`onUpdate`), documented in its README.
- The maintainer's learning path follows the Composition API either way; with option A he reads templates in Vue's documentation and writes `h()` calls, with B he writes templates and the repository carries a second TypeScript.
- Re-examine section 2 when TypeScript 7.1 is stable and Vue Language Tools v4 is released; re-examine `^3.5.0` when Vue 3.6 is out (it is at rc.17).

## Questions for the maintainer

1. **Section 2:** render functions now (A, recommended), or single-file components with TypeScript 6 beside 7 for `vue-tsc` (B)?
2. **Section 6:** only the mechanism for Vue node views (A, recommended), or Vue components for the generic blocks (B)?
3. **Authorship:** M3 stays your code (AGENTS.md). If you want an agent to write some of it, say which part explicitly.
