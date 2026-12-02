// SPDX-License-Identifier: CECILL-C
// The end-to-end tests (ADR 0007, section 5): Vitest on Node, in the end-to-end image, against
// headless Chromium. One browser per file, files and tests in sequence, outside coverage. The
// tree is mounted read-only, so Vite's cache lives under /tmp.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  cacheDir: '/tmp/belisama-e2e-vite',
  test: {
    include: ['e2e/**/*.e2e.ts'],
    setupFiles: ['e2e/support/setup.ts'],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
