// SPDX-License-Identifier: CECILL-C
// Size, line and bundle-content rules of core (ADR 0002, section 5; M1 specification NFR-2,
// NFR-3, FR-M3, FR-G5; ADR 0005 section 8: NFR-S1 to NFR-S3, FR-SU24, FR-D7; ADR 0008: NFR-VU1; ADR 0010 section 1). Pure functions; scripts/check-size.ts measures and calls them.

export type SizeReport = {
  /** One bundle per JavaScript entry of core, plus `. + ./markdown` when both exist. */
  bundles: Array<{ name: string; gzip: number; inputs: string[]; code: string }>
  /** Code lines of the modules of core's existing entries, counted as in the spike. */
  codeLines: number
  /** Code lines of the modules of each entry with its own budget (ADR 0005, section 8). */
  entryLines?: Readonly<Record<string, number>>
}

/** Bytes, minified and gzip -9, as measured by the spike (ADR 0002, section 5). */
export const SIZE_TARGETS: Readonly<Record<string, number>> = {
  '.': 90_000,
  '. + ./markdown': 140_000,
  /** blocks' own code, core and ProseMirror excluded (ADR 0004, section 11; NFR-B2). */
  '@belisama/blocks .': 15_000,
  /** ai's own code, core excluded (ADR 0005, section 8; NFR-S2). */
  '@belisama/ai .': 8_000,
  /** vue's own code, vue and core excluded (ADR 0002, section 5; ADR 0008, section 1; NFR-VU1). */
  '@belisama/vue .': 10_000,
  /**
   * vue's suggestion controls, vue and core with its entries excluded (ADR 0008, section 13;
   * NFR-VS1): 865 B on 2026-12-06, plus 20 %, rounded up to the next 100.
   */
  '@belisama/vue ./suggestions': 1_100,
  /** vue's dictation controls, measured the same way: 374 B on 2026-12-06, plus 20 %. */
  '@belisama/vue ./dictation': 500,
  /** vue's block handle and actions menu (ADR 0008, section 14; NFR-VB1): 1,194 B on 2026-12-06, plus 20 %. */
  '@belisama/vue ./block-actions': 1_500,
  /** ai's lugos adapters, `@lugos/core` excluded (ADR 0005, amendment 11): 559 B measured on 2026-12-03. */
  '@belisama/ai ./lugos': 2_000,
  /** With prosemirror-changeset, the modules of `.` and the other ProseMirror modules excluded. */
  './suggestions': 15_000,
  /** Measured the same way (NFR-S2). */
  './dictation': 3_000,
  /**
   * Measured the same way (ADR 0009, section 1): 5,033 B on 2026-12-03 at lot 2's exit, so the
   * ceiling of 10,000 B is lowered to the measurement plus 20 %, rounded up to the next 100.
   */
  './block-actions': 6_100,
  /** Measured the same way (ADR 0009, section 7): 2,258 B on 2026-12-03, plus 20 %. */
  './files': 2_800,
  /** Measured the same way (ADR 0010, section 1): 1,823 B on 2026-12-04 at lot 3's exit, plus 20 %. */
  './tasks': 2_200,
  /**
   * With prosemirror-tables, measured the same way (ADR 0010, section 1): 13,546 B on 2026-12-04;
   * plus 20 % is above the ceiling, which stays.
   */
  './tables': 15_000,
}
/** Code lines of core at the M1 exit (ADR 0002, section 5), for the modules of its existing entries. */
export const LINE_TARGET = 3_000
/**
 * Entries with their own line budget (ADR 0005, section 8): measured with the modules shipped by
 * `.` and the ProseMirror modules that `.` loads left out, so that their numbers are their own.
 */
export const ENTRY_LINE_TARGETS: Readonly<Record<string, number>> = {
  './suggestions': 900,
  './dictation': 200,
  /** 797 lines on 2026-12-03: plus 20 % (960) is above the ceiling, which stays (ADR 0009, section 1). */
  './block-actions': 900,
  /** 240 lines on 2026-12-03, plus 20 %, rounded up to the next 10. */
  './files': 290,
  /** 202 lines on 2026-12-04, plus 20 % (243), rounded up to the next 10 (ADR 0010, section 1). */
  './tasks': 250,
  /**
   * 718 lines on 2026-12-04 against a ceiling of 600 set before measurement: raised to 760 by the
   * maintainer (2026-12-04, 10:12), who weighs load time and Core Web Vitals above line counts.
   */
  './tables': 760,
}
export const OWN_ENTRIES = Object.keys(ENTRY_LINE_TARGETS)

/** Modules that only one entry may load (FR-M3, FR-SU24). */
const ENTRY_MODULES: Readonly<Record<string, string>> = {
  'prosemirror-markdown': './markdown',
  'markdown-it': './markdown',
  'prosemirror-changeset': './suggestions',
  /** ADR 0010, section 1. */
  'prosemirror-tables': './tables',
}
/** The one bundle that may load `@lugos/*` (ADR 0005, amendment 11). */
const LUGOS_ENTRY = '@belisama/ai ./lugos'
const LUGOS = /["'`]@lugos\/|(^|\/)@lugos\//
const NETWORK_APIS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon']
/** Audio capture and speech recognition: the host's, never belisama's (ADR 0005, section 6). */
const CAPTURE_APIS = [
  'getUserMedia',
  'MediaRecorder',
  'AudioContext',
  'SpeechRecognition',
  'webkitSpeechRecognition',
]

const named = (names: readonly string[], code: string): string[] =>
  names.filter((name) => new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(code))
/** The network API names that `code` contains as whole identifiers or strings (FR-G5). */
export const networkApis = (code: string): string[] => named(NETWORK_APIS, code)
/** The audio capture and speech recognition names that `code` contains (FR-D7). */
export const captureApis = (code: string): string[] => named(CAPTURE_APIS, code)

/** Every rule that the measured bundles and code lines break, as readable messages. */
export function checkSize(report: SizeReport): string[] {
  const violations: string[] = []
  for (const { name, gzip, inputs, code } of report.bundles) {
    const target = SIZE_TARGETS[name]
    if (target !== undefined && gzip > target) {
      violations.push(`${name}: ${gzip} bytes minified and gzip -9, above the target of ${target}`)
    }
    for (const [module, entry] of Object.entries(ENTRY_MODULES)) {
      if (!name.includes(entry) && inputs.some((input) => input.split('/').includes(module))) {
        violations.push(`${name}: contains ${module}, which only ${entry} may load`)
      }
    }
    if (name !== LUGOS_ENTRY && (LUGOS.test(code) || inputs.some((input) => LUGOS.test(input)))) {
      violations.push(`${name}: loads @lugos/*, which only ${LUGOS_ENTRY} may load`)
    }
    const apis = networkApis(code)
    if (apis.length > 0) violations.push(`${name}: names network APIs: ${apis.join(', ')}`)
    const capture = captureApis(code)
    if (capture.length > 0) {
      violations.push(
        `${name}: names audio capture or speech recognition APIs: ${capture.join(', ')}`,
      )
    }
  }
  if (report.codeLines > LINE_TARGET) {
    violations.push(
      `core sources: ${report.codeLines} code lines, above the target of ${LINE_TARGET}`,
    )
  }
  for (const [entry, lines] of Object.entries(report.entryLines ?? {})) {
    const target = ENTRY_LINE_TARGETS[entry]
    if (target !== undefined && lines > target) {
      violations.push(`${entry} sources: ${lines} code lines, above the target of ${target}`)
    }
  }
  return violations
}
