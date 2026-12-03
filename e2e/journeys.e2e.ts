// SPDX-License-Identifier: CECILL-C
// The writing journeys of M6's first lot (M6-T1): the outer acceptance check of M6-T2 to M6-T7.
// Each journey is what a writer does with the keyboard alone in a host page (e2e/pages/journeys.ts)
// to reach one outcome, plus the host's own calls where a host, not the writer, acts. Each one
// counts the writer's keys and must stay within its budget, so that a later change that makes a
// journey longer fails here.
//
// A journey whose task is still in `PENDING` is an expected failure: it must fail, and for the
// one reason that core lacks the part it needs (the page's `missing()`), so that a journey cannot
// pass by accident before its task, nor fail for an unrelated reason unseen. The task that
// delivers the part removes its marker from `PENDING`; a marker left behind fails, since the
// journey then no longer fails as expected.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type AXNode,
  type CompositionStep,
  type Modifier,
  newPage,
  type Page,
  takeProblems,
} from '../scripts/lib/page.ts'
import {
  commit,
  doc,
  em,
  h,
  type Json,
  json,
  li,
  link,
  p,
  settle,
  strong,
  text,
  ul,
} from './support/editor.ts'

/** The tasks of M6's first lot whose journeys are expected to fail until they are done. */
const PENDING = new Set<string>([])

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('journeys.html')
})

type Result = {
  journey: string
  task: string
  keys: number | string
  budget: number
  status: string
}
const results: Result[] = []

afterAll(async () => {
  console.log(
    `\nWriting journeys (M6-T1): ${results.filter((result) => result.status === 'passed').length} of ${results.length} pass\n` +
      results
        .map(
          ({ journey, task, keys, budget, status }) =>
            `  ${journey.padEnd(4)} ${task.padEnd(8)} keys ${String(keys).padStart(3)} / ${String(budget).padStart(3)}  ${status}`,
        )
        .join('\n'),
  )
  await page?.close()
})

/** The writer's keys: each key press, each typed character, each input-method step and commit. */
type Keys = {
  count: number
  type(text: string): Promise<void>
  press(key: string, modifiers?: readonly Modifier[]): Promise<void>
  compose(steps: readonly CompositionStep[], committed?: string): Promise<void>
  paste(data: { readonly html?: string; readonly text?: string }): Promise<void>
}
function keysOf(target: Page): Keys {
  const keys: Keys = {
    count: 0,
    async type(value) {
      keys.count += [...value].length
      await target.type(value)
    },
    async press(key, modifiers) {
      keys.count++
      await target.press(key, modifiers)
    },
    async compose(steps, committed) {
      keys.count += steps.length + (committed === undefined ? 0 : 1)
      await target.compose(steps, committed)
    },
    async paste(data) {
      keys.count++
      await target.paste(data)
    },
  }
  return keys
}

/** Fails, naming it, when core lacks a part of M6's first lot that the journey needs. */
async function need(...parts: string[]): Promise<void> {
  const missing = await page.evaluate<string[]>('e2e.missing()')
  const absent = parts.filter((part) => missing.includes(part))
  if (absent.length > 0) throw new Error(`M6 lot 1 is missing: ${absent.join(', ')}`)
}

type Setup = {
  content?: Json
  editable?: boolean
  placeholder?: string
  keymap?: Record<string, unknown>
}
/** Recreates the editor with a journey's options; the caret at `at` (the end of the text by default). */
async function mount(setup: Setup = {}, at?: number): Promise<void> {
  expect(await page.evaluate<string>(`e2e.mount(${JSON.stringify(setup)})`)).toBe('ok')
  if (setup.editable !== false) {
    await page.evaluate(`e2e.select(${at === undefined ? 'e2e.end()' : at})`)
  }
}

const role = (node: AXNode) => String(node.role?.value ?? '')
const property = (node: AXNode, key: string) =>
  node.properties?.find((candidate) => candidate.name === key)?.value?.value
/** The editable area in Chromium's accessibility tree. */
async function textbox(): Promise<AXNode> {
  const found = (await page.axTree()).filter((node) => !node.ignored && role(node) === 'textbox')
  expect(found).toHaveLength(1)
  return found[0] as AXNode
}
/** The placeholder among the sources of the textbox's accessible name, if any. */
const placeholderOf = (node: AXNode): unknown =>
  (
    (node.name as { sources?: { type: string; value?: { value?: unknown } }[] } | undefined)
      ?.sources ?? []
  ).find((source) => source.type === 'placeholder')?.value?.value

const focused = () => page.evaluate<string>('e2e.focused()')
const changes = () => page.evaluate<number>('e2e.changes.count')
/** The hint the writer sees: the decorated paragraph's text, drawn by the stylesheet, or null. */
const shown = () =>
  page.evaluate<string | null>(`(() => {
    const hint = e2e.view.dom.querySelector('[data-placeholder]')
    const drawn = hint && getComputedStyle(hint, '::before').content
    return drawn && drawn !== 'none' ? JSON.parse(drawn) : null
  })()`)

/**
 * Chromium reports a violation of the page's Content-Security-Policy each time markup holding an
 * inline handler or style is parsed, even in an inert document where nothing runs or loads
 * (measured on 2026-12-02 for paste, and on 2026-12-03 for `DOMParser`, `createHTMLDocument` and
 * `template`): those reports, and only those, are expected after an HTML import.
 */
const INERT_PARSE =
  /^Content-Security-Policy: (script-src-attr|style-src-attr|style-src-elem) refused inline$/
async function takeInertParseReports(): Promise<void> {
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))')
  await settle(page)
  expect(takeProblems().filter((problem) => !INERT_PARSE.test(problem))).toEqual([])
}

const HOSTILE = [
  '<h1 onclick="window.pwn = 1">Brouillon</h1>',
  '<p>Texte <a href="javascript:window.pwn = 2">piège</a> <a href="https://example.org/ok">lien</a>',
  '<img src="https://example.org/x.png" onerror="window.pwn = 3"></p>',
  '<iframe src="https://example.org/frame" srcdoc="<script>window.pwn = 4</script>"></iframe>',
  '<style>p { background: url(https://example.org/b.png) }</style><script>window.pwn = 5</script>',
  '<template><p>template</p></template><noscript><p>noscript</p></noscript>',
  '<object data="https://example.org/o"><p>fallback</p></object><svg onload="window.pwn = 6"></svg>',
  '<link rel="stylesheet" href="https://example.org/s.css"><video poster="https://example.org/p.png"></video>',
].join('')

type Journey = {
  readonly id: string
  /** The task whose part the journey needs; `M6-T1` for the control journey. */
  readonly task: string
  readonly title: string
  /** The most keys the journey may take. */
  readonly budget: number
  readonly run: (keys: Keys) => Promise<void>
}

const JOURNEYS: readonly Journey[] = [
  {
    id: 'J0',
    task: 'M6-T1',
    title: 'control: write a short article with a heading, bold text and a list',
    budget: 41,
    async run(keys) {
      await mount()
      await keys.type('# Le titre')
      await keys.press('Enter')
      await keys.type('Un paragraphe ')
      await keys.press('b', ['Control'])
      await keys.type('gras')
      await keys.press('b', ['Control'])
      await keys.press('Enter')
      await keys.type('- un')
      await keys.press('Enter')
      await keys.type('deux')
      expect(await json(page)).toEqual(
        doc(
          h(1, 'Le titre'),
          p('Un paragraphe ', text('gras', [strong])),
          ul(li(p('un')), li(p('deux'))),
        ),
      )
    },
  },
  {
    id: 'J1',
    task: 'M6-T2',
    title: 'read a published article: reach it by Tab, and nothing typed or pasted changes it',
    budget: 6,
    async run(keys) {
      await need('setEditable')
      const published = doc(h(1, 'Titre'), p('Texte publié.'))
      await mount({ content: published, editable: false })
      expect(property(await textbox(), 'readonly')).toBe(true)
      await page.evaluate("e2e.focus('before')")
      await keys.press('Tab')
      expect(await focused()).toBe('editor')
      await keys.type('x')
      await keys.press('Backspace')
      await keys.press('Enter')
      await keys.press('b', ['Control'])
      await keys.paste({ text: 'collé', html: '<p>collé</p>' })
      await settle(page)
      expect(await json(page)).toEqual(published)
      expect(await changes()).toBe(0)
      expect(await focused()).toBe('editor')
    },
  },
  {
    id: 'J2',
    task: 'M6-T2',
    title: 'the host locks the article while the writer is in it, then unlocks it',
    budget: 14,
    async run(keys) {
      await need('setEditable')
      await mount({ content: doc(p('Brouillon')) })
      await keys.type(' fini')
      await keys.press('Tab')
      expect(await focused()).toBe('lock')
      await keys.press(' ')
      await page.waitFor("document.getElementById('lock').getAttribute('aria-pressed') === 'true'")
      expect(await page.evaluate('e2e.view.dom.getAttribute("aria-readonly")')).toBe('true')
      await keys.press('Tab', ['Shift'])
      expect(await focused()).toBe('editor')
      await keys.type('x')
      expect(await json(page)).toEqual(doc(p('Brouillon fini')))
      await keys.press('Tab')
      await keys.press(' ')
      await page.waitFor("document.getElementById('lock').getAttribute('aria-pressed') === 'false'")
      expect(await page.evaluate('e2e.view.dom.hasAttribute("aria-readonly")')).toBe(false)
      await keys.press('Tab', ['Shift'])
      await keys.press('End')
      await keys.type('!')
      expect(await json(page)).toEqual(doc(p('Brouillon fini!')))
    },
  },
  {
    id: 'J3',
    task: 'M6-T2',
    title: 'a lock the host asks for during a composition waits for its end',
    budget: 2,
    async run(keys) {
      await need('setEditable')
      await mount({ content: doc(p('Caf')) })
      await keys.compose(['´'])
      expect(await page.evaluate('e2e.editor.setEditable(false)')).toBe('queued')
      expect(await page.evaluate('e2e.view.editable')).toBe(true)
      keys.count++
      await commit(page, 'é')
      expect(await json(page)).toEqual(doc(p('Café')))
      expect(await page.evaluate('e2e.view.editable')).toBe(false)
      expect(property(await textbox(), 'readonly')).toBe(true)
    },
  },
  {
    id: 'J4',
    task: 'M6-T3',
    title: 'start an empty article: the hint shows, leaves while typing or composing, and returns',
    budget: 5,
    async run(keys) {
      await need('placeholder')
      const hint = 'Écrivez votre article…'
      await mount({ placeholder: hint })
      expect(await shown()).toBe(hint)
      expect(await page.evaluate('e2e.view.dom.getAttribute("aria-placeholder")')).toBe(hint)
      expect(placeholderOf(await textbox())).toBe(hint)
      await keys.type('B')
      expect(await shown()).toBe(null)
      expect(await page.evaluate('e2e.view.dom.hasAttribute("aria-placeholder")')).toBe(false)
      await keys.press('Backspace')
      expect(await shown()).toBe(hint)
      // No flicker: the hint never shows while a composition is open, even when its text is
      // emptied before the commit.
      await page.evaluate(`(() => {
        window.flicker = 0
        const check = () => {
          const hint = e2e.view.dom.querySelector('[data-placeholder]')
          if (e2e.view.composing && hint && getComputedStyle(hint, '::before').content !== 'none') window.flicker++
        }
        new MutationObserver(check).observe(e2e.view.dom, { subtree: true, attributes: true, childList: true, characterData: true })
        for (const type of ['compositionstart', 'compositionupdate']) e2e.view.dom.addEventListener(type, () => queueMicrotask(check))
      })()`)
      await keys.compose(['e', ''])
      expect(await page.evaluate('window.flicker')).toBe(0)
      keys.count++
      await commit(page, 'é')
      expect(await page.evaluate('window.flicker')).toBe(0)
      expect(await json(page)).toEqual(doc(p('é')))
      expect(await shown()).toBe(null)
    },
  },
  {
    id: 'J5',
    task: 'M6-T4',
    title: 'watch the length of an article in French and Japanese, with an emoji',
    budget: 25,
    async run(keys) {
      await need('countText')
      await mount()
      expect(await page.evaluate("document.getElementById('counts').textContent")).toBe(
        '0 words, 0 characters',
      )
      // A no-break space before "!", as French typography wants.
      await keys.type('L’été à Paris 🎉\u00a0!')
      await keys.press('Enter')
      await keys.compose(
        ['n', 'に', 'にほ', 'にほん', 'にほんご', 'にほんごをかく'],
        '日本語を書く',
      )
      await page.waitFor('!e2e.view.composing')
      await settle(page)
      expect(await page.evaluate("document.getElementById('counts').textContent")).toBe(
        '9 words, 23 characters',
      )
    },
  },
  {
    id: 'J6',
    task: 'M6-T5',
    title: 'jump to a section from the outline, hear where the caret is, and write there',
    budget: 9,
    async run(keys) {
      await need('outline', 'focusHeading')
      const sections = [h(1, 'Intro'), p('a'), h(2, 'Méthode'), p('b'), h(2, 'Résultats'), p('c')]
      await mount({ content: doc(...sections) })
      await keys.press('Tab')
      expect(await focused()).toBe('lock')
      await keys.press('Tab')
      await keys.press('Tab')
      await keys.press('Tab')
      expect(await page.evaluate('document.activeElement.textContent')).toBe('Résultats')
      await keys.press('Enter')
      expect(await focused()).toBe('editor')
      await page.waitFor("e2e.announced.at(-1) === 'Heading 2: Résultats'")
      await keys.type('Les ')
      expect(await json(page)).toEqual(
        doc(h(1, 'Intro'), p('a'), h(2, 'Méthode'), p('b'), h(2, 'Les Résultats'), p('c')),
      )
    },
  },
  {
    id: 'J7',
    task: 'M6-T5',
    title: 'the outline follows the writing: a heading typed with "## " joins it',
    budget: 9,
    async run(keys) {
      await need('outline')
      await mount({ content: doc(h(1, 'Intro'), p('Texte')) })
      await keys.press('Enter')
      await keys.type('## Suite')
      expect(
        await page.evaluate(
          "[...document.querySelectorAll('#outline button')].map((b) => b.dataset.level + ' ' + b.textContent)",
        ),
      ).toEqual(['1 Intro', '2 Suite'])
    },
  },
  {
    id: 'J8',
    task: 'M6-T6',
    title:
      'import an HTML draft: its traps are dropped, nothing loads or runs, and writing goes on',
    budget: 6,
    async run(keys) {
      await need('parseHTML')
      await mount()
      const expected = doc(
        h(1, 'Brouillon'),
        p('Texte piège ', text('lien', [link('https://example.org/ok')])),
      )
      expect(await page.evaluate(`e2e.importHTML(${JSON.stringify(HOSTILE)})`)).toEqual(expected)
      await takeInertParseReports()
      expect(await page.evaluate('window.pwn ?? null')).toBe(null)
      await page.evaluate('e2e.select(e2e.end())')
      await keys.type(' suite')
      expect(await json(page)).toEqual(
        doc(
          h(1, 'Brouillon'),
          p('Texte piège ', text('lien', [link('https://example.org/ok')]), ' suite'),
        ),
      )
      await takeInertParseReports()
    },
  },
  {
    id: 'J9',
    task: 'M6-T7',
    title: "use the newsroom's own keys: a remapped key, a key with arguments, a disabled key",
    budget: 21,
    async run(keys) {
      await need('keymap')
      await mount({
        keymap: { 'Mod-u': 'toggleEm', 'Mod-Shift-h': ['setHeading', 2], 'Mod-i': false },
      })
      await keys.type('Titre')
      await keys.press('H', ['Control', 'Shift'])
      await keys.press('Enter')
      await keys.type('Mot ')
      await keys.press('u', ['Control'])
      await keys.type('penché')
      await keys.press('u', ['Control'])
      await keys.press('i', ['Control'])
      await keys.type('x')
      expect(await json(page)).toEqual(doc(h(2, 'Titre'), p('Mot ', text('penché', [em]), 'x')))
    },
  },
  {
    id: 'J10',
    task: 'M6-T7',
    title: 'a remapped key pressed during a composition is left to the input method',
    budget: 5,
    async run(keys) {
      await need('keymap')
      await mount({ content: doc(p('Caf')), keymap: { 'Mod-u': 'toggleEm' } })
      await keys.compose(['´', { key: 'u', keyCode: 229, modifiers: ['Control'] }])
      keys.count++
      await commit(page, 'é')
      expect(await json(page)).toEqual(doc(p('Café')))
      await keys.press('u', ['Control'])
      await keys.type('s')
      expect(await json(page)).toEqual(doc(p('Café', text('s', [em]))))
    },
  },
]

describe('M6-T1: writing journeys, keyboard only', () => {
  for (const journey of JOURNEYS) {
    const pending = PENDING.has(journey.task)
    const label = `${journey.id} (${journey.task}): ${journey.title}${pending ? ' [expected to fail until its task is done]' : ''}`
    it(label, async () => {
      const keys = keysOf(page)
      const result = { journey: journey.id, task: journey.task, budget: journey.budget }
      if (pending) {
        await expect(journey.run(keys)).rejects.toThrow(/^M6 lot 1 is missing: /)
        results.push({ ...result, keys: '-', status: 'expected failure (missing part)' })
        return
      }
      try {
        await journey.run(keys)
      } catch (error) {
        results.push({ ...result, keys: keys.count, status: 'FAILED' })
        throw error
      }
      const within = keys.count <= journey.budget
      results.push({ ...result, keys: keys.count, status: within ? 'passed' : 'OVER BUDGET' })
      expect(keys.count).toBeLessThanOrEqual(journey.budget)
    })
  }
})
