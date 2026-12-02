// SPDX-License-Identifier: CECILL-C
// A worker that requests another origin, started by e2e/cdp.e2e.ts only: its request must reach
// the origin guard through Target.setAutoAttach, and be refused (ADR 0007, sections 3 and 4).
fetch(`https://example.org/from-${self.name}-worker`).catch(() => {})
