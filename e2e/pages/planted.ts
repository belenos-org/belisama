// SPDX-License-Identifier: CECILL-C
// The planted page of E2E-P3 (ADR 0007, section 4): it requests another origin twice, so that the
// end-to-end tests can show that the origin guard fails a test that does. The image is refused by
// the page's Content-Security-Policy, which the guard reports; the worker, which the policy does not
// cover, reaches the Fetch interception, which refuses and records it.
new Image().src = 'https://example.org/x.png'
new Worker('./planted-worker.js')
