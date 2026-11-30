// SPDX-License-Identifier: CECILL-C
// The entry of the blocks (M2-T4), under Bun and Node. Its manifest and stylesheet are checked
// with core's in scripts/test/style.test.ts (FR-B1, FR-B4).
import { describe, expect, it } from 'vitest'
import { packageName } from '../src/index.ts'

describe('@belisama/blocks entry point', () => {
  it('exposes its package name', () => {
    expect(packageName).toBe('@belisama/blocks')
  })
})
