// SPDX-License-Identifier: CECILL-C
// Node 22 run of the same test files that `bun test` runs (ADR 0001, section 5).
// Vitest enforces the coverage thresholds of core, blocks, ai and vue, including branches.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: [
        'packages/core/src/**/*.ts',
        'packages/blocks/src/**/*.ts',
        'packages/ai/src/**/*.ts',
        'packages/vue/src/**/*.ts',
      ],
      reporter: ['text'],
      // NFR-1 for core, NFR-B1 for blocks and the same for ai, each package on its own.
      thresholds: {
        'packages/core/src/**/*.ts': { lines: 90, branches: 85 },
        'packages/blocks/src/**/*.ts': { lines: 90, branches: 85 },
        'packages/ai/src/**/*.ts': { lines: 90, branches: 85 },
        // Provisional, as for ai: set from vue's first measured coverage, then held (NFR-VU2).
        'packages/vue/src/**/*.ts': { lines: 90, branches: 85 },
      },
    },
  },
})
