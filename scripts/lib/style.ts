// SPDX-License-Identifier: CECILL-C
// FR-Y1 (M1 specification; ADR 0003, section 8): static checks of a package stylesheet. Pure
// functions, tested on planted fixtures and run on core's stylesheet.

type Rule = { context: string; selector: string; declarations: string[] }

const LIMIT = 320 // CSS pixels: reflow at 320 (WCAG 2.2, SC 1.4.10)
const TARGET = '--belisama-target-size'
const TARGET_PX = 44
const WIDTHS = new Set(['width', 'min-width', 'inline-size', 'min-inline-size'])
/** Other properties that move or size content horizontally: every length in them is bounded. */
const HORIZONTAL = new Set([
  'max-width',
  'max-inline-size',
  'flex',
  'flex-basis',
  'grid-template-columns',
  'grid-auto-columns',
  'column-width',
  'gap',
  'column-gap',
  'text-indent',
  'left',
  'right',
  'inset',
  'inset-inline',
  'inset-inline-start',
  'inset-inline-end',
  ...['margin', 'padding'].flatMap((box) =>
    ['', '-left', '-right', '-inline', '-inline-start', '-inline-end'].map((side) => box + side),
  ),
])
/** Minimum block sizes come from the target-size token (D-8). */
const MINIMUM_HEIGHTS = new Set(['min-height', 'min-block-size'])
/** Block sizes of a control may not go below the target size. */
const HEIGHTS = new Set(['height', 'block-size', 'max-height', 'max-block-size'])
/** Selectors of controls: menu options and buttons. */
const CONTROL = /option|button/i
const STRING = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y
const normalise = (text: string) => text.replace(/\s+/g, ' ').trim()
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Splits a stylesheet into rules; at-rule preludes become the rules' context. */
function parse(css: string, context = ''): Rule[] {
  const rules: Rule[] = []
  let depth = 0
  let start = 0
  let prelude = ''
  for (let i = 0; i < css.length; i++) {
    const char = css[i]
    if (char === '"' || char === "'") {
      i = endOfString(css, i)
    } else if (char === '{') {
      if (depth === 0) {
        prelude = normalise(css.slice(start, i))
        start = i + 1
      }
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0) {
        const body = css.slice(start, i)
        if (prelude.startsWith('@') || body.includes('{')) {
          rules.push(...parse(body, normalise(`${context} ${prelude}`)))
        } else {
          const declarations = body
            .split(';')
            .map(normalise)
            .filter((declaration) => declaration !== '')
            .map((declaration) => declaration.replace(/\s*:\s*/, ': '))
          // `[a=b]` and `[a="b"]` are the same selector; formatters add the quotes.
          const selectors = prelude.replace(/=\s*["']([^"']*)["']\s*\]/g, '=$1]').split(',')
          for (const selector of selectors.map(normalise)) {
            rules.push({ context, selector, declarations })
          }
        }
        start = i + 1
      }
    }
  }
  return rules
}

/** The index of the closing quote of the string that starts at `start`. */
function endOfString(css: string, start: number): number {
  STRING.lastIndex = start
  return STRING.exec(css) ? STRING.lastIndex - 1 : css.length
}

/** Width values that never exceed the container or 320 CSS pixels whatever the page. */
const SAFE_WIDTH = /^(auto|0|fit-content|min-content|max-content)$/
const LENGTH = /(-?\d*\.?\d+)([a-z%]*)/gi
/** Units of a horizontal length, as CSS pixels (rem and em at the default 16px) or a percentage. */
const PIXELS: Record<string, number> = { px: 1, rem: 16, em: 16 }
const RELATIVE = new Set(['%', 'vw', 'vi', 'svw', 'lvw', 'dvw', 'cqw', 'cqi'])

type Tokens = Map<string, string[]>

/**
 * Replaces each `var(--belisama-x)` by the largest value the sheet declares for it (or its
 * default), then folds `n * length` products, so that the lengths left are the real ones.
 */
function resolve(raw: string, tokens: Tokens): string {
  let value = raw.replace(/\s*!important$/i, '').toLowerCase()
  for (let pass = 0; pass < 4 && /var\(/.test(value); pass++) {
    value = value.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g,
      (whole, name: string, fallback?: string) => {
        const declared = [...tokens].find(([token]) => token.toLowerCase() === name)?.[1]
        const candidates = declared ?? (fallback === undefined ? [] : [fallback])
        if (candidates.length === 0) return whole
        return candidates.reduce((wide, next) => (widest(next) > widest(wide) ? next : wide))
      },
    )
  }
  const product = /(\d*\.?\d+)\s*\*\s*(\d*\.?\d+)([a-z%]+)|(\d*\.?\d+)([a-z%]+)\s*\*\s*(\d*\.?\d+)/g
  let folded = ''
  while (folded !== value) {
    folded = value
    value = value.replace(product, (_, n1, l1, u1, l2, u2, n2) =>
      n1 === undefined ? `${Number(l2) * Number(n2)}${u2}` : `${Number(n1) * Number(l1)}${u1}`,
    )
  }
  return value
}

/** The widest length of a value, in CSS pixels (Infinity for an unknown unit). */
function widest(value: string): number {
  let wide = 0
  for (const [, number = '0', unit = ''] of value.toLowerCase().matchAll(LENGTH)) {
    const size = Math.abs(Number(number))
    if (unit === '' || unit === 'fr' || unit === 's' || unit === 'ms') continue
    if (RELATIVE.has(unit)) wide = Math.max(wide, size <= 100 ? 0 : Number.POSITIVE_INFINITY)
    else
      wide = Math.max(wide, unit in PIXELS ? size * (PIXELS[unit] ?? 1) : Number.POSITIVE_INFINITY)
  }
  return wide
}

/** Whether a width value is safe: a known safe form, or one length within the limits. */
function safeWidth(raw: string, tokens: Tokens): boolean {
  const value = resolve(raw, tokens)
  if (SAFE_WIDTH.test(value)) return true
  return /^-?\d*\.?\d+[a-z%]*$/.test(value) && widest(value) <= LIMIT
}

/** Whether a block size of a control stays at or above the target size. */
function tallEnough(raw: string, tokens: Tokens): boolean {
  const value = resolve(raw, tokens)
  const match = /^(\d*\.?\d+)(px|rem|em)$/.exec(value)
  return match === null || Number(match[1]) * (PIXELS[match[2] ?? 'px'] ?? 1) >= TARGET_PX
}

/** Whether the source is one `@layer belisama { … }` block and nothing else. */
function oneLayer(source: string): boolean {
  if (!/^@layer belisama\s*\{/.test(source)) return false
  let depth = 0
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '"' || source[i] === "'") i = endOfString(source, i)
    else if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return i === source.length - 1
  }
  return false
}

/** For a package's stylesheet on top of core's (FR-B4): `base` is core's stylesheet. */
export type StylesheetOptions = { readonly base?: string }

/** The `--belisama-*` tokens a stylesheet declares, with their values. */
function tokensOf(rules: readonly Rule[]): Tokens {
  const tokens: Tokens = new Map()
  for (const rule of rules) {
    for (const declaration of rule.declarations) {
      const [property = '', value = ''] = declaration.split(': ')
      if (property.startsWith('--belisama-'))
        tokens.set(property, [...(tokens.get(property) ?? []), value])
    }
  }
  return tokens
}

/**
 * Every rule of FR-Y1 that `css` breaks; `required` are ProseMirror's stylesheets. With
 * `options.base`, `css` belongs to another package: it reads core's tokens and declares none of
 * them, and core alone holds ProseMirror's rules, the wrapping and the target-size token.
 */
export function checkStylesheet(
  css: string,
  required: readonly string[],
  options: StylesheetOptions = {},
): string[] {
  const violations: string[] = []
  const source = stripComments(css).trim()
  const ours = parse(source)
  const base = options.base === undefined ? undefined : tokensOf(parse(stripComments(options.base)))
  if (!oneLayer(source) || ours.some((rule) => !rule.context.startsWith('@layer belisama'))) {
    violations.push('every rule must be inside one @layer belisama block, with nothing outside')
  }
  if (/@import\b/i.test(source)) violations.push('no @import: it hides rules and loads files')
  if (/url\(\s*['"]?\s*([a-z][a-z0-9+.-]*:|\/\/)/i.test(source)) {
    violations.push('no url() with a scheme or a host: the stylesheet loads nothing remote')
  }
  // Every media or container query, nested or not, with or without a selector inside.
  for (const query of source.match(/@(media|container)\b[^{]*/gi) ?? []) {
    if (/width|inline-size|aspect-ratio|orientation/i.test(query))
      violations.push(`no width breakpoint: ${normalise(query)}`)
  }
  const inLayer = (rule: Rule) => rule.context.replace(/^@layer belisama ?/, '')

  for (const sheet of required) {
    for (const rule of parse(stripComments(sheet))) {
      for (const declaration of rule.declarations) {
        const found = ours.some(
          (candidate) =>
            inLayer(candidate) === rule.context &&
            candidate.selector === rule.selector &&
            candidate.declarations.includes(declaration),
        )
        if (!found) {
          violations.push(`required rule missing: ${rule.selector} { ${declaration} }`)
        }
      }
    }
  }

  if (!base && !ours.some((rule) => rule.declarations.includes('overflow-wrap: anywhere'))) {
    violations.push('long words must wrap: overflow-wrap: anywhere')
  }
  // Theming tokens: a token defined from another is resolved where it is declared, so a brand
  // that redefines the other token on an inner element would not reach it.
  const own = tokensOf(ours)
  for (const property of own.keys()) {
    if (base?.has(property)) violations.push(`core declares ${property}: another package reads it`)
  }
  const tokens: Tokens = new Map([...(base ?? []), ...own])
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      const [property = '', value = ''] = declaration.split(': ')
      if (!property.startsWith('--belisama-')) continue
      if (/var\(\s*--belisama-/i.test(value)) {
        violations.push(
          `${property} is resolved where it is declared: give it a plain value and read other tokens with var() defaults where they are used`,
        )
      }
    }
  }
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      for (const match of declaration.matchAll(/var\(\s*(--belisama-[\w-]+)\s*\)/gi)) {
        const token = match[1] ?? ''
        if (!tokens.has(token))
          violations.push(`${token} is used without a default and never declared`)
      }
      for (const match of declaration.matchAll(/var\(\s*(--belisama-[\w-]+)\s*,\s*([^)]*)/gi)) {
        // A token core declares may repeat core's own value, for a sheet loaded without core's.
        const declared = base?.get(match[1] ?? '')
        if (declared?.every((value) => value === match[2]?.trim())) continue
        if (!/^var\(\s*--belisama-/i.test(match[2] ?? '')) {
          violations.push(
            `${match[1]} falls back to a plain value: a component token falls back to a semantic token`,
          )
        }
      }
    }
  }
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      const [name = '', value = ''] = declaration.split(': ')
      const property = name.toLowerCase()
      if (
        (WIDTHS.has(property) && !safeWidth(value, tokens)) ||
        (HORIZONTAL.has(property) && widest(resolve(value, tokens)) > LIMIT)
      ) {
        violations.push(`${rule.selector}: ${property} may exceed ${LIMIT}px (${value})`)
      }
      if (MINIMUM_HEIGHTS.has(property) && value !== `var(${TARGET})`) {
        violations.push(`${rule.selector}: ${property} must be var(${TARGET}), not ${value}`)
      }
      if (CONTROL.test(rule.selector) && HEIGHTS.has(property) && !tallEnough(value, tokens)) {
        violations.push(`${rule.selector}: ${property} is below the target size (${value})`)
      }
    }
  }
  const targets = ours.flatMap((rule) =>
    rule.declarations.filter((declaration) => declaration.startsWith(`${TARGET}:`)),
  )
  if (!base && (targets.length !== 1 || targets[0] !== `${TARGET}: 44px`)) {
    violations.push(`${TARGET} must be declared once, as 44px (D-8)`)
  }
  return [...new Set(violations)]
}

/** The package must list its stylesheet in `sideEffects` and export it (ADR 0003, section 10). */
export function checkPackageStyles(manifest: Record<string, unknown>): string[] {
  const violations: string[] = []
  const sideEffects = manifest.sideEffects
  if (!Array.isArray(sideEffects) || sideEffects.join() !== '**/*.css') {
    violations.push('sideEffects must be ["**/*.css"] for a package that ships style.css')
  }
  const exports = manifest.exports as Record<string, unknown> | undefined
  if (exports?.['./style.css'] !== './dist/style.css') {
    violations.push('exports must map "./style.css" to "./dist/style.css"')
  }
  return violations
}
