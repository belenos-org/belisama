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
        // NFR-VU2: set from vue's measured coverage at the end of M3-T7 (2026-12-05: lines 100 %,
        // branches 90.74 %), then held.
        'packages/vue/src/**/*.ts': { lines: 99, branches: 90 },
      },
    },
  },
})
