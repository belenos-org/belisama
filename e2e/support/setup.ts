// SPDX-License-Identifier: CECILL-C
// Runs before each end-to-end file (ADR 0007, sections 4 and 5): a test fails if its page made a
// request to another origin, threw, or broke its Content-Security-Policy; a failing test prints
// the page's document as JSON and the last CDP messages.
import { afterEach, beforeEach } from 'vitest'
import { openPages, takeProblems } from '../../scripts/lib/page.ts'

// The smoke file asserts this flag, so that a configuration without this setup fails.
;(globalThis as { belisamaE2eSetup?: boolean }).belisamaE2eSetup = true

beforeEach(({ onTestFailed }) => {
  onTestFailed(async () => {
    for (const page of openPages()) console.error(`\n${await page.report()}`)
  })
})

afterEach(() => {
  const problems = takeProblems()
  if (problems.length > 0)
    throw new Error(`the page broke the end-to-end rules:\n${problems.join('\n')}`)
})
