// SPDX-License-Identifier: CECILL-C
// FR-H3: the HTML entry imports and renders under Bun and Node with no DOM global, and defines no
// global. The probe imports the built entry (build first) in a child process of the same runtime.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('the HTML entry without a DOM', () => {
  it('FR-H3: imports and renders with no document or window, and defines no global', () => {
    const probe = resolve(import.meta.dirname, 'support/html-probe.ts')
    const output = execFileSync(process.execPath, [probe], { encoding: 'utf8' })
    expect(JSON.parse(output.trim().split('\n').at(-1) ?? '{}')).toEqual({
      dom: [],
      html: '<h1>Title &amp; &lt;more&gt;</h1><p><a href="https://example.org/">site</a></p>',
      added: [],
    })
  })
})
