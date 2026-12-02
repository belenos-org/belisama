# ADR 0008 — The Vue 3 adapter: tooling, tests and its contract with `core` (M3)

- **Status:** section 2 **decided by the maintainer on 2026-12-02 at 16:21: option A**, render functions ("A"); section 6 **decided by him at 16:29: option A**, the mechanism only; the other sections are the agent's, open to his veto. Proposed on 2026-12-02 at 16:20 CET by the agent (plan task M3-T1), revised at 16:45 after an independent review (accept with findings, no blocker, 5 major; see [Review](#review)), when the maintainer started M3 ("go … M3 (Vue)", 15:40). Sections 3 to 8 are choices an experienced specialist can take from the sources below; the agent takes them under the rule of 10:36, open to the maintainer's veto. **Section 2 (how components are written) and section 6 (Vue node views for the generic blocks) are the maintainer's**: the first is a learning choice, the second was left to him by ADR 0004.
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
- **Edges** (already in `dependency-graph.json`): `@belisama/core` as a peer (`workspace:^`) and `vue` as a peer, range **`^3.5.0`**. As for `blocks` and `ai`, development dependencies live in the root `package.json`: `vue` pinned exactly, and `"@belisama/vue": "workspace:*"`. The tests run on the locked 3.5 release; Vue 3.6, which the range accepts, is run once by an agent when it is released, and any failure recorded. No other runtime dependency: no `prosemirror-*` import, not even `import type` (the graph lists no external edge for `vue`); the types the adapter needs come from `@belisama/core` (`ReturnType<NodeViewFactory>` for a node view, for instance). No component library, no CSS framework.
- **Importing it touches no DOM** (no side effect on import), and rendering its components on a server creates no editor, so a server-rendered host (the first consumer uses Nuxt) can use it; the editor exists only in the browser, from mount to unmount, with ids that are the same on the server and in the browser (`core` needs `mount.id` or `idPrefix`). How the components achieve this is the maintainer's design.
- **Size**: at most **10 KB** minified and gzip -9 on top of `core`, `vue` and `@belisama/core` excluded (ADR 0002 section 5), measured by `check-size.ts` like the other entries.

### 2. How components are written — **the maintainer's choice: A (2026-12-02, 16:21)**

| Option | What it means for him | Tooling it needs |
|---|---|---|
| **A. Render functions** (`defineComponent` and `h()` in `.ts`) — **recommended for now** | The Composition API (`ref`, `computed`, `watch`, `onMounted`, `provide`/`inject`, slots, `emit`) is learnt as in single-file components; only the markup is written as `h('ul', { role: 'listbox' }, items)` rather than as a template | None beyond `vue`: the TypeScript 7 build, type-check, API report, size and pack checks, and both test runners work unchanged |
| **B. Single-file components** (`.vue` with `<template>` and `<script setup lang="ts">`) | What Vue's documentation and Nuxt teach first | `@typescript/typescript6` beside TypeScript 7, only for `vue-tsc` (type-check and declarations); `@vue/compiler-sfc` in `scripts/build.ts`; `@vitejs/plugin-vue` for Vitest and a `Bun.plugin` preload for `bun test`; a template rule in the network check (a literal `<img src="https://…">` in a template is not seen by the script lexer). Two compilers, and a JavaScript-API toolchain upstream is replacing |
| B′. Single-file components checked by **TypeScript 7.1's content mappers** ([article of 2026-10-24](https://alexop.dev/posts/goodbye-vue-tsc-typescript-7-content-mappers/), read at 16:20) | The same templates as B, checked by `tsc` itself instead of `vue-tsc`; but in the editor the Vue language server still needs classic TypeScript, and go-to-definition and rename in templates regress, which matters most while learning | TypeScript `7.1.0-beta` (no stable 7.1 yet) instead of 7.0.2, `@vue/content-mapper` `4.0.0-alpha.7` (MIT), `tsc --runExternalCode` (the type-check executes the mapper package); still `@vue/compiler-sfc` for the JavaScript and the two test runners as in B; emitting declarations for `.vue` files is not shown. Known mapper bugs (an empty handler stops the check; false unreachable-code errors). The direction upstream is taking: B′ replaces B once 7.1 and Vue Language Tools v4 are stable |
| C. TSX (`jsxImportSource: "vue"`) | Markup in JSX, closer to React than to Vue's documentation | Not tried; the network check's lexer was not written for JSX text |

A, B and B′ are allowed by the licence rules; the choice is reversible component by component, since a render function and an SFC have the same public type. **Recommendation: A now**, and single-file components through B′ once TypeScript 7.1 is stable and Vue Language Tools v4 is released (the article above shows the path, and that its editor support is not ready); or earlier if the maintainer prefers learning with templates: B gives today a working editor and checker at the cost of a second TypeScript, B′ a single TypeScript in beta with an alpha mapper and a weaker editor. Agents set up whichever he chooses.

### 3. Tests

- Component tests mount with Vue's own `createApp(Component, props).mount(element)` on happy-dom, under **both** runners, like every other package. No `@vue/test-utils` (fact 2); a small helper in `packages/vue/test/support/` (mount, `nextTick`, unmount) is agent tooling.
- happy-dom is registered before `vue` is evaluated (`@vue/runtime-dom` reads `document` on import). Under Vitest, importing `test/support/dom.ts` first is enough, as in `core` and `blocks`. Under Bun it is not: Bun resolves `vue` through its `node` condition to the CommonJS build, which runs before the test file's body, so the DOM comes from a `[test] preload` in `bunfig.toml` (measured at 16:35, [§1q](../context/facts.md#1q-vue-3-tooling-under-typescript-7-2026-12-02-1541-1610-cet)). Vue's renderer also reads `SVGElement` and `MathMLElement`, which the test DOM registers.
- End-to-end tests (M4-T7) use ADR 0007's driver and a page of `e2e/pages/` that mounts the adapter; agents write them against the maintainer's adapter.
- Coverage thresholds for `packages/vue` are set by the agents from the first measured value, as for the other packages; the tests are the agents' or the maintainer's, the code is his.

### 4. One change to `core`: `onUpdate`

The adapter needs to know when the state changes **without a document change**: a selection move updates the toolbar's `can()` and active marks; a suggestion becoming current changes `suggestionsOf(state)`. `core` offers `onChange` (document changes only) and `onMenu`; a feature plugin would need `Plugin` from `prosemirror-state`, which `vue` may not import.

The demo works around the gap today by listening to `selectionchange`, `keyup`, `mouseup`, `focus` and `compositionend` (`demo/main.ts`), which misses changes made by commands and by plugins.

**Decision:** `createEditor` gains `onUpdate?: (editor: Editor) => void`. Its contract, each rule with a test:

- it is called **once for each state the view takes**: after each dispatched transaction (after `onChange` when the document changed), and once after `setJSON` has set the new state (also when `setJSON` was queued during a composition and runs at its end). A change may dispatch more than one transaction (`runCommand`, used by node views and ports, closes the history group with a second one); each is a state, and each is reported; when the slash menu is open, `setJSON` first closes it, a state of its own;
- it is **not** called for the initial state, nor after `destroy`;
- it is meant to **read**: `editor.view.state`, `editor.can`, `editor.menu.state()`, `suggestionsOf`. A change requested from it goes through the guard like any other (`queued` during a composition) and, when applied, is reported by a nested call; hosts should not do it;
- `onMenu` and the suggestions' `onEvent` are called while the view updates its state and must not change the editor (documented in `core`'s README with `onUpdate`): a change from them would be reported twice.

It is a mechanism, not a policy, and it adds no state. Written test-first by an agent in `core` (allowed by the authorship rule), with a patch changeset; it does not change `onChange`.

### 5. What the adapter consumes

Only the public entry points: `createEditor` and its options (`strings`, `idPrefix`, `extensions`, `nodeViews`, `onChange`, `onUpdate`, `onMenu`, `onAnnounce`, `onSettled`, `features`), `Editor` (`run`, `can`, `menu`, `getJSON`, `setJSON`, `destroy`, and **`view` for reading only**: its `state`, to know which marks and block types are active, as the demo does; `coordsAtPos`, to place the menu at `MenuState.from`; `focus` and `hasFocus`; `dom`), the ports and `Strings`, `NodeViewFactory`, `MenuState` and `MenuItem`, `@belisama/core/suggestions` and `@belisama/core/dictation` for the M5 controls. Every change goes through `editor.run` or `editor.menu` (never `view.dispatch` nor `view.updateState`, checked by a test that spies on both while the adapter is used), so the composition guard holds for the adapter as for the core (AGENTS.md principle 9; [composition guide](../guides/composition-safety.md)). The slash menu renders `MenuState` and keeps ADR 0003's ARIA mapping: `MenuState.attributes` on the list and each `MenuItem.attributes` on its option, unchanged, so that the editable area's `aria-controls` and `aria-activedescendant` (set by `core`) point at them, wherever the menu is placed in the page (a teleported menu included). The decision of 2026-11-30 at 10:17 allows composables and renderless components: the adapter's default menu is unstyled, and a host may replace it or only use its logic.

### 6. Vue node views for the generic blocks — **the maintainer's choice: A (2026-12-02, 16:29)** (ADR 0004, question 8)

- **A. No** (recommended for M3): `vue` provides the mechanism, turning a Vue component into a `NodeViewFactory` registered by node name (whatever the choice, a node-view component sees what the host provides above the editor component, through `inject`, and ProseMirror never mistakes its re-renders for edits; ADR 0004's `stopEvent` and `ignoreMutation` rules for fields hold); `blocks` keeps its DOM node views, which work under Vue unchanged; the demo's host-defined block uses the mechanism. `vue` keeps no edge to `@belisama/blocks`.
- **B. Yes**: `vue` ships components for figure, gallery, quote and embed; it needs an edge `@belisama/vue` → `@belisama/blocks` (peer) added to `dependency-graph.json`, and the size budget covers them.

### 7. Checks and release

Agents add `packages/vue` to the checks when its first file lands: `tsconfig.build.json` and the root `typecheck`, `SIZE_TARGETS` and `measure()` in `check-size.ts`, the coverage `include` and thresholds of `vitest.config.ts`, `check-pack.ts`'s consumer. `check-size.ts` measures the entry with `vue`, `@belisama/core` and `@belisama/core/*` left out of the bundle, as for `ai`. The SPDX, network, dependency-graph, DOC-1 and workflow checks already cover a new package (`.vue` included); with option B the network check gains a template rule. The network check does not see a remote URL written as a string in an `h()` call or a template: principle 4 relies on review there. The demo page's HTML, Content-Security-Policy and build flags are agent tooling; the README is the maintainer's, its example type-checked by DOC-1. **Release:** `@belisama/vue` is private and in the Changesets `ignore` list, like `@belisama/ai`, until the maintainer decides its first release (ADR 0006 then applies: a peer `^` on `core`, the release-tag check).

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
- `core` gains one option (`onUpdate`), documented in its README; the demo can drop its event listeners for the toolbar state.
- The maintainer's learning path follows the Composition API either way; with option A he reads templates in Vue's documentation and writes `h()` calls, with B he writes templates and the repository carries a second TypeScript.
- Re-examine section 2 when TypeScript 7.1 is stable and Vue Language Tools v4 is released. `^3.5.0` accepts Vue 3.6 (now at rc.17) before it is tested: a risk until the run of section 1.

## Questions for the maintainer

1. ~~**Section 2**~~ — **answered at 16:21: A.** The question was: render functions now (A, recommended), or single-file components with TypeScript 6 beside 7 for `vue-tsc` (B), or with TypeScript 7.1 beta and its content mapper (B′)?
2. ~~**Section 6**~~ — **answered at 16:29: A.** The question was: only the mechanism for Vue node views (A, recommended), or Vue components for the generic blocks (B)?
3. **Authorship:** M3 stays the maintainer's code (AGENTS.md). At 16:29 he accepted ("ok") the agent's offer of a package skeleton without `src/` and README: manifest, `tsconfig`, licences, Bun preload, test helper and the checks' wiring, on the branch `m3-vue`, since `main`'s gates need the `src/` and README he writes.

## Review

An independent read-only review of `355c3f9` (16:40): **accept with findings**, no blocker, 5 major, 8 minor, 4 nits. It reproduced `vue-tsc`'s failure on TypeScript 7.0.2 (`ERR_PACKAGE_PATH_NOT_EXPORTED: './lib/tsc'`) and confirmed the registry facts. Answered at 16:45:

- **Major.** (1) `onUpdate`'s contract: `setJSON`, the two transactions of `runAlone`, re-entrancy, the initial state and `destroy` are now stated, each with a test (section 4). (2) Section 5 now lists `editor.view` for reading (active marks, `coordsAtPos`, focus), which section 4 used. (3) Node views: the M3 criteria now require that Vue re-renders are not taken for edits, a stable `contentDOM`, fields' events claimed, the selected state and nothing re-rendered around `contentDOM` during a composition (FR-VU7). (4) `v-model`'s echo: a value the component emitted, given back, does not reset the document, its history or its selection (FR-VU2). (5) Node-view components see the host's `provide` (section 6, FR-VU7).
- **Minor.** A server-rendering test and stable ids (section 1, FR-VU8); design left to the maintainer (section 1 no longer names hooks, section 4 no longer names `shallowRef`; the README is his, the demo page's HTML and policy are tooling); composables and an unstyled default menu (section 5); root development dependencies (section 1); a spy test for `dispatch` and `updateState` (section 5, FR-VU5); the size bundle's exclusions (section 7); the exit rule reworded (plan); `MenuState.attributes` unchanged on the list and options, a teleported menu included (section 5, FR-VU6).
- **Nits.** Vue 3.6 run once (section 1); the demo's workaround cited (section 4); FR-VU1 names what is counted; the network check's blind spot for URLs in `h()` recorded (section 7). The note on `typescript@7.0.2`'s exports (it also exports `./package.json`) is corrected in facts §1q.
