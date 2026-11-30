// SPDX-License-Identifier: CECILL-C
// FR-Y1 (M1 specification; ADR 0003, section 8): static checks of a package stylesheet. Pure
// functions, tested on planted fixtures and run on core's stylesheet.

type Rule = { context: string; selector: string; declarations: string[] }

const LIMIT = 320 // CSS pixels: reflow at 320 (WCAG 2.2, SC 1.4.10)
const TARGET = '--belisama-target-size'
const WIDTHS = new Set(['width', 'min-width', 'inline-size', 'min-inline-size'])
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
    if (char === '{') {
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

/** Width values that never exceed the container or 320 CSS pixels whatever the page. */
const SAFE_WIDTH =
  /^(auto|0|\d*\.?\d+%|fit-content|min-content|max-content|var\(--belisama-[a-z-]+\))$/

/** Whether a width value is safe: a known safe form, or at most 320 CSS pixels in px, rem or em. */
function safeWidth(raw: string): boolean {
  const value = raw.replace(/\s*!important$/i, '').toLowerCase()
  if (SAFE_WIDTH.test(value)) return true
  const match = /^(\d*\.?\d+)(px|rem|em)$/.exec(value)
  return match !== null && Number(match[1]) * (match[2] === 'px' ? 1 : 16) <= LIMIT
}

/** Whether the source is one `@layer belisama { … }` block and nothing else. */
function oneLayer(source: string): boolean {
  if (!/^@layer belisama\s*\{/.test(source)) return false
  let depth = 0
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return i === source.length - 1
  }
  return false
}

/** Every rule of FR-Y1 that `css` breaks; `required` are ProseMirror's stylesheets. */
export function checkStylesheet(css: string, required: readonly string[]): string[] {
  const violations: string[] = []
  const source = stripComments(css).trim()
  const ours = parse(source)
  if (!oneLayer(source) || ours.some((rule) => !rule.context.startsWith('@layer belisama'))) {
    violations.push('every rule must be inside one @layer belisama block, with nothing outside')
  }
  if (/@import\b/i.test(source)) violations.push('no @import: it hides rules and loads files')
  // Every media or container query, nested or not, with or without a selector inside.
  for (const query of source.match(/@(media|container)\b[^{]*/gi) ?? []) {
    if (/width|inline-size/i.test(query))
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

  if (!ours.some((rule) => rule.declarations.includes('overflow-wrap: anywhere'))) {
    violations.push('long words must wrap: overflow-wrap: anywhere')
  }
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      const [property = '', value = ''] = declaration.split(': ')
      if (WIDTHS.has(property.toLowerCase()) && !safeWidth(value)) {
        violations.push(`${rule.selector}: ${property} may exceed ${LIMIT}px (${value})`)
      }
      if (property === 'min-height' && value !== `var(${TARGET})`) {
        violations.push(`${rule.selector}: min-height must be var(${TARGET}), not ${value}`)
      }
    }
  }
  // Theming tokens: a token defined from another is resolved where it is declared, so a brand
  // that redefines the other token on an inner element would not reach it.
  const declared = new Set<string>()
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      const [property = '', value = ''] = declaration.split(': ')
      if (!property.startsWith('--belisama-')) continue
      declared.add(property)
      if (/var\(\s*--belisama-/.test(value)) {
        violations.push(
          `${property} is resolved where it is declared: give it a plain value and read other tokens with var() defaults where they are used`,
        )
      }
    }
  }
  for (const rule of ours) {
    for (const declaration of rule.declarations) {
      for (const match of declaration.matchAll(/var\(\s*(--belisama-[a-z0-9-]+)\s*\)/g)) {
        const token = match[1] ?? ''
        if (!declared.has(token))
          violations.push(`${token} is used without a default and never declared`)
      }
    }
  }
  const targets = ours.flatMap((rule) =>
    rule.declarations.filter((declaration) => declaration.startsWith(`${TARGET}:`)),
  )
  if (targets.length !== 1 || targets[0] !== `${TARGET}: 44px`) {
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
