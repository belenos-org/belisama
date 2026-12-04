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
  '--belisama-color-block-selected',
  '--belisama-color-inserted',
  '--belisama-color-inserted-surface',
  '--belisama-color-deleted',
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

  it('FR-D1: interim dictated text reads a component token from a semantic one, and not by colour alone', () => {
    const rule =
      /\n\s*\.belisama-dictation-interim \{([^}]*)\}/.exec(STYLESHEET)?.[1]?.replace(/\s+/g, ' ') ??
      ''
    expect(rule).toContain(
      'color: var(--belisama-dictation-interim-color, var(--belisama-color-muted));',
    )
    expect(rule).toContain('text-decoration: underline dotted;')
  })

  it('M6-T12-1: block mode’s block has an outline from a component token over a semantic one', () => {
    const rule =
      /\n\s*\.belisama-editor \.belisama-block-selected \{([^}]*)\}/
        .exec(STYLESHEET)?.[1]
        ?.replace(/\s+/g, ' ') ?? ''
    expect(rule).toContain(
      'outline: 2px solid var(--belisama-block-selected-outline, var(--belisama-color-block-selected));',
    )
  })

  it('M6-T19-4: the handle’s block has a dashed outline from a token, apart from block mode’s, kept in forced colours', () => {
    const rule =
      /\n\s*\.belisama-editor \.belisama-block-targeted \{([^}]*)\}/
        .exec(STYLESHEET)?.[1]
        ?.replace(/\s+/g, ' ') ?? ''
    expect(rule).toContain(
      'outline: 2px dashed var(--belisama-block-targeted-outline, var(--belisama-color-accent));',
    )
    // Block mode's solid outline comes later, so that it wins on a block that has both.
    expect(STYLESHEET.indexOf('.belisama-block-targeted {')).toBeLessThan(
      STYLESHEET.indexOf('.belisama-block-selected {'),
    )
    const forced = /@media \(forced-colors: active\) \{([\s\S]*?)\n {2}\}/g
    expect([...STYLESHEET.matchAll(forced)].map((match) => match[1]).join('')).toMatch(
      /\.belisama-block-targeted \{\s*outline-color: Highlight;/,
    )
  })

  it('M6-T19-4: the outline’s colour is at least 3:1 on the surface, light and dark', () => {
    const pair = (token: string) =>
      new RegExp(`${token}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`)
        .exec(STYLESHEET)
        ?.slice(1) ?? []
    const luminance = (hex: string) => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
        const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: string, b: string) => {
      const [x = 0, y = 0] = [luminance(a), luminance(b)].sort((m, n) => n - m)
      return (x + 0.05) / (y + 0.05)
    }
    const accent = pair('--belisama-color-accent')
    const surface = pair('--belisama-color-surface')
    expect(accent).toHaveLength(2)
    expect(surface).toHaveLength(2)
    for (const scheme of [0, 1]) {
      expect(ratio(accent[scheme] as string, surface[scheme] as string)).toBeGreaterThanOrEqual(3)
    }
  })

  it('FR-SU23: suggestions read component tokens from semantic ones, and not by colour alone', () => {
    const rule = (selector: string) =>
      (
        new RegExp(`\\n\\s*${selector.replace(/[.-]/g, '\\$&')}[^{}]*\\{([^}]*)\\}`).exec(
          STYLESHEET,
        )?.[1] ?? ''
      )
        .replace(/\s+/g, ' ')
        .replace(/\( /g, '(')
        .replace(/ \)/g, ')')
    const deleted = rule('.belisama-suggestion-deleted')
    expect(deleted).toContain('text-decoration-line: line-through;')
    expect(deleted).toContain(
      'color: var(--belisama-suggestion-deleted-color, var(--belisama-color-deleted));',
    )
    for (const selector of [
      '.belisama-suggestion-inserted',
      '.belisama-suggestion-inserted-block',
    ]) {
      const inserted = rule(selector)
      expect(inserted, selector).toContain(
        'background: var(--belisama-suggestion-inserted-background, var(--belisama-color-inserted-surface));',
      )
      expect(inserted, selector).toMatch(
        /border-bottom: \S+ solid var\(--belisama-suggestion-inserted-border, var\(--belisama-color-inserted\)\);/,
      )
    }
    expect(rule('.belisama-suggestion-stale')).toMatch(/dashed/)
    const forced = /@media \(forced-colors: active\) \{([\s\S]*?)\n {2}\}/g
    expect([...STYLESHEET.matchAll(forced)].map((match) => match[1]).join('')).toContain(
      '.belisama-suggestion-inserted',
    )
  })

  it('FR-Y1: each light-dark() colour keeps its light value where light-dark() is unsupported', () => {
    const fallback =
      /@supports not \(color: light-dark\(#000, #fff\)\) \{\s*:root \{([^}]*)\}/.exec(
        STYLESHEET,
      )?.[1]
    const colours = [...STYLESHEET.matchAll(/(--belisama-[\w-]+): light-dark\((#[0-9a-f]+),/g)]
    expect(colours.length).toBeGreaterThan(0)
    for (const [, token, light] of colours) expect(fallback).toContain(`${token}: ${light};`)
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
    // Judge of 28541c4..abbbbff (F1): bypasses of the first version of the check.
    [
      'a width read from a wide token',
      VALID.replace(
        '--belisama-target-size: 44px;',
        '--belisama-target-size: 44px; --belisama-w: 999px;',
      ).replace('position: relative;', 'position: relative; width: var(--belisama-w);'),
      'width',
    ],
    ...[
      'min-width: 120%',
      'flex-basis: 640px',
      'flex: 0 0 640px',
      'grid-template-columns: 640px 1fr',
      'column-width: 640px',
      'margin-left: 640px',
      'padding-inline: 400px',
      'left: 400px',
      'MIN-WIDTH: 640px',
      'margin: 0 calc(20 * 20rem)',
    ].map((declaration): [string, string, string] => [
      `the horizontal size ${declaration}`,
      VALID.replace('position: relative;', `position: relative; ${declaration};`),
      'may exceed',
    ]),
    ...['MIN-HEIGHT: 30px', 'min-block-size: 20px'].map((declaration): [string, string, string] => [
      `the fixed minimum ${declaration}`,
      VALID.replace('min-height: var(--belisama-target-size);', `${declaration};`),
      'must be var(--belisama-target-size)',
    ]),
    ...['height: 30px', 'max-height: 20px', 'block-size: 1.5rem'].map(
      (declaration): [string, string, string] => [
        `a control smaller than its target: ${declaration}`,
        VALID.replace(
          'min-height: var(--belisama-target-size);',
          `min-height: var(--belisama-target-size); ${declaration};`,
        ),
        'below the target size',
      ],
    ),
    [
      'a token defined from another, in capitals',
      VALID.replace(
        '--belisama-target-size: 44px;',
        '--belisama-target-size: 44px; --belisama-a: VAR(--belisama-b);',
      ),
      'resolved where it is declared',
    ],
    [
      'a token in capitals used without a default and never declared',
      VALID.replace('position: relative;', 'position: relative; color: var(--belisama-Nope);'),
      'never declared',
    ],
    [
      'a component token falling back to a plain value',
      VALID.replace(
        'position: relative;',
        'position: relative; color: var(--belisama-menu-color, red);',
      ),
      'falls back',
    ],
    [
      'an aspect-ratio query',
      VALID.replace(':root', '@media (min-aspect-ratio: 16/9) { .y { color: red } } :root'),
      'breakpoint',
    ],
    [
      'a remote resource',
      VALID.replace(
        'position: relative;',
        'position: relative; background: url(https://example.org/a.png);',
      ),
      'url()',
    ],
    [
      'a remote font',
      VALID.replace(
        ':root',
        '@font-face { font-family: x; src: url("//example.org/x.woff2"); } :root',
      ),
      'url()',
    ],
  ]
  it('reads braces inside strings as text', () => {
    const css = VALID.replace('position: relative;', 'position: relative; content: "}";')
    expect(checkStylesheet(css, REQUIRED_SMALL)).toEqual([])
  })
  it('accepts horizontal sizes within the limits, from declared tokens and functions', () => {
    const css = VALID.replace(
      'position: relative;',
      'position: relative; width: 100%; left: -32px; margin: 0 auto; padding: var(--belisama-target-size) calc(var(--belisama-target-size) * 3); max-width: min(20rem, calc(100vw - 1rem)); flex: 1 1 0;',
    )
    expect(checkStylesheet(css, REQUIRED_SMALL)).toEqual([])
  })
  for (const [name, css, expected] of planted) {
    it(`reports ${name}`, () => {
      const violations = checkStylesheet(css, REQUIRED_SMALL)
      expect(violations.join('\n')).toContain(expected)
    })
  }

  it("FR-B1, FR-B4: blocks lists its stylesheet, which passes on top of core's", () => {
    const manifest = JSON.parse(read('packages/blocks/package.json')) as Record<string, unknown>
    expect(checkPackageStyles(manifest)).toEqual([])
    expect(
      checkStylesheet(read('packages/blocks/src/style.css'), [], { base: STYLESHEET }),
    ).toEqual([])
  })

  describe("FR-B4: a package's stylesheet on top of core's", () => {
    const BLOCKS = `@layer belisama {
  .belisama-figure img { max-width: 100%; height: auto; }
  .belisama-figure-field { min-height: var(--belisama-target-size); padding: var(--belisama-space); }
  .belisama-figure-field input { color: var(--belisama-figure-color, var(--belisama-color-text)); }
}`
    const options = { base: STYLESHEET }
    it('FR-B4: accepts a sheet that reads core tokens without ProseMirror rules or wrapping', () => {
      expect(checkStylesheet(BLOCKS, [], options)).toEqual([])
    })
    it('FR-B4: refuses a sheet that declares a core token, or reads a token nobody declares', () => {
      const declaring = BLOCKS.replace(
        '.belisama-figure img {',
        ':root { --belisama-target-size: 30px; } .belisama-figure img {',
      )
      expect(checkStylesheet(declaring, [], options).join('\n')).toContain(
        'core declares --belisama-target-size',
      )
      const unknown = BLOCKS.replace('var(--belisama-space)', 'var(--belisama-nowhere)')
      expect(checkStylesheet(unknown, [], options).join('\n')).toContain(
        '--belisama-nowhere is used without a default and never declared',
      )
    })
    it("FR-B4: a token core declares may fall back to core's own value, and to no other", () => {
      const at = (fallback: string) =>
        BLOCKS.replace(
          '.belisama-figure img {',
          `.belisama-code { white-space: var(--belisama-code-wrap, ${fallback}); } .belisama-figure img {`,
        )
      expect(checkStylesheet(at('pre-wrap'), [], options)).toEqual([])
      expect(checkStylesheet(at('pre'), [], options).join('\n')).toContain(
        '--belisama-code-wrap falls back to a plain value',
      )
    })
    it('FR-B4: still applies the width, breakpoint, layer and target rules', () => {
      for (const [css, expected] of [
        [BLOCKS.replace('max-width: 100%', 'width: 640px'), 'may exceed'],
        [`${BLOCKS}.x { color: red; }`, '@layer belisama'],
        [BLOCKS.replace('var(--belisama-target-size)', '30px'), 'min-height'],
      ]) {
        expect(checkStylesheet(css as string, [], options).join('\n')).toContain(expected)
      }
    })
  })

  it('reports a manifest without the stylesheet in sideEffects or exports', () => {
    expect(checkPackageStyles({ sideEffects: false, exports: {} }).join('\n')).toMatch(
      /sideEffects[\s\S]*style\.css/,
    )
  })
})
