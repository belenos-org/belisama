// SPDX-License-Identifier: CECILL-C
// Helpers of the end-to-end files that use the editor page (e2e/pages/editor.ts): documents as
// JSON, and the page's state read through `window.e2e`.
import type { Page } from '../../scripts/lib/page.ts'

export type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[] } & Record<
  string,
  unknown
>

export const text = (value: string, marks?: Json[]): Json =>
  marks ? { type: 'text', marks, text: value } : { type: 'text', text: value }
const inline = (content: (string | Json)[]) =>
  content.map((part) => (typeof part === 'string' ? text(part) : part))
const block = (type: string, content: (string | Json)[], attrs?: Record<string, unknown>): Json => {
  const node: Json = { type }
  if (attrs) node.attrs = attrs
  const parts = inline(content)
  if (parts.length > 0) node.content = parts
  return node
}

export const doc = (...content: Json[]): Json => ({ type: 'doc', content })
export const p = (...content: (string | Json)[]): Json => block('paragraph', content)
export const h = (level: number, ...content: (string | Json)[]): Json =>
  block('heading', content, { level })
export const ul = (...items: Json[]): Json => ({ type: 'bullet_list', content: items })
export const li = (...content: Json[]): Json => ({ type: 'list_item', content })
export const blockquote = (...content: Json[]): Json => ({ type: 'blockquote', content })
export const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
export const figure = (
  alt: string,
  caption: (string | Json)[] = [],
  attrs: Record<string, unknown> = {},
): Json => block('figure', caption, { src: PIXEL, alt, credit: '', width: 1, height: 1, ...attrs })
export const gallery = (...figures: Json[]): Json => ({ type: 'gallery', content: figures })
export const quote = (body: Json[], attribution: (string | Json)[] = [], cite = null): Json => ({
  type: 'quote',
  content: [
    { type: 'quote_body', attrs: { cite }, content: body },
    block('quote_attribution', attribution),
  ],
})
export const embed = (url: string, title = ''): Json => ({ type: 'embed', attrs: { url, title } })
export const strong: Json = { type: 'strong' }
export const em: Json = { type: 'em' }
export const code: Json = { type: 'code' }
export const link = (href: string): Json => ({ type: 'link', attrs: { href, title: null } })

/** The editor's document as JSON. */
export const json = (page: Page) => page.evaluate<Json>('e2e.editor.getJSON()')

/** Loads a document (a new, empty history) and puts the caret at `at`, or at the end of the text. */
export const load = (page: Page, document: Json, at?: number) =>
  page.evaluate(`e2e.load(${JSON.stringify(document)}${at === undefined ? '' : `, ${at}`})`)

/** The position just after the first occurrence of `value` in the document's text. */
export const posAfter = (page: Page, value: string) =>
  page.evaluate<number>(`e2e.after(${JSON.stringify(value)})`)

/**
 * Runs the tasks the page has scheduled so far (a task-ordering barrier, not a wait for time):
 * prosemirror-inputrules looks at the text after `compositionend` in a `setTimeout`, so a later
 * `setTimeout` of the page runs after it.
 */
export const settle = (page: Page) => page.evaluate('new Promise((done) => setTimeout(done, 0))')

/** Ends a composition, then waits until ProseMirror has read it. */
export async function commit(page: Page, committed: string): Promise<void> {
  await page.compose([], committed)
  await page.waitFor('!e2e.view.composing')
  await settle(page)
}
