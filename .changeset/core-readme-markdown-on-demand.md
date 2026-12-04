---
"@belisama/core": patch
---

README: document loading `@belisama/core/markdown` on demand with a dynamic `import()` in the host's code, with the measured cost of the entry (about 47 KiB gzipped, about +230 ms of LCP on a slow-4G mobile profile). No code change.
