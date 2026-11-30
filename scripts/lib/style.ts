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

/** A length in CSS pixels, or `null` for what is not an absolute length. */
function pixels(value: string): number | null {
  if (value === `var(${TARGET})`) return 44
  const match = /^(-?\d*\.?\d+)(px|rem|em)$/.exec(value)
  if (!match) return null
  return Number(match[1]) * (match[2] === 'px' ? 1 : 16)
}

/** Every rule of FR-Y1 that `css` breaks; `required` are ProseMirror's stylesheets. */
export function checkStylesheet(css: string, required: readonly string[]): string[] {
  const violations: string[] = []
  const source = stripComments(css).trim()
  const layer = /^@layer belisama\s*\{/.exec(source)
  const ours = parse(source)
  if (!layer || ours.some((rule) => !rule.context.startsWith('@layer belisama'))) {
    violations.push('every rule must be inside one @layer belisama block')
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
    if (/@(media|container)\b[^@]*(width|inline-size)/.test(rule.context)) {
      violations.push(`no width breakpoint: ${rule.context}`)
    }
    for (const declaration of rule.declarations) {
      const [property = '', value = ''] = declaration.split(': ')
      const size = pixels(value)
      if (WIDTHS.has(property) && size !== null && size > LIMIT) {
        violations.push(`${rule.selector}: ${property} above ${LIMIT}px (${value})`)
      }
      if (property === 'min-height' && value !== `var(${TARGET})`) {
        violations.push(`${rule.selector}: min-height must be var(${TARGET}), not ${value}`)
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
