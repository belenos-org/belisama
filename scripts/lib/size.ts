// SPDX-License-Identifier: CECILL-C
// Size, line and bundle-content rules of core (ADR 0002, section 5; M1 specification NFR-2,
// NFR-3, FR-M3, FR-G5). Pure functions; scripts/check-size.ts measures and calls them.

export type SizeReport = {
  /** One bundle per JavaScript entry of core, plus `. + ./markdown` when both exist. */
  bundles: Array<{ name: string; gzip: number; inputs: string[]; code: string }>
  /** Code lines of packages/core/src, counted as in the spike. */
  codeLines: number
}

/** Bytes, minified and gzip -9, as measured by the spike (ADR 0002, section 5). */
export const SIZE_TARGETS: Readonly<Record<string, number>> = {
  '.': 90_000,
  '. + ./markdown': 140_000,
  /** blocks' own code, core and ProseMirror excluded (ADR 0004, section 11; NFR-B2). */
  '@belisama/blocks .': 15_000,
}
/** Code lines of core at the M1 exit (ADR 0002, section 5). */
export const LINE_TARGET = 3_000

const MARKDOWN_MODULES = ['prosemirror-markdown', 'markdown-it']
const NETWORK_APIS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon']

/** The network API names that `code` contains as whole identifiers or strings (FR-G5). */
export const networkApis = (code: string): string[] =>
  NETWORK_APIS.filter((name) => new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(code))

/** Every rule that the measured bundles and code lines break, as readable messages. */
export function checkSize(report: SizeReport): string[] {
  const violations: string[] = []
  for (const { name, gzip, inputs, code } of report.bundles) {
    const target = SIZE_TARGETS[name]
    if (target !== undefined && gzip > target) {
      violations.push(`${name}: ${gzip} bytes minified and gzip -9, above the target of ${target}`)
    }
    if (!name.includes('./markdown')) {
      for (const module of MARKDOWN_MODULES) {
        if (inputs.some((input) => input.split('/').includes(module))) {
          violations.push(`${name}: contains ${module}, which only ./markdown may load`)
        }
      }
    }
    const apis = networkApis(code)
    if (apis.length > 0) violations.push(`${name}: names network APIs: ${apis.join(', ')}`)
  }
  if (report.codeLines > LINE_TARGET) {
    violations.push(
      `core sources: ${report.codeLines} code lines, above the target of ${LINE_TARGET}`,
    )
  }
  return violations
}
