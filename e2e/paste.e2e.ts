// SPDX-License-Identifier: CECILL-C
// The native paste (ADR 0007, section 5; the M4 criteria E2E-P1 to E2E-P3): the markup is written
// on the clipboard with the async Clipboard API, and Chromium's own paste command fires the paste
// event. Each test first checks that the event carried the markup it pastes, so that a browser
// that cleaned it on the way could not make the test pass.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { newPage, type Page, takeProblems } from '../scripts/lib/page.ts'
import {
  blockquote,
  doc,
  em,
  figure,
  h,
  type Json,
  json,
  li,
  link,
  load,
  p,
  posAfter,
  quote,
  settle,
  strong,
  text,
  ul,
} from './support/editor.ts'

let page: Page

beforeAll(async () => {
  page = await newPage()
  await page.open('editor.html')
})

afterAll(async () => {
  await page?.close()
})

/** Hostile markup: everything a paste must not bring in, around text that must stay. */
const HOSTILE = [
  '<p onclick="alert(1)"><b onmouseover="alert(2)">Bold</b> text<script>alert(3)</script>',
  '<style>p { color: red }</style><img src="x" onerror="alert(4)">',
  ' <a href="javascript:alert(5)">bad</a> <a href="https://example.org/ok" onclick="alert(6)">good</a></p>',
  '<iframe src="https://example.org/frame" srcdoc="<script>alert(7)</script>"></iframe>',
  '<object data="https://example.org/object"></object><embed src="https://example.org/embed">',
  '<p><a href="data:text/html,%3Cscript%3Ealert(8)%3C/script%3E">data</a>',
  ' <a href="vbscript:msgbox">vb</a> <svg onload="alert(9)"><a href="javascript:alert(10)">svg</a></svg></p>',
].join('')
const HOSTILE_TEXT = 'Bold text bad good\n\ndata vb svg'
/** What the hostile markup must carry when the paste event fires. */
const HOSTILE_PARTS = [
  '<script>',
  '<style>',
  '<iframe',
  '<object',
  '<embed',
  'onclick=',
  'onerror=',
  'onload=',
  'javascript:',
  'vbscript:',
  'data:text/html',
]

const good = text('good', [link('https://example.org/ok')])
const lineOne = [text('Bold', [strong]), ' text bad ', good] as const

/**
 * Chromium reports a violation of the page's Content-Security-Policy each time markup holding an
 * inline handler, style attribute or style element is parsed in the page, even in an inert
 * document where nothing runs or loads: the test's own clipboard write does it, and so does
 * ProseMirror's parse of the pasted HTML (measured on 2026-12-02). Those reports, and only those,
 * are expected here; any other problem (a request, another violation, an exception) still fails.
 */
const INERT_PARSE =
  /^Content-Security-Policy: (script-src-attr|style-src-attr|style-src-elem) refused inline$/
/**
 * The filter above lets the inline-policy reports of a paste through, so the editor's DOM itself
 * must be checked after every HTML paste: `paste` sets this, `expectClean` and
 * `expectNoOfficeTraces` clear it, and a test that pastes HTML without either fails.
 */
let domUnchecked = false
afterEach(() => {
  const unchecked = domUnchecked
  domUnchecked = false
  expect(unchecked, 'an HTML paste must be followed by expectClean or expectNoOfficeTraces').toBe(
    false,
  )
})
async function takeInertParseReports(): Promise<void> {
  // The violation events are dispatched in tasks of their own: let them run, and their reports
  // arrive, before taking them (a frame, then a task, then a round trip).
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))')
  await settle(page)
  expect(takeProblems().filter((problem) => !INERT_PARSE.test(problem))).toEqual([])
}

/**
 * Pastes natively, after checking that the paste event carried the markup's `parts` (Chromium
 * wraps the fragment in a document, makes addresses absolute and escapes attribute values, so
 * the parts are checked rather than the whole string).
 */
async function paste(html: string, plain: string, parts: readonly string[]): Promise<void> {
  const before = (await page.pasted()).length
  await page.paste({ html, text: plain })
  const event = (await page.pasted())[before]
  expect(event?.types).toEqual(expect.arrayContaining(['text/html', 'text/plain']))
  for (const part of parts) expect(event?.html).toContain(part)
  expect(event?.text).toBe(plain)
  await takeInertParseReports()
  domUnchecked = true
}

/** Neither the editor's DOM nor the JSON holds what a hostile paste could bring in. */
async function expectClean(): Promise<void> {
  const found = await page.evaluate<string[]>(`(() => {
    const root = e2e.view.dom
    const found = []
    for (const element of root.querySelectorAll('script, style, iframe, object, embed, frame, svg, math'))
      found.push('element ' + element.tagName)
    for (const element of root.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        if (/^on/i.test(name)) found.push('attribute ' + name)
        if (/^(href|src|cite|action|formaction|srcdoc|data)$/i.test(name) && /^\\s*(javascript|vbscript|data:text)/i.test(value))
          found.push(name + '=' + value)
      }
    }
    return found
  })()`)
  expect(found).toEqual([])
  const serialized = JSON.stringify(await json(page))
  for (const part of [
    'script',
    'style',
    'iframe',
    'object',
    'javascript:',
    'vbscript:',
    'data:text',
  ]) {
    expect(serialized).not.toContain(part)
  }
  expect(serialized).not.toMatch(/"on[a-z]+"/)
  domUnchecked = false
}

describe('E2E-P1: hostile HTML pasted natively', () => {
  it('E2E-P1: the native paste event carries the hostile markup as written', async () => {
    await load(page, doc(p('Start ')))
    await paste(HOSTILE, HOSTILE_TEXT, HOSTILE_PARTS)
    const event = (await page.pasted()).at(-1)
    for (const part of ['<script>alert(3)</script>', '<b onmouseover="alert(2)">Bold</b>']) {
      expect(event?.html).toContain(part)
    }
    await expectClean()
  })

  const cases: { name: string; start: Json; at: string; end: Json }[] = [
    {
      name: 'into a paragraph',
      start: doc(p('Start ')),
      at: 'Start ',
      end: doc(p('Start ', ...lineOne), p('data vb svg')),
    },
    {
      name: 'into a list item',
      start: doc(ul(li(p('Item ')))),
      at: 'Item ',
      // A list item holds a paragraph, then blocks: the second paragraph stays in the item.
      end: doc(ul(li(p('Item ', ...lineOne), p('data vb svg')))),
    },
    {
      name: "into a figure's caption",
      start: doc(figure('A cat', ['Tom '])),
      at: 'Tom ',
      end: doc(figure('A cat', ['Tom ', ...lineOne, ' data vb svg'])),
    },
    {
      name: "into a quote's body",
      start: doc(quote([p('Said ')], ['Ann'])),
      at: 'Said ',
      end: doc(quote([p('Said ', ...lineOne), p('data vb svg')], ['Ann'])),
    },
    {
      name: "into core's blockquote",
      start: doc(blockquote(p('Quoted '))),
      at: 'Quoted ',
      end: doc(blockquote(p('Quoted ', ...lineOne), p('data vb svg'))),
    },
  ]
  for (const { name, start, at, end } of cases) {
    it(`E2E-P1: ${name}, nothing hostile survives`, async () => {
      await load(page, start)
      await page.evaluate(`e2e.select(${await posAfter(page, at)})`)
      await paste(HOSTILE, HOSTILE_TEXT, HOSTILE_PARTS)
      expect(await json(page)).toEqual(end)
      await expectClean()
    })
  }
})

/** A word processor's clipboard HTML (Microsoft Word's format, written by hand from it). */
const WORD = [
  '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"',
  ' xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8">',
  '<style><!-- p.MsoNormal { margin: 0cm; font-family: "Calibri" } --></style></head>',
  '<body lang="FR" style="tab-interval:35.4pt"><!--StartFragment-->',
  '<h1 style="mso-margin-top-alt:auto"><span style="mso-fareast-font-family:Calibri">Titre</span><o:p></o:p></h1>',
  '<h2 class="MsoHeading2">Sous-titre<o:p></o:p></h2>',
  '<p class="MsoNormal"><b style="mso-bidi-font-weight:normal"><span lang="FR">gras</span></b>',
  '<span lang="FR"> et </span><i style="mso-bidi-font-style:normal"><span lang="FR">italique</span></i>',
  '<o:p></o:p></p><!--EndFragment--></body></html>',
].join('')
/** An online document editor's clipboard HTML (Google Docs' format, written by hand from it). */
const DOCS = [
  '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d">',
  '<ul style="margin-top:0;margin-bottom:0;padding-inline-start:48px;">',
  '<li dir="ltr" style="list-style-type:disc;font-size:11pt;" aria-level="1">',
  '<p dir="ltr" style="line-height:1.38;margin-top:0pt;" role="presentation">',
  '<span style="font-size:11pt;font-family:Arial,sans-serif;">Un</span></p></li>',
  '<li dir="ltr" style="list-style-type:disc;" aria-level="1"><p dir="ltr" role="presentation">',
  '<span style="font-size:11pt;">Deux</span></p></li></ul>',
  '<p dir="ltr" style="line-height:1.38;"><span style="font-size:11pt;">Voir </span>',
  '<a href="https://example.org/page" style="text-decoration:none;">',
  '<span style="color:#1155cc;text-decoration:underline;">la page</span></a></p></b>',
].join('')
const MARKDOWN_LOOKING = '# Not a heading\n- not a list\n**not bold** and _not em_'

/** No style, class or comment from the pasted markup reaches the editor's DOM. */
async function expectNoOfficeTraces(): Promise<void> {
  const traces = await page.evaluate<string[]>(`(() => {
    const root = e2e.view.dom
    const traces = []
    for (const element of root.querySelectorAll('[style], [class*="Mso"], [lang], [dir], [id^="docs-"]'))
      if (!element.closest('.belisama-figure-view, .belisama-live')) traces.push(element.outerHTML)
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT)
    while (walker.nextNode()) traces.push('comment ' + walker.currentNode.data)
    return traces
  })()`)
  expect(traces).toEqual([])
  domUnchecked = false
}

describe('E2E-P2: office-suite HTML and Markdown-looking text pasted natively', () => {
  it("E2E-P2: a word processor's headings, strong and emphasis survive; styles, classes and comments do not", async () => {
    await load(page, doc(p()))
    await paste(WORD, 'Titre\nSous-titre\ngras et italique', [
      'mso-',
      'class="MsoNormal"',
      '<!--StartFragment-->',
      '<o:p>',
      '<h1',
      '<b ',
      '<i ',
    ])
    expect(await json(page)).toEqual(
      doc(
        h(1, 'Titre'),
        h(2, 'Sous-titre'),
        p(text('gras', [strong]), ' et ', text('italique', [em])),
      ),
    )
    await expectNoOfficeTraces()
  })

  it("E2E-P2: an online editor's lists and links survive, and its normal-weight wrapper adds no strong", async () => {
    await load(page, doc(p()))
    await paste(DOCS, 'Un\nDeux\nVoir la page', [
      '<b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d">',
      'role="presentation"',
      '<ul ',
      '<a href="https://example.org/page"',
    ])
    expect(await json(page)).toEqual(
      doc(
        ul(li(p('Un')), li(p('Deux'))),
        p('Voir ', text('la page', [link('https://example.org/page')])),
      ),
    )
    await expectNoOfficeTraces()
  })

  it('E2E-P2: Markdown-looking plain text is inserted as text', async () => {
    await load(page, doc(p()))
    const before = (await page.pasted()).length
    await page.paste({ text: MARKDOWN_LOOKING })
    const event = (await page.pasted())[before]
    expect(event?.types).toEqual(['text/plain'])
    expect(event?.text).toBe(MARKDOWN_LOOKING)
    await takeInertParseReports()
    expect(await json(page)).toEqual(
      doc(p('# Not a heading'), p('- not a list'), p('**not bold** and _not em_')),
    )
  })
})

describe('E2E-P3: the origin guard', () => {
  it('E2E-P3: a planted page loading https://example.org/x.png breaks the rules, so its test would fail', async () => {
    const fromWorker = page.browser.waitForEvent('Fetch.requestPaused', {
      predicate: (params) =>
        (params.request as { url?: string }).url === 'https://example.org/x.png',
    })
    const fromImage = page.browser.waitForEvent('Runtime.bindingCalled', {
      predicate: (params) => String(params.payload).includes('https://example.org/x.png'),
    })
    await page.open('planted.html')
    await Promise.all([fromWorker, fromImage])
    // What the setup would have found after this test, and failed it for: taken here instead.
    expect(takeProblems().sort()).toEqual([
      'Content-Security-Policy: img-src refused https://example.org/x.png',
      'request to another origin: https://example.org/x.png',
    ])
    await page.open('editor.html')
  })
})
