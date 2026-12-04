// SPDX-License-Identifier: CECILL-C
// The demo's JSON, Markdown and HTML panels (beads belisama-i43, option 1 of
// docs/reports/performance.md, "Attribution"). Building them on every transaction cost about
// 35 ms per key on the slow mobile profile, so a panel is built only while it is open, and while
// the document changes an open panel is refreshed once the changes pause. Opening a panel, or
// leaving the editor, refreshes the open panels at once (`flush`). The schedule is injected, so
// that the tests need no clock. Since 2026-12-04 (option A of the maintainer), a panel's content
// may come later: the Markdown panel loads its module on demand, so its first build gives a
// promise; the panel shows its loading state meanwhile, and its failure if the module cannot load.

/** Runs `run` after `delay` ms; the result cancels it. */
export type Schedule = (run: () => void, delay: number) => () => void

/** One panel, as the controller sees it. */
export type OutputView = {
  readonly name: string
  /** Whether the panel shows its content now (an open `<details>`). */
  readonly open: boolean
  /** Its content no longer matches the document (the page sets `aria-busy`). */
  stale(): void
  /** Shows the content built for the current document. */
  show(text: string): void
  /** Its content is on its way (a module loads); `show` or `failed` follows. */
  loading(): void
  /** Its content could not be built (the module did not load); the next flush tries again. */
  failed(): void
}

export type Outputs = {
  /** The document changed: the panels are stale; the open ones refresh after a pause. */
  changed(): void
  /** Builds the open, stale panels now, and cancels the pending refresh. */
  flush(): void
}

/** The pause, in ms, after which an open panel follows the typing. */
export const PAUSE = 300

const timer: Schedule = (run, delay) => {
  const id = setTimeout(run, delay)
  return () => clearTimeout(id)
}

export function outputs(
  views: readonly OutputView[],
  render: (name: string) => string | Promise<string>,
  { schedule = timer, pause = PAUSE }: { schedule?: Schedule; pause?: number } = {},
): Outputs {
  const fresh = new Set<OutputView>()
  let cancel: (() => void) | undefined
  for (const view of views) view.stale()
  const flush = () => {
    cancel?.()
    cancel = undefined
    for (const view of views) {
      if (!view.open || fresh.has(view)) continue
      const content = render(view.name)
      fresh.add(view)
      if (typeof content === 'string') {
        view.show(content)
        continue
      }
      view.loading()
      content.then(
        // Built for the document of its time: once the document changed, the next flush builds it.
        (text) => {
          if (fresh.has(view)) view.show(text)
        },
        () => {
          fresh.delete(view)
          view.failed()
        },
      )
    }
  }
  const changed = () => {
    for (const view of fresh) view.stale()
    fresh.clear()
    if (!views.some((view) => view.open)) return
    cancel?.()
    cancel = schedule(flush, pause)
  }
  return { changed, flush }
}
