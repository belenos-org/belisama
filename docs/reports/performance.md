# Load and interaction baseline

Written by the agent on 2026-12-04 (beads `belisama-epe`) for the maintainer. It **measures and does not optimise**: no library code changed. It gives the numbers that later optimisation work will be compared with.

## Why

The maintainer's decision of 2026-12-04 at 10:12: *"la mesure importante est le temps de chargement, le ttfb, core web metric, avant d'optimiser"* — what matters is load time, TTFB and the Core Web Vitals, measured **before** optimising.

## Method

`scripts/ci-local.sh perf` (not part of `all`: timings depend on the host, so the stage never gates) does the following.

1. **Build** (Bun image, offline). It builds the packages, the demo (`scripts/build-demo.ts`) and four minimal hosts from `perf/` (`scripts/build-perf.ts`). Each page is one IIFE bundle made by `bun build --minify --target=browser`, the same setup as the demo's. The four hosts share one article (a heading, 12 paragraphs, a list, then an empty paragraph) and a bare slash-menu renderer (`perf/lib/host.ts`), so the difference between two pages is the cost of one entry:
   - `core`: `@belisama/core` alone;
   - `core+blocks`: adds `blocks()`, with a quote and a code block in the article;
   - `core+tables`: adds `@belisama/core/tables`, with a 4 × 3 table;
   - `core+markdown`: the editor starts empty and loads the same article with `setMarkdown`, so the parser runs during the load.

   The `demo` page is the full demo: every entry, the code highlighter, the toolbars, the panels and the JSON, Markdown and HTML outputs.
2. **Serve.** `scripts/perf.ts` runs in the end-to-end image (ADR 0007), offline (`--network=none`), as the user `node`, with the tree mounted read-only. It serves `dist/` from a `node:http` server on `127.0.0.1`. The server gzips each file (level 9, as a production static host would) and sends `Cache-Control: no-store`. Navigation timing is therefore real HTTP/1.1, not CDP interception.
3. **Run.** Each run starts a fresh headless Chromium on a fresh profile (`scripts/lib/cdp.ts`), with the cache disabled (`Network.setCacheDisabled`). It applies a profile, opens the page and waits for the load event, then for 5 s without a long task (Lighthouse's quiet window; bounded at 30 s, never reached). It reads the load metrics, plays the scripted interactions, waits 500 ms and reads the interaction entries. Each page and profile gets 5 runs by default (`--runs`). The tables give the **median (min–max)**.
4. **Collect.** An init script (`Page.addScriptToEvaluateOnNewDocument`) buffers the raw entries: `largest-contentful-paint`, `layout-shift`, `longtask`, `paint`, and `event` with `durationThreshold: 16`. The computations are pure functions in `scripts/lib/perf.ts`, unit-tested on fixtures in `scripts/test/perf.test.ts` (21 tests, Bun and Node). There is no new dependency: no Lighthouse and no `web-vitals`.

| Metric | Definition used here |
| --- | --- |
| TTFB | `PerformanceNavigationTiming.responseStart − startTime` |
| HTML | `responseEnd − startTime`: the last byte of the HTML (see *Limits*: this is where the emulated latency shows) |
| FCP | the `first-contentful-paint` paint entry |
| LCP | the last `largest-contentful-paint` entry before the first input (read after the quiet window) |
| CLS | the largest session window (shifts < 1 s apart, window ≤ 5 s), shifts with `hadRecentInput` left out, over the whole run, interactions included |
| TBT | the sum, over the long tasks between FCP and TTI≈, of (clipped duration − 50 ms) |
| TTI≈ | the end of the last long task before the first 5 s quiet window after FCP, and not before DOMContentLoaded (Lighthouse's rule without its network-quiet condition) |
| Longest task | the longest `longtask` entry of the load, before or after FCP (0 means none over 50 ms) |
| INP | the longest interaction (over the longest entry of each `interactionId`). With fewer than 50 interactions, this is the maximum |
| JS gzip / JS | the bytes of the page's scripts on the wire (`Network.loadingFinished.encodedDataLength`) and decoded (`Network.dataReceived.dataLength`) |
| Script / Tasks | `Performance.getMetrics` `ScriptDuration` and `TaskDuration` at the end of the load (main thread, throttled) |

**Scripted interactions** use real CDP input events (`Input.dispatchKeyEvent`, `Input.dispatchMouseEvent`, and `Input.dispatchTouchEvent` on mobile), so that Event Timing sees them. The caret is placed through the DOM selection, which is not an input.

- **type**: typing `word ` in the last, empty paragraph. The latency is that of the slowest key.
- **slash**: pressing `/` after the space, which opens the slash menu. The run checks that options appeared, then presses Escape.
- **tab**: pressing Tab in the first body cell of a table. Only the pages with a table play it: `core+tables` and `demo`.
- **checkbox**: clicking, or tapping on mobile, the first task checkbox. Only `demo` has one. The run checks that the box changed.

A step that a page cannot play shows as `—`.

## Environment

| Item | Value |
| --- | --- |
| Browser | Chromium 156.0.8078.114 (Debian `bookworm` main, snapshot `20261201T000000Z`), headless, `--disable-gpu`, driven over `--remote-debugging-pipe` |
| Image | `localhost/belisama-e2e:544d7a09b67f` (image id `5e0cbf4c62f6`), `FROM docker.io/library/node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb` |
| Build | `docker.io/oven/bun:1.4.5-slim@sha256:b780593f…` (`bun build --minify`) |
| Host (**not controlled**) | AMD Ryzen 9 9950X, 16 cores and 32 threads, frequency scaling on; Fedora, kernel 7.3.4; podman 5.8.9; other work running on the machine was not stopped |
| Commit measured | `9b282f4` (branch `perf-baseline`, from `main` `6ba70fc`) |

## Profiles

| Profile | CPU | Network | Screen |
| --- | --- | --- | --- |
| mobile | `Emulation.setCPUThrottlingRate` 4 | latency 150 ms, 1.6 Mbit/s down, 750 kbit/s up (Lighthouse's slow 4G) | 412 × 823 CSS px, DPR 2.625, `mobile`, touch |
| desktop | no slowdown | latency 40 ms, 10 Mbit/s down and up | 1350 × 940, DPR 1 |

## Baseline: load (median, min–max of 5 runs)

Second pass. The first pass is within the variation stated below.

| Page | Profile | TTFB | HTML | FCP | LCP | CLS | TBT | TTI≈ | Longest task | JS gzip | JS | Script | Tasks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| demo | mobile | 3 ms (3–5 ms) | 157 ms (156–158 ms) | 1.57 s (1.57–1.60 s) | 1.57 s (1.57–1.60 s) | 0.006 | 0 ms | 1.58 s (1.58–1.61 s) | 266 ms (261–290 ms) | 177.8 KiB | 516.0 KiB | 259 ms (255–284 ms) | 354 ms (350–376 ms) |
| demo | desktop | 3 ms (2–3 ms) | 45 ms (44–46 ms) | 340 ms (332–344 ms) | 340 ms (332–344 ms) | 0.002 | 0 ms | 340 ms (332–344 ms) | 75 ms (70–80 ms) | 177.8 KiB | 516.0 KiB | 75 ms (69–80 ms) | 105 ms (97–108 ms) |
| core | mobile | 3 ms (2–4 ms) | 157 ms (155–158 ms) | 832 ms (832–840 ms) | 832 ms (832–840 ms) | 0.000 | 0 ms | 832 ms (832–840 ms) | 64 ms (63–65 ms) | 81.2 KiB | 256.3 KiB | 67 ms (65–68 ms) | 112 ms (108–113 ms) |
| core | desktop | 3 ms (3–4 ms) | 45 ms (44–46 ms) | 188 ms (184–192 ms) | 188 ms (184–192 ms) | 0.000 | 0 ms | 188 ms (184–192 ms) | 0 ms | 81.2 KiB | 256.3 KiB | 20 ms (17–21 ms) | 33 ms (30–34 ms) |
| core+blocks | mobile | 3 ms (2–3 ms) | 157 ms (156–158 ms) | 896 ms (892–900 ms) | 896 ms (892–900 ms) | 0.000 | 0 ms | 896 ms (892–900 ms) | 73 ms (72–75 ms) | 88.4 KiB | 278.4 KiB | 74 ms (73–78 ms) | 123 ms (121–127 ms) |
| core+blocks | desktop | 3 ms | 44 ms (44–46 ms) | 200 ms (200–204 ms) | 200 ms (200–204 ms) | 0.000 | 0 ms | 200 ms (200–204 ms) | 0 ms | 88.4 KiB | 278.4 KiB | 24 ms (20–24 ms) | 38 ms (33–41 ms) |
| core+tables | mobile | 2 ms (2–3 ms) | 158 ms (155–159 ms) | 900 ms (900–904 ms) | 900 ms (900–904 ms) | 0.000 | 0 ms | 900 ms (900–904 ms) | 72 ms (72–75 ms) | 93.7 KiB | 293.9 KiB | 75 ms (74–77 ms) | 119 ms (117–124 ms) |
| core+tables | desktop | 3 ms | 44 ms (44–46 ms) | 200 ms (196–208 ms) | 200 ms (196–208 ms) | 0.000 | 0 ms | 200 ms (196–208 ms) | 0 ms | 93.7 KiB | 293.9 KiB | 24 ms (20–26 ms) | 38 ms (32–42 ms) |
| core+markdown | mobile | 2 ms (2–4 ms) | 157 ms (156–158 ms) | 1.10 s (1.09–1.12 s) | 1.10 s (1.09–1.12 s) | 0.000 | 0 ms | 1.10 s (1.09–1.12 s) | 104 ms (101–128 ms) | 128.4 KiB | 372.9 KiB | 98 ms (96–123 ms) | 143 ms (141–166 ms) |
| core+markdown | desktop | 3 ms (2–3 ms) | 45 ms (44–45 ms) | 236 ms (228–240 ms) | 236 ms (228–240 ms) | 0.000 | 0 ms | 236 ms (228–240 ms) | 0 ms | 128.4 KiB | 372.9 KiB | 31 ms (24–32 ms) | 44 ms (36–45 ms) |

The LCP element is a `p` on every page and in every run.

## Baseline: interactions (median, min–max of 5 runs)

`< 16 ms` means that no Event Timing entry reached the API's threshold of 16 ms. Durations come in steps of 8 ms.

| Page | Profile | INP | type | slash | tab | checkbox |
| --- | --- | --- | --- | --- | --- | --- |
| demo | mobile | 128 ms (104–168 ms) | 128 ms (104–168 ms) | 72 ms (48–80 ms) | 16 ms (< 16 ms–24 ms) | 56 ms (56–96 ms) |
| demo | desktop | 24 ms (24–32 ms) | 24 ms (24–32 ms) | 16 ms (16–24 ms) | 16 ms (16–32 ms) | 16 ms (16–32 ms) |
| core | mobile | 24 ms (24–32 ms) | 24 ms (24–32 ms) | < 16 ms (< 16 ms–16 ms) | — | — |
| core | desktop | 16 ms | 16 ms | < 16 ms (< 16 ms–16 ms) | — | — |
| core+blocks | mobile | 32 ms (24–40 ms) | 32 ms (24–40 ms) | 16 ms (< 16 ms–16 ms) | — | — |
| core+blocks | desktop | 16 ms | 16 ms | < 16 ms (< 16 ms–16 ms) | — | — |
| core+tables | mobile | 32 ms (24–48 ms) | 32 ms (24–48 ms) | 16 ms (16–24 ms) | < 16 ms | — |
| core+tables | desktop | 16 ms (16–24 ms) | 16 ms (< 16 ms–24 ms) | 16 ms (< 16 ms–16 ms) | < 16 ms | — |
| core+markdown | mobile | 24 ms (24–48 ms) | 24 ms (24–48 ms) | < 16 ms (< 16 ms–32 ms) | — | — |
| core+markdown | desktop | 16 ms | 16 ms | 16 ms (< 16 ms–16 ms) | — | — |

## Reference: the Core Web Vitals "good" thresholds

Google defines these at the 75th percentile of real page loads. TTFB is not a Core Web Vital, but it has the same kind of guidance.

| Metric | Good | Poor |
| --- | --- | --- |
| LCP | ≤ 2.5 s | > 4 s |
| INP | ≤ 200 ms | > 500 ms |
| CLS | ≤ 0.1 | > 0.25 |
| TTFB | ≤ 0.8 s | > 1.8 s |

Against these thresholds, **every page is "good" in both profiles**. The worst values are on the demo on mobile: LCP 1.57 s, INP 128 ms (168 ms at most) and CLS 0.006.

## Run-to-run variation

The stage was run twice in a row on the same commit, 5 runs per page and profile, about 5 min 30 s per pass.

- Between the two passes, the FCP and LCP medians differ by at most 4 ms (at most 2 %). Over the 10 runs of a page and profile, the LCP spread (max − min) is 1–3 % of the median on mobile and 2–6 % on desktop.
- The medians of Script, Longest task and HTML differ by at most 4 ms. The Tasks medians differ by at most 9 ms (7 %, core+tables on mobile).
- The INP and per-interaction medians differ by at most one Event Timing step (8 ms). A change in interaction latency under about 16 ms is noise at this sample size.
- First pass, load medians: demo mobile LCP 1.58 s, desktop 340 ms; core 828 / 192 ms; core+blocks 892 / 200 ms; core+tables 904 / 204 ms; core+markdown 1.09 s / 240 ms.

## Observations

1. **On mobile, the load is bound by the script download.** FCP equals LCP on every page, because the HTML has no content of its own: the editor and its article are rendered by the script, which is a classic `<script>` at the end of `<body>`. Nothing contentful can paint before the whole bundle is downloaded and run. At 1.6 Mbit/s, the gzipped JS alone takes about 0.40 s for `core` (of an LCP of 0.83 s) and about 0.87 s for `demo` (of 1.57 s). The rest is the latency of the HTML and the CSS, and the script run itself (67 ms and 259 ms of throttled script time).
2. **What each entry costs, compared with `core` on mobile:**

   | Added to core | JS gzip | JS | LCP (mobile) | Script (mobile) |
   | --- | --- | --- | --- | --- |
   | `blocks()` | +7.2 KiB | +22.1 KiB | +64 ms | +7 ms |
   | `./tables` | +12.5 KiB | +37.6 KiB | +68 ms | +8 ms |
   | `./markdown` | +47.2 KiB | +116.6 KiB | +268 ms | +31 ms |
   | the whole demo | +96.6 KiB | +259.7 KiB | +738 ms | +192 ms |

   `./markdown` is the heaviest optional entry. By `bun build --metafile`, it brings `markdown-it` (51.8 KiB minified), `entities` (23.4 KiB, the HTML entity table), `prosemirror-markdown` (13.1 KiB), `linkify-it` (11.3 KiB), `uc.micro` and `mdurl` (10 KiB together), and core's `markdown.js` (4.6 KiB). `./tables` is `prosemirror-tables` (25.6 KiB) plus core's `tables.js` (11.4 KiB).
3. **`core` alone is mostly ProseMirror.** Of its 256 KiB of minified JS, ProseMirror and its helpers take about 220 KiB: `prosemirror-view` 98.3 KiB, `-model` 44.4 KiB, `-transform` 31.5 KiB, `-state` 11.6 KiB, and the rest. belisama's own code in core's main entry is 35.6 KiB (14 %).
4. **TBT is 0 ms everywhere, and that is not a sign that nothing blocks.** The one long task of each load, the evaluation of the bundle, runs before FCP, and TBT counts only after FCP. Its cost shows in FCP and LCP and in the *Longest task* column: on mobile, 64 ms for `core` and 266 ms for `demo`. With the processor slowed 4×, the main thread is otherwise idle after the first paint.
5. **Typing in the demo is about 4–5 times slower than in the minimal hosts** (mobile, type: 128 ms against 24–32 ms). This is the most surprising number. The same keystrokes in the same editor core cost 24–32 ms without the demo's host code. The likely cause is the demo's own work on every change: its `onChange` rebuilds the JSON, Markdown and HTML outputs of the whole document, and its `onUpdate` refreshes the toolbar, the selection toolbar, the language field and the review panels. This is a hypothesis: it was not profiled. Typing is still under the 200 ms threshold, but a host that does the same work on a larger document would approach it.
6. **CLS is near zero**: 0.006 on the demo on mobile, 0 on the minimal hosts. The demo's small shift is not attributed here.
7. **TTFB is 2–5 ms on every page**, because the server is local (see *Limits*).

## Limits

- **TTFB reflects the local server only, not the emulated latency.** With Chromium 156's DevTools network emulation, `responseStart` is not delayed: TTFB is 2–5 ms in both profiles, while the HTML's `responseEnd` comes at about 157 ms on mobile and 45 ms on desktop, which is the emulated latency. A real TTFB adds the round trips of DNS, TCP and TLS and the server's own time. Those belong to whoever hosts the page, not to the library. The library's part of the load starts after the HTML.
- **Applied throttling, at the values asked for.** Lighthouse's own mobile run *simulates* 150 ms and 1.6 Mbit/s. When Lighthouse *applies* throttling, it uses 562.5 ms and 1.47 Mbit/s to come closer to its simulation. These numbers use 150 ms and 1.6 Mbit/s applied, so they are more optimistic than PageSpeed Insights would be.
- **The host's processor is not controlled.** The 4× slowdown is relative to a Ryzen 9 9950X, which is far faster than a median phone. Lighthouse calibrates its slowdown with a benchmark index; this stage does not. Frequency scaling and other work on the host were not controlled. The numbers compare well **on the same machine, from one commit to the next**, not across machines.
- **Headless and without a GPU.** Painting uses software compositing. Paint and presentation times may differ from a headed browser with a GPU.
- **A cold load each time.** The browser is fresh, and the cache is disabled. A repeat visit with a warm HTTP cache and V8 code cache would be faster; it is not measured.
- **HTTP/1.1, gzip, one bundle per page.** There is no Brotli, no HTTP/2 and no code splitting. These choices belong to the host.
- **Few, scripted interactions.** INP here is the maximum over 7 to 9 interactions (5 keys, `/`, Escape, and Tab or a click where the page has them), not the 98th percentile of a real session. Event Timing reports nothing under 16 ms and rounds to 8 ms.
- **The TTI approximation leaves out Lighthouse's network-quiet condition.** It does not matter here: every page finishes loading in one round of requests.

## How to rerun

```sh
scripts/ci-local.sh install          # once: dependencies and the end-to-end image (network)
scripts/ci-local.sh perf             # offline: 5 runs per page and profile, about 5 min 30 s
scripts/ci-local.sh perf --runs 3 --pages demo,core --profiles mobile --json
```

The stage prints the two tables above as Markdown on its standard output. Its progress, one line per run, goes to the error output. `--json` adds every run's raw values. Compare a new result with this baseline on the same machine, and run the stage at least twice.
