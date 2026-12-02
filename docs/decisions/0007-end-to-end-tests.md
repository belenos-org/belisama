# ADR 0007 — End-to-end tests in a real browser engine (M4)

- **Status:** **Proposed** on 2026-12-02 at 07:40 CET (plan task M4-T1). To be reviewed independently, then settled under the maintainer's rule of 10:36 (routine expertise: test tooling with no new dependency and no change to the allow-list), open to his veto. Section 7 is the point he may want to look at himself.
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** the end-to-end tests of `@belisama/core` and `@belisama/blocks` (and of `@belisama/vue` and the M5 entry points when they exist), the `e2e` stage of `scripts/ci-local.sh` and the `gates` job of `ci.yml`.
- **Sources:** [ADR 0001](0001-foundations.md) sections 5 and 9 ("the tool is chosen in M0 or M4 after a licence check"); [ADR 0002](0002-editing-foundation.md) section 4 (happy-dom for DOM tests, the end-to-end tool left to M4); [requirements E8](../context/requirements.md#e8-mobile-first-and-how-it-is-verified); the [M4 specification](../context/plan.md#m4--specification-proposed); the measurements of [facts §1p](../context/facts.md#1p-a-browser-engine-for-end-to-end-tests-2026-12-02-0700-0735-cet); AGENTS.md principles 2, 3, 9 to 11.

## Context

happy-dom runs the unit tests of every package under Bun and Node. It parses HTML and dispatches events, but it has no layout, no input-method layer, no clipboard and no accessibility tree: `compositionstart`, `compositionupdate` and `compositionend` are dispatched by hand, the pasted HTML is a hand-written `DataTransfer`, and sizes are zero. The M1 and M2 reports list these as "not measured by the agent". M4's exit asks for end-to-end tests of paste and composition, and the M1 and M2 criteria on narrow screens, touch targets and roles are checked by hand only.

The constraints are those of the repository: every gate after `install` runs **offline** in a pinned container; the whole dependency tree is free software within the allow-list; no telemetry; deterministic tests; tooling runs under Bun and Node where it can.

What the measurements of 2026-12-02 show (facts §1p):

1. The Chrome DevTools Protocol (CDP) drives **real compositions** in headless Chromium: `Input.imeSetComposition` then `Input.insertText` give `compositionstart`, `compositionupdate` and `beforeinput`/`input` with `isComposing`, then `compositionend`, through Blink's own input-method path, as a platform IME would; a dead-key sequence `´` then `é` was observed exactly so, in Chromium 157 on the host and in Chromium 156 in a container without network.
2. CDP drives a **real paste**: with `Browser.grantPermissions` (`clipboardReadWrite`), a page in a secure context writes `text/html` and `text/plain` with the async Clipboard API, and `Input.dispatchKeyEvent` with the `paste` editing command makes Chromium fire a native `paste` event whose `clipboardData` holds both types (observed, offline, in the container). Writing on the clipboard needs a secure context: `data:` pages have no `navigator.clipboard`; a page served by `Fetch.fulfillRequest` under `https://belisama.test/` has it, and no socket is opened.
3. A CDP client needs no package: `--remote-debugging-pipe` gives two pipes (file descriptors 3 and 4) carrying JSON messages separated by NUL bytes; a client of about forty lines over `node:child_process` was enough for the measurements.
4. Debian 12 (`bookworm`) ships Chromium 156.0.8078.114 in `main` (security updates); with `snapshot.debian.org` at a fixed timestamp, an image built `FROM` the pinned Node 22 image installs the same Chromium every time (about 925 MB in all). Fedora's package declares its licence as `BSD-3-Clause AND LGPL-2.1-or-later AND Apache-2.0 AND … (MPL-1.1 OR GPL-2.0-only OR LGPL-2.0-only)`: a browser is a large free program under several free licences, not a package of the allow-list.
5. Playwright (`playwright-core`, Apache-2.0) and Puppeteer (`puppeteer-core`, Apache-2.0) wrap the same CDP. Neither exposes compositions in its high-level API (both reach `Input.imeSetComposition` through a raw CDP session); both download browsers from their vendors' servers by default, and Playwright's images bundle Firefox and WebKit builds.

## Decisions

### 1. The engine: Chromium from Debian, in an image pinned by snapshot

- **Chromium only**, from Debian `main`, installed in `scripts/e2e.Containerfile`: `FROM` the pinned Node 22 image (by digest), `apt` sources pointing to `snapshot.debian.org` at one fixed timestamp (`bookworm` and `bookworm-security`), `chromium` and `fonts-dejavu-core` only, no `contrib` or `non-free`. Changing the Chromium version is a one-line change of the timestamp, recorded in facts.
- The image is **built by the `install` stage** (the only stage with network besides `lock`), tagged `localhost/belisama-e2e:<first 12 hex of the Containerfile's sha256>`, and reused while the Containerfile is unchanged. The `e2e` stage runs it with `--network=none`.
- **Not covered**: Firefox (Gecko) and Safari (WebKit). Gecko's and WebKit's composition and paste paths differ; they stay in the manual checks (MC), as Safari already does. A second engine may be added later by the same means (Debian's `firefox-esr` with WebDriver BiDi) through an amendment.

### 2. The driver: a CDP client in the repository, no dependency

- `scripts/lib/cdp.ts`: launches the browser with `--headless --remote-debugging-pipe` and a fresh profile under `/tmp`, sends commands, waits for events, and closes the browser on every exit path. Only `node:*` APIs, so that it runs under Node and Bun; unit-tested against a fake pipe.
- `scripts/lib/page.ts`: the few helpers the tests need — `open(page)`, `compose(steps)`, `type(text)`, `press(key, modifiers)`, `paste({ html, text })`, `viewport(width, height, { mobile, touch })`, `evaluate(expression)`, `axTree()`, `waitFor(predicate)` — each one a thin layer over the CDP methods of section 3.
- **No Playwright or Puppeteer**: they would add a dependency tree heavier than the feature (AGENTS.md, scope guard), a browser download from a vendor's server, and still a raw CDP session for compositions.

### 3. The CDP methods used, and only those

`Target.*` (attach to the page), `Page.enable`, `Page.navigate`, `Fetch.enable` and `Fetch.fulfillRequest` (serve the pages), `Runtime.evaluate`, `Input.imeSetComposition`, `Input.insertText`, `Input.dispatchKeyEvent`, `Input.dispatchTouchEvent`, `Browser.grantPermissions`, `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled`, `Emulation.setFocusEmulationEnabled`, `Accessibility.getFullAXTree`. Several are marked experimental; the pinned Chromium makes them stable for the repository, and a change of version that breaks one fails the `e2e` stage, which is then fixed in the same change.

### 4. Pages, served without a socket

- The pages under test are built by the `e2e` stage, in the pinned Bun image and offline, from `e2e/pages/*.ts` into `dist/e2e/`: hosts of `@belisama/core` and `@belisama/blocks` through their public entries only, with fake pickers and no remote resource, plus the two stylesheets.
- The driver serves `dist/e2e/` by `Fetch.fulfillRequest` under `https://belisama.test/` (a secure context, so the Clipboard API exists), and **fails** any request outside that origin: a test that would load a remote resource fails, which is also an end-to-end check of principle 4.
- The demo (`demo/`) stays the page of the manual checks; the end-to-end pages are smaller and made for assertions.

### 5. The tests and their runner

- **Vitest on Node**, in the end-to-end image, with its own configuration (`vitest.e2e.config.ts`, files `e2e/**/*.e2e.ts`, one browser per file, tests in sequence): the `expect` API and the reports of the other suites, and no second runner. The end-to-end files do not run under `bun test` (a real browser is the engine under test; a second runner adds nothing), and they do not count in coverage.
- **What they cover** (the [M4 specification](../context/plan.md#m4--specification-proposed) gives the criteria): compositions (dead keys, multi-step compositions, Enter, Backspace, marks, the slash menu and the blocks' fields during a composition, and the programmatic changes queued until `compositionend`); paste (the native paste of `text/html` and `text/plain`, hostile and office-suite HTML, into paragraphs, lists, captions and the blocks' fields); narrow screens (no horizontal scroll at 320 CSS pixels wide, touch targets of 44 × 44 by default and 24 × 24 at the smallest, under touch emulation); the keyboard path through every feature, with real key events; the roles, names and states in Chromium's accessibility tree, and the announcements in the polite live region.
- **Determinism**: a fixed viewport, the fonts of the image only, no wall-clock waits — `waitFor` polls a condition every animation frame and fails after a bound (5 s) — and no randomness. A failing test prints the page's document as JSON and the last CDP events.

### 6. Stages and CI

- `scripts/ci-local.sh e2e`: builds the packages and the pages in the Bun image, then runs `vitest --config vitest.e2e.config.ts` in the end-to-end image, both with `--network=none`. `install` also builds the image (section 1). `all` runs `e2e` after `test-node`.
- `ci.yml`: the `gates` job runs `scripts/ci-local.sh e2e` after `test-node`; its timeout grows from 20 to 30 minutes. Nothing else changes: no new action, no cache, no secret. With `CONTAINER=docker`, the same Containerfile builds with `docker build`.
- A planted proof, as for every gate: a page that changes the document during a composition makes the `e2e` stage fail.

### 7. Licences: a browser is a system tool, not a dependency

- The allow-list (AGENTS.md principle 2) governs the **dependency tree** that the package manager resolves, development tools included; this ADR adds **nothing** to that tree and nothing to the allow-list.
- The browser comes with the **container image**, like the runtimes already do: the pinned Bun image embeds JavaScriptCore (LGPL-2.0), and the Node and Bun images are Debian systems with GPL tools. The rule for images stays the one in force: free software only (here, Debian `main`, no `contrib` or `non-free`, no Google Chrome), pinned (by digest, or by snapshot timestamp for the packages added on top), and no telemetry.
- **Why this is for the maintainer's veto.** "100 % free applies to the whole dependency tree" could be read as covering the images too. They contain free software only, so the promise holds either way; but if he wants the allow-list to bind images as well, no browser qualifies, and end-to-end tests would be dropped for manual checks only.

### 8. No telemetry, no network

The `e2e` stage runs with `--network=none`, so no request can leave. Chromium is launched with `--disable-background-networking`, `--disable-component-update`, `--disable-sync`, `--disable-breakpad`, `--disable-domain-reliability`, `--no-first-run` and `--metrics-recording-only` (metrics stay in the throw-away profile, never reported), and the Fetch interception refuses every origin other than `https://belisama.test`.

## Options not chosen

- **Playwright or Puppeteer** (section 2): a dependency tree and a browser download for features the tests do not use, and still raw CDP for compositions.
- **Playwright's container images**: they bundle Firefox and WebKit builds and pull from Microsoft's registry; one engine, from Debian, is enough for now.
- **WebDriver (chromedriver)**: a second binary and HTTP on a socket; WebDriver has no composition command.
- **A headless-shell image** (`chromedp/headless-shell`): Chrome's old headless mode in a separate image without Node, so a pod or a shared network namespace between two containers.
- **Synthetic events in the real browser only** (dispatching `CompositionEvent` and `ClipboardEvent` from the page): no gain over happy-dom, since the browser's input-method and clipboard paths are skipped.
- **Manual checks only**: they stay for what CDP cannot reach (operating-system IMEs, screen readers, Safari, real phones), but each change to the input paths would wait for a person.

## Consequences

- One more image (about 925 MB, built once per Containerfile change) and one more stage, about one to two minutes on GitHub's runners (to be measured at M4-T2).
- The end-to-end tests check Chromium only. A defect specific to Gecko or WebKit is found by the manual checks or by users.
- CDP compositions go through Blink's input-method path but not through an operating-system IME; the manual checks with a desktop IME and dead keys stay in M4's exit.
- When `@belisama/vue` (M3) and the M5 entry points exist, their end-to-end tests use the same driver.

## Review

*Pending.*
