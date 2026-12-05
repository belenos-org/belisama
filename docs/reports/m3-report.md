# M3 report — the Vue 3 adapter `@belisama/vue`

The agent wrote this report on 2026-12-05 (M3-T9) for the maintainer.

**Agent side: done.** Agents wrote `@belisama/vue` test-first since 2026-12-05 at 18:09, by the maintainer's decision. Its unit tests are green under Bun and Node (FR-VU1 to FR-VU8). The Vue demo page has green end-to-end tests in Chromium (FR-VU9, and M4-T7's Vue part). NFR-VU1 to NFR-VU3 hold. An independent judge accepted M3 as a whole with findings, all answered below.

> **Report accepted by the maintainer on 2026-12-05 at 23:52** ("J'accepte le rapport M3"). **MC-6 passed**, reported at 23:55 ("check manuel fait tout es ok") and recorded in [manual-checks.md](manual-checks.md#evidence). **M3 exits.**

## Outcome

### What `@belisama/vue` contains

The API is in the [package README](../../packages/vue/README.md) and the design in [ADR 0008](../decisions/0008-vue-adapter.md), sections 9 to 12. It is made of render functions only, with no single-file components.

- **`BelisamaEditor`**: the editor component.
  - `v-model` with the document as canonical JSON; `options` takes `createEditor`'s options.
  - Events: `ready`, `update`, `menu` and `destroy`.
  - Its lifecycle contract is L1 to L15 of ADR 0008, section 9.
- **`useEditorState` and `toolbarState`**: the state a toolbar shows.
  - It holds the commands that can run, the marks, the link, the surrounding blocks, the node selected as a whole, and the menu.
  - It is replaced only when it changes.
  - It never writes to the editor: every change goes through `editor.run`.
- **`useSlashMenu` and `BelisamaSlashMenu`**:
  - the slash menu's logic, and an unstyled, replaceable list;
  - it puts core's ARIA attributes on the list and on each option unchanged;
  - an anchor measured after ProseMirror scrolls the caret into view.
- **`vueNodeView` and `NodeViewContent`**: Vue components as node views.
  - They are rendered with `Teleport` into the node view's element.
  - They receive the props they declare.
  - They wait for the end of a composition however it ends.
  - Their fields keep the editor's keys out (`stopEvent` and `ignoreMutation`).
- **The Vue demo** (`demo/vue/`, built into `dist/demo/vue/`):
  - a toolbar and a slash menu placed beside the caret;
  - a test block with a validated title;
  - a callout whose text is edited in the editor and shown through `NodeViewContent`.

### Changes in `core` and in the tooling

- `core` gained `onUpdate` (M3-T2).
- The package tooling is M3-T3.
- `scripts/build-demo.ts` builds the Vue demo with Vue's production flags.

## Gates

Final values, at `3da9c4d`.

| Gate | Value | Target |
|---|---|---|
| Unit tests | 1,460 under Bun and 1,460 under Node, all green. Of these, `vue` has 106: `editor` 42, `node-view` 28, `menu` 22, `state` 14. Two script tests are added: the entry under Node without a DOM, and the source scan | all green |
| End-to-end tests | 191 passed and 1 skipped (the skip predates M3), in Chromium. Of these, 12 are in `e2e/demo-vue.e2e.ts` | all green |
| Coverage of `vue/src` | 100 % of lines (98.82 % of statements), 95.26 % of branches | ≥ 99 / ≥ 90 (NFR-VU2, set at M3-T8 from the first measurement) |
| Size of `@belisama/vue` | 3,105 B minified and gzip -9, with its peers `vue` and `core` left out | ≤ 10 KB (NFR-VU1) |
| Package README | 5 sections; its minimal example is type-checked | DOC-1 (NFR-VU3) |
| Other checks in `check` | Licences, SPDX, dependency graph, network, API snapshots, packed tarballs, changesets, workflow: 0 violations | 0 |
| DCO | 343 commits, 0 violations, after the rewrite described below | 0 violations |

About the DCO gate:
- Two of the maintainer's commits of 2026-12-03 on `m3-vue` had no `Signed-off-by`: "bd init: initialize beads issue tracking" and "Enable Entire". `scripts/ci-local.sh all` stopped at its first stage, `dco`.
- On 2026-12-05 the maintainer approved rewriting `m3-vue`'s history and force-pushing it.
- His sign-off was added to those two commits only, with his author identity, by `git filter-branch --msg-filter` over `m3-vue ^main`.
  - Every tree is unchanged, and the merges are kept.
  - The 57 commits from there on have new hashes. The hashes cited in this report, the context and the decisions log are the new ones (the two commits are now `5e61f25` and `860f89b`).
  - The former branch is kept locally as `m3-vue-before-dco`.
- After the rewrite, every stage of `scripts/ci-local.sh all` is green.

The coverage threshold is on lines; the vitest table gives 98.82 % in its "% Stmts" column.

## Criteria and their tests

Each unit test names its criterion at the end of its name.

| Criterion | Tests | Evidence |
|---|---|---|
| FR-VU1 (mount) | `editor.test.ts`: *Mounting*, *Unmounting* | The mount element is emptied, the live region removed and every node-view component unmounted. 100 mounts and unmounts leave nothing behind |
| FR-VU2 (content) | `editor.test.ts`: *Binding the document with v-model*, 18 | See below |
| FR-VU3 (options) | `editor.test.ts`: *Passing createEditor options*, 11 | Ports, extensions, `features`, `idPrefix`, `editable` and the callbacks reach the editor. Options read only at creation are documented in the README |
| FR-VU4 (reactive state) | `state.test.ts` | See below |
| FR-VU5 (commands) | `state.test.ts`, `scripts/test/vue-source.test.ts`, dependency graph | See below |
| FR-VU6 (slash menu) | `menu.test.ts`, 22; e2e | See below |
| FR-VU7 (node views) | `node-view.test.ts`, 28; e2e, 3 | See below |
| FR-VU8 (no side effect, SSR) | `scripts/test/vue-entry.test.ts`; `editor.test.ts` *Server rendering and hydration*; network check | The import touches no DOM. `renderToString` without a DOM creates no editor. The browser mounts in the server's element, with its id |
| Lifecycle L1 to L15 | `editor.test.ts`, `state.test.ts` | Each case has its test, named after it. L9 (hot reload) is covered by the 100 mounts. L13 has no behaviour of its own |
| FR-VU9 (demo) | `e2e/demo-vue.e2e.ts`, 9 | See below |
| M4-T7 (Vue part) | `e2e/demo-vue.e2e.ts`, 3 (`E2E FR-VU6`, `E2E FR-VU7`) | See below |

The rows marked "See below" in detail:

- **FR-VU2 (content).**
  - Each change is emitted once.
  - A host value is applied without being emitted back.
  - The component's own value coming back keeps the history and the selection.
  - Host copies equal to the document change nothing.
  - A host value waits for a composition's end.
  - Since the judge: a value emitted earlier and set again by the host is applied.
- **FR-VU4 (reactive state).**
  - The state follows every transaction, selection moves included.
  - It renders at most once per state (L15).
  - It never writes during a composition.
- **FR-VU5 (commands).**
  - A spy counts every `dispatch` and `updateState`, and the adapter adds none.
  - A source scan finds no `.dispatch(`, `updateState(` or `prosemirror-*` import.
  - A command run during a composition reports `queued`.
- **FR-VU6 (slash menu).**
  - core's attributes sit on the list and on each option, unchanged.
  - The active option follows the keys and is scrolled into view.
  - A click or a tap selects without taking the focus.
  - The `option` and `empty` slots work, and the logic can be used without the list.
  - In Chromium, the mapping holds through `Teleport`, and the menu stays beside the caret, also at 360 px.
- **FR-VU7 (node views).**
  - The node, `selected`, `getPos`, `run` and `setAttrs` reach the component, and only the props it declares.
  - The component sees what the host provides.
  - It re-renders on a change of its node.
  - It is unmounted when its node is deleted.
  - It does not re-render during a composition, which ends with `compositionend`, a key or a click.
  - The same content element is kept across re-renders.
  - The fields keep the editor's keys out, and `ignoreMutation` answers as specified.
  - Its listeners are removed when the node view goes.
  - In Chromium: a composition inside a callout's text keeps the same element, and the caret stays in a callout created under it.
- **FR-VU9 (demo).** The demo:
  - mounts the generic blocks and the host's block through Vue node views;
  - binds `v-model`, including through a real composition;
  - inserts from the slash menu by keyboard;
  - applies the toolbar's bold and shows it pressed;
  - keeps one Tab stop for the toolbar, with the focus kept on a button that becomes unavailable;
  - saves a node view's field, where Enter splits nothing;
  - refuses an empty title, with `aria-invalid` and a description;
  - stays without horizontal scroll at 360 px.
- **M4-T7 (Vue part).**
  - Chromium's accessibility tree names the toolbar, the textbox, the listbox and both node views' groups.
  - A real composition runs inside a Vue node view's text.
  - The caret stays in a node view created under it.

## The independent judges

- **M3-T4 to M3-T7.** Each task had its own judge. All accepted, after:
  - three correction rounds for M3-T4, on `v-model` during compositions;
  - one round each for M3-T5, M3-T6, and M3-T7's node views and its demo.
- **M3 as a whole**, at `2a5b8a3`: **accept with findings**: 0 blockers, 1 major, 3 minor, 6 nits.
  - The judge ran 35 mutations of `packages/vue/src`: 22 were killed, 12 survived and 1 did not apply.
  - The findings are answered in `24b0507` and listed below.
- **Re-judgement of the answers** (`2a5b8a3..24b0507`): **accept with one finding**, a minor regression: a node view made with `defineAsyncComponent` received no props. The judge's probes of the composition wait after the major fix passed. The regression is answered in `3da9c4d`: an async component receives the props its loaded component declares. Its test was written first and observed red (`undefined` where "Sunflowers" was expected).

### Major

1. **A value emitted earlier, set again by the host, was ignored** (FR-VU2).
   - The sequence: the writer types and E1 is emitted, the host sets H, then the host sets E1 again (a "revert to saved"). The editor kept H while the host's model was E1.
   - The fix: applying a host value now forgets the last emitted one.
   - Its test was written first and was observed red (it received "Other" where "Hello!" was expected).

### Minor

2. **A node-view component that declares no props received every prop as an attribute**, the source of the functions included. This contradicted the README.
   - A stateful component that declares no props now receives none.
   - A functional component without declared props still receives them all, as Vue gives it every attribute.
   - The README and ADR 0008, section 12, now say so. The test was written first and was observed red.
3. **The README's status line was stale**; it now names the demo and the end-to-end tests.
4. **Paths that no test covered.** The judge's mutants of these paths survived; each is now caught by at least one new test, re-run by the agent:
   - the composition check in a node view's catch-up (a composition key with `isComposing`);
   - both mutants of `ignoreMutation`'s selection branch, read through ProseMirror's view descriptor, as its mutation observer does;
   - the removal of the node view's listeners;
   - props declared as an object in kebab case, and props from `mixins`.

### Nits

- **Answered:**
  - the node-view key counter was module state; it is now per editor;
  - node-view elements are now created in the editor's own document (`view.dom.ownerDocument`), for an editor in a frame.
- **Not changed, by choice:**
  - `toRaw` on the initial `modelValue`: harmless, because core parses the JSON;
  - `sameJSON`'s branches for values that are not JSON;
  - `found !== dom` and `update`'s refusal of another type, which are not observable through ProseMirror;
  - `setAttrs`' type guard, which is defensive: a destroyed node view's `getPos` returns `undefined`, so ProseMirror never reaches it.
- **The DCO violations:** see *Gates*.

## Known limits

- **Chromium only, with CDP's input method**, as in the [M4 report](m4-report.md#known-limits). A real input method, dead keys and Orca on the Vue demo are MC-6.
- **No screen reader runs automatically.** The accessibility tree is Chromium's.
- **The adapter is not released.** `@belisama/vue` is outside the Changesets groups; its first release is the maintainer's decision (`belisama-52u`).
- **Open follow-ups in beads (P3)**, none of which blocks a criterion:
  - `belisama-tn4.9`: a host value set during the composition queue's replay;
  - `belisama-tn4.10`: copies of the selected node's attributes, an editor destroyed by the host, a shared handle;
  - `belisama-tn4.11`: a server-rendering test of the menu, and its anchor while open;
  - `belisama-tn4.12`: the remaining node-view mutants;
  - `belisama-tn4.13`: in the demo, Escape from fields, the `requestAnimationFrame` waits, `setAttrs` validation, and details of the menu.
- **The demo's Vue build** is the second bundle of `scripts/build-demo.ts`. It is checked by the end-to-end tests, not by a size budget.

## Commits

On `m3-vue`, with the hashes after the DCO rewrite.

| Commits | Task |
|---|---|
| `355c3f9`, `557bae5`, `7ace19b`, `96aeb76`, `87c7ecf` | M3-T1 (ADR 0008, the specification, the review), M3-T3 |
| `7499a3d`, `43cdcbb` | M3-T2 (`onUpdate`) |
| `4a41d5b`, `61be779`, `e37c3b1` | M3-T4 |
| `0ea87ac`, `a19fb77` | M3-T5 |
| `1b0c2ba`, `9f7c67f`, `9e8f84d` | M3-T6 |
| `bcfebf4`, `26eb2a9`, `f9bb792`, `8150cc7`, `2a1da0a`, `ed2b7d0` | M3-T7 |
| `54679e9` | M3-T8 |
| `2a5b8a3`, `24b0507`, `3da9c4d`, and this report's commit | M3-T9 |

## What remains for the maintainer

1. ~~**MC-6**~~ — passed on 2026-12-05 at 23:55 (M3-T10): MC-2's slash-menu steps and MC-3's block steps on the Vue demo, by keyboard and with Orca, in Chromium. The procedure is in [manual-checks.md](manual-checks.md#mc-6).
2. ~~**Acceptance of this report**~~ — accepted on 2026-12-05 at 23:52; his veto on the decisions above stays open. M3 has exited.
