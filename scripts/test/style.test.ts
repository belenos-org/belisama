// SPDX-License-Identifier: CECILL-C
// FR-Y1: core's stylesheet, read statically. It holds ProseMirror's required rules inside
// `@layer belisama`, wraps long words, sets no width above 320 CSS pixels and no width
// breakpoint, sizes targets from one custom property (44px), and is listed in `sideEffects`.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkPackageStyles, checkStylesheet } from '../lib/style.ts'

const read = (path: string) => readFileSync(path, 'utf8')
const store = 'node_modules/.bun'
const REQUIRED = [
  read(`${store}/prosemirror-view@1.44.0/node_modules/prosemirror-view/style/prosemirror.css`),
  read(
    `${store}/prosemirror-gapcursor@1.4.1/node_modules/prosemirror-gapcursor/style/gapcursor.css`,
  ),
]
const STYLESHEET = read('packages/core/src/style.css')
const MANIFEST = JSON.parse(read('packages/core/package.json')) as Record<string, unknown>

/** A small stylesheet that passes, to plant one violation at a time. */
const VALID = `/* SPDX-License-Identifier: CECILL-C */
@layer belisama {
  :root { --belisama-target-size: 44px; }
  .ProseMirror { position: relative; }
  .belisama-editor { overflow-wrap: anywhere; }
  .belisama-menu-option { min-height: var(--belisama-target-size); }
}
`
const REQUIRED_SMALL = ['.ProseMirror { position: relative; }']
/** The semantic tokens of the theming contract (packages/core/README.md, "Theming"). */
const THEME_TOKENS = [
  '--belisama-color-text',
  '--belisama-color-muted',
  '--belisama-color-surface',
  '--belisama-color-raised',
  '--belisama-color-border',
  '--belisama-color-accent',
  '--belisama-color-on-accent',
  '--belisama-color-focus',
  '--belisama-color-selection',
  '--belisama-radius',
  '--belisama-space',
  '--belisama-shadow',
  '--belisama-target-size',
]

describe('FR-Y1: the stylesheet', () => {
  it('FR-Y1: core stylesheet passes: required rules, wrapping, widths, target size, one layer', () => {
    expect(checkStylesheet(STYLESHEET, REQUIRED)).toEqual([])
  })

  it('FR-Y1: core is listed with its stylesheet in sideEffects and exports', () => {
    expect(checkPackageStyles(MANIFEST)).toEqual([])
  })

  it('FR-Y1: every theming token of core is declared on :root with a plain value', () => {
    for (const token of THEME_TOKENS) {
      expect(STYLESHEET, token).toMatch(new RegExp(`:root[^}]*${token}:`))
    }
  })

  it('accepts the small valid stylesheet', () => {
    expect(checkStylesheet(VALID, REQUIRED_SMALL)).toEqual([])
  })

  const planted: Array<[string, string, string]> = [
    ['a missing required rule', VALID.replace('position: relative;', ''), 'required'],
    ['a rule outside the layer', `${VALID}.x { color: red; }`, '@layer belisama'],
    ['no layer at all', VALID.replace('@layer belisama {', '').replace(/}\s*$/, ''), '@layer'],
    ['no long-word wrapping', VALID.replace('overflow-wrap: anywhere;', ''), 'overflow-wrap'],
    [
      'a width above 320px',
      VALID.replace('position: relative;', 'position: relative; width: 640px;'),
      'width',
    ],
    [
      'a minimum width in rem',
      VALID.replace('position: relative;', 'position: relative; min-width: 30rem;'),
      'width',
    ],
    [
      'a width breakpoint',
      VALID.replace(':root', '@media (min-width: 600px) { .y { color: red } } :root'),
      'breakpoint',
    ],
    [
      'a container width query',
      VALID.replace(':root', '@container (width > 30em) { .y { color: red } } :root'),
      'breakpoint',
    ],
    ['another target size', VALID.replace('44px', '32px'), 'target-size'],
    ['no target size', VALID.replace(':root { --belisama-target-size: 44px; }', ''), 'target-size'],
    ['a fixed minimum height', VALID.replace('var(--belisama-target-size)', '30px'), 'min-height'],
    ...['400px !important', '400PX', '300pt', '30cm', '50ch', 'calc(400px)', 'max(400px, 1px)'].map(
      (value): [string, string, string] => [
        `a width of ${value}`,
        VALID.replace('position: relative;', `position: relative; min-width: ${value};`),
        'width',
      ],
    ),
    [
      'a breakpoint nested in a rule',
      VALID.replace(':root', '.x { @media (min-width: 40rem) { color: red } } :root'),
      'breakpoint',
    ],
    ['an @import after the layer', `${VALID}@import url(x.css);`, '@layer belisama'],
    ['a layer statement after the layer', `${VALID}@layer other;`, '@layer belisama'],
    ['an @import inside the layer', VALID.replace(':root', '@import url(x.css); :root'), '@import'],
    [
      'a token defined from another token',
      VALID.replace(
        '--belisama-target-size: 44px;',
        '--belisama-target-size: 44px; --belisama-a: var(--belisama-b);',
      ),
      'resolved where it is declared',
    ],
    [
      'a token used without a default and never declared',
      VALID.replace(
        'position: relative;',
        'position: relative; color: var(--belisama-color-nowhere);',
      ),
      'never declared',
    ],
  ]
  for (const [name, css, expected] of planted) {
    it(`reports ${name}`, () => {
      const violations = checkStylesheet(css, REQUIRED_SMALL)
      expect(violations.join('\n')).toContain(expected)
    })
  }

  it('reports a manifest without the stylesheet in sideEffects or exports', () => {
    expect(checkPackageStyles({ sideEffects: false, exports: {} }).join('\n')).toMatch(
      /sideEffects[\s\S]*style\.css/,
    )
  })
})
