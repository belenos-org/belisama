// SPDX-License-Identifier: CECILL-C
// FR-VU8: `@belisama/vue` imports with no DOM and adds no global, and `BelisamaEditor` renders on
// the server under Bun and Node without creating an editor, beside the slash menu, the selection
// toolbar and the block handle and menu too (which render nothing), with an id for the browser's mount to reuse (the hydration side is in
// packages/vue/test/editor.test.ts). The probe imports the built
// entry (build first) in a child process of the same runtime, since `bun test` preloads a DOM.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('@belisama/vue without a DOM', () => {
  it('FR-VU8: imports and renders on the server, with no DOM, no global, no editor, no menu and no block controls', () => {
    const probe = resolve(import.meta.dirname, 'support/vue-probe.ts')
    const output = execFileSync(process.execPath, [probe], { encoding: 'utf8' })
    expect(JSON.parse(output.trim().split('\n').at(-1) ?? '{}')).toEqual({
      dom: [],
      added: [],
      id: true,
      editor: false,
      menu: true,
      blocks: true,
    })
  })
})
