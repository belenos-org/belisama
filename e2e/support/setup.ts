// SPDX-License-Identifier: CECILL-C
// Runs before each end-to-end file (ADR 0007, sections 4 and 5): a test fails if its page made a
// request to another origin, threw, or broke its Content-Security-Policy; a failing test prints
// the page's document as JSON and the last CDP messages.
import { afterEach, beforeEach } from 'vitest'
import { openPages } from '../../scripts/lib/page.ts'

beforeEach(({ onTestFailed }) => {
  onTestFailed(async () => {
    for (const page of openPages()) console.error(`\n${await page.report()}`)
  })
})

afterEach(() => {
  const problems = openPages().flatMap((page) => [
    ...page.foreign.splice(0).map((url) => `request to another origin: ${url}`),
    ...page.errors.splice(0),
  ])
  if (problems.length > 0)
    throw new Error(`the page broke the end-to-end rules:\n${problems.join('\n')}`)
})
