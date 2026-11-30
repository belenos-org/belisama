// SPDX-License-Identifier: CECILL-C
// JSON fixtures: one document per built-in node and mark, and the test block (FR-S1, FR-J1, FR-H1).
import type { NodeJSON } from '../../src/index.ts'
import { br, code, doc, em, h, hr, li, link, ol, p, quote, strong, text, ul } from './editing.ts'

/** One fixture per built-in node and mark, and the test block. */
export const FIXTURES: Record<string, NodeJSON> = {
  paragraph: doc(p('Plain text')),
  heading: doc(h(1, 'One'), h(2, 'Two'), h(3, 'Three')),
  blockquote: doc(quote(p('Quoted'), p('Twice'))),
  bullet_list: doc(ul(li(p('First')), li(p('Second'), ul(li(p('Nested')))))),
  ordered_list: doc(ol(li(p('One'))), { ...ol(li(p('Five'))), attrs: { order: 5 } }),
  horizontal_rule: doc(p('Above'), hr, p('Below')),
  hard_break: doc(p('Line', br, 'Next line')),
  strong: doc(p(text('Bold', strong))),
  em: doc(p(text('Emphasis', em))),
  code: doc(p(text('inline()', code))),
  link: doc(
    p(
      text('Site', link('https://example.org/', 'Example')),
      text('mail', link('mailto:a@example.org')),
    ),
  ),
  marks: doc(p(text('all', link('/relative'), em, strong, code))),
  test_block: doc(p('Before'), { type: 'test_block', attrs: { title: 'Kept', tone: 'loud' } }),
}
