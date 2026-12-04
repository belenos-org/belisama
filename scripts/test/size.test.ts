// SPDX-License-Identifier: CECILL-C
// Size, line and bundle-content checks of core (ADR 0002, section 5; M1 specification).
import { describe, expect, it } from 'vitest'
import { checkSize, networkApis, OWN_ENTRIES, type SizeReport } from '../lib/size.ts'

const bundle = (overrides: Partial<SizeReport['bundles'][number]> = {}) => ({
  name: '.',
  gzip: 50_000,
  inputs: ['packages/core/dist/index.js', 'node_modules/prosemirror-model/dist/index.js'],
  code: 'export const a=1',
  ...overrides,
})

describe('checkSize', () => {
  it('accepts bundles and code within the targets of ADR 0002', () => {
    const report: SizeReport = {
      bundles: [bundle({ gzip: 90_000 }), bundle({ name: '. + ./markdown', gzip: 140_000 })],
      codeLines: 3_000,
    }
    expect(checkSize(report)).toEqual([])
  })

  it('NFR-2: refuses a main entry above 90 KB and a bundle with Markdown above 140 KB', () => {
    const report: SizeReport = {
      bundles: [bundle({ gzip: 90_001 }), bundle({ name: '. + ./markdown', gzip: 140_001 })],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '.: 90001 bytes minified and gzip -9, above the target of 90000',
      '. + ./markdown: 140001 bytes minified and gzip -9, above the target of 140000',
    ])
  })

  it('NFR-B2: refuses blocks above 15 KB, and names Markdown and network APIs in it', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: '@belisama/blocks .', gzip: 15_000 }),
        bundle({
          name: '@belisama/blocks .',
          gzip: 15_001,
          inputs: ['node_modules/markdown-it/index.js'],
          code: 'fetch(x)',
        }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '@belisama/blocks .: 15001 bytes minified and gzip -9, above the target of 15000',
      '@belisama/blocks .: contains markdown-it, which only ./markdown may load',
      '@belisama/blocks .: names network APIs: fetch',
    ])
  })

  it('NFR-3: refuses more than 3,000 code lines in core sources', () => {
    expect(checkSize({ bundles: [], codeLines: 3_001 })).toEqual([
      'core sources: 3001 code lines, above the target of 3000',
    ])
  })

  it('FR-M3: refuses a main bundle that contains a module of prosemirror-markdown or markdown-it', () => {
    const inputs = [
      'packages/core/dist/index.js',
      'node_modules/.bun/prosemirror-markdown@1.14.0/node_modules/prosemirror-markdown/dist/index.js',
      'node_modules/.bun/markdown-it@15.0.3/node_modules/markdown-it/lib/index.mjs',
    ]
    expect(checkSize({ bundles: [bundle({ inputs })], codeLines: 10 })).toEqual([
      '.: contains prosemirror-markdown, which only ./markdown may load',
      '.: contains markdown-it, which only ./markdown may load',
    ])
  })

  it('FR-M3: lets the Markdown entry load prosemirror-markdown and markdown-it', () => {
    const inputs = [
      'node_modules/.bun/prosemirror-markdown@1.14.0/node_modules/prosemirror-markdown/dist/index.js',
      'node_modules/.bun/markdown-it@15.0.3/node_modules/markdown-it/lib/index.mjs',
    ]
    const report = { bundles: [bundle({ name: './markdown', inputs })], codeLines: 10 }
    expect(checkSize(report)).toEqual([])
  })

  it('FR-G5: refuses any bundle that names a network API', () => {
    const code = 'a.fetch(u);new XMLHttpRequest;new WebSocket(u);new EventSource(u);n.sendBeacon(u)'
    expect(checkSize({ bundles: [bundle({ name: './html', code })], codeLines: 10 })).toEqual([
      './html: names network APIs: fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon',
    ])
  })
})

describe('the suggestions entry (ADR 0005, section 8)', () => {
  const changeset =
    'node_modules/.bun/prosemirror-changeset@2.4.6/node_modules/prosemirror-changeset/dist/index.js'

  it('NFR-S1: refuses ./suggestions above 15 KB', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './suggestions', gzip: 15_000, inputs: [changeset] }),
        bundle({ name: './suggestions', gzip: 15_001, inputs: [changeset] }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './suggestions: 15001 bytes minified and gzip -9, above the target of 15000',
    ])
  })

  it('FR-SU24: refuses prosemirror-changeset in any bundle but ./suggestions', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ inputs: [changeset] }),
        bundle({ name: './markdown', inputs: [changeset] }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '.: contains prosemirror-changeset, which only ./suggestions may load',
      './markdown: contains prosemirror-changeset, which only ./suggestions may load',
    ])
  })

  it('NFR-S3: counts the lines of ./suggestions apart, against its own budget of 900', () => {
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './suggestions': 900 } }),
    ).toEqual([])
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './suggestions': 901 } }),
    ).toEqual(['./suggestions sources: 901 code lines, above the target of 900'])
  })

  it('NFR-S3: an entry with its own budget is measured apart, with the modules of . external', () => {
    expect(OWN_ENTRIES).toEqual([
      './suggestions',
      './dictation',
      './block-actions',
      './files',
      './tasks',
      './tables',
    ])
  })
})

describe('the AI package (ADR 0005, section 8)', () => {
  it('NFR-S2: refuses @belisama/ai above 8 KB of its own code, and network APIs in it', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: '@belisama/ai .', gzip: 8_000 }),
        bundle({ name: '@belisama/ai .', gzip: 8_001, code: 'fetch(u)' }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '@belisama/ai .: 8001 bytes minified and gzip -9, above the target of 8000',
      '@belisama/ai .: names network APIs: fetch',
    ])
  })
})

describe('the lugos entry of the AI package (ADR 0005, amendment 11)', () => {
  it('refuses @belisama/ai ./lugos above 2 KB of its own code', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: '@belisama/ai ./lugos', gzip: 2_000 }),
        bundle({ name: '@belisama/ai ./lugos', gzip: 2_001 }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '@belisama/ai ./lugos: 2001 bytes minified and gzip -9, above the target of 2000',
    ])
  })

  it('refuses @lugos/* in any other bundle, imported or bundled, and allows it in ./lugos', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: '@belisama/ai ./lugos', gzip: 500, code: 'import{x}from"@lugos/core";' }),
        bundle({ name: '@belisama/ai .', gzip: 500, code: 'import{x}from"@lugos/core";' }),
        bundle({ name: '.', inputs: ['node_modules/@lugos/core/dist/index.js'] }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '@belisama/ai .: loads @lugos/*, which only @belisama/ai ./lugos may load',
      '.: loads @lugos/*, which only @belisama/ai ./lugos may load',
    ])
  })
})

describe('the dictation entry (ADR 0005, section 8)', () => {
  it('NFR-S2: refuses ./dictation above 3 KB', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './dictation', gzip: 3_000 }),
        bundle({ name: './dictation', gzip: 3_001 }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './dictation: 3001 bytes minified and gzip -9, above the target of 3000',
    ])
  })

  it('NFR-S3: counts the lines of ./dictation apart, against its own budget of 200', () => {
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './dictation': 200 } }),
    ).toEqual([])
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './dictation': 201 } }),
    ).toEqual(['./dictation sources: 201 code lines, above the target of 200'])
  })

  it('FR-D7: refuses a bundle of ./dictation that names audio capture or speech recognition', () => {
    const code =
      'navigator.mediaDevices.getUserMedia(c);new MediaRecorder(s);new webkitSpeechRecognition'
    expect(
      checkSize({ bundles: [bundle({ name: './dictation', gzip: 2_000, code })], codeLines: 10 }),
    ).toEqual([
      './dictation: names audio capture or speech recognition APIs: getUserMedia, MediaRecorder, webkitSpeechRecognition',
    ])
  })
})

describe('the block-actions entry (ADR 0009, section 1)', () => {
  it('M6-T16-3: refuses ./block-actions above 6,100 B (measured plus 20 %), and network APIs in it', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './block-actions', gzip: 6_100 }),
        bundle({ name: './block-actions', gzip: 6_101, code: 'fetch(u)' }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './block-actions: 6101 bytes minified and gzip -9, above the target of 6100',
      './block-actions: names network APIs: fetch',
    ])
  })

  it('M6-T11-7: counts the lines of ./block-actions apart, against its own budget of 900', () => {
    expect(OWN_ENTRIES).toContain('./block-actions')
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './block-actions': 900 } }),
    ).toEqual([])
    expect(
      checkSize({ bundles: [], codeLines: 3_000, entryLines: { './block-actions': 901 } }),
    ).toEqual(['./block-actions sources: 901 code lines, above the target of 900'])
  })
})

describe('the files entry (ADR 0009, section 7)', () => {
  it('M6-T16-3: refuses ./files above 2,800 B (measured plus 20 %), and network APIs in it', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './files', gzip: 2_800 }),
        bundle({ name: './files', gzip: 2_801, code: 'new XMLHttpRequest' }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './files: 2801 bytes minified and gzip -9, above the target of 2800',
      './files: names network APIs: XMLHttpRequest',
    ])
  })

  it('M6-T16-3: counts the lines of ./files apart, against its own budget of 290', () => {
    expect(OWN_ENTRIES).toContain('./files')
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './files': 290 } })).toEqual([])
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './files': 291 } })).toEqual([
      './files sources: 291 code lines, above the target of 290',
    ])
  })
})

describe('the tasks entry (ADR 0010, section 1)', () => {
  it('M6-T25-13: refuses ./tasks above 2,200 B, and network APIs in it', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './tasks', gzip: 2_200 }),
        bundle({ name: './tasks', gzip: 2_201, code: 'navigator.sendBeacon(u)' }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './tasks: 2201 bytes minified and gzip -9, above the target of 2200',
      './tasks: names network APIs: sendBeacon',
    ])
  })

  it('M6-T25-13: counts the lines of ./tasks apart, against its own budget of 250', () => {
    expect(OWN_ENTRIES).toContain('./tasks')
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './tasks': 250 } })).toEqual([])
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './tasks': 251 } })).toEqual([
      './tasks sources: 251 code lines, above the target of 250',
    ])
  })
})

describe('the tables entry (ADR 0010, section 1)', () => {
  const tablesModule =
    'node_modules/.bun/prosemirror-tables@1.8.5/node_modules/prosemirror-tables/dist/index.js'

  it('M6-T26-9: refuses ./tables above 15,000 B, prosemirror-tables included', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ name: './tables', gzip: 15_000, inputs: [tablesModule] }),
        bundle({ name: './tables', gzip: 15_001, inputs: [tablesModule] }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      './tables: 15001 bytes minified and gzip -9, above the target of 15000',
    ])
  })

  it('M6-T26-9: refuses prosemirror-tables in any bundle but ./tables', () => {
    const report: SizeReport = {
      bundles: [
        bundle({ inputs: [tablesModule] }),
        bundle({ name: './markdown', inputs: [tablesModule] }),
      ],
      codeLines: 10,
    }
    expect(checkSize(report)).toEqual([
      '.: contains prosemirror-tables, which only ./tables may load',
      './markdown: contains prosemirror-tables, which only ./tables may load',
    ])
  })

  it('M6-T26-9: counts the lines of ./tables apart, against its own budget of 760', () => {
    expect(OWN_ENTRIES).toContain('./tables')
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './tables': 760 } })).toEqual(
      [],
    )
    expect(checkSize({ bundles: [], codeLines: 3_000, entryLines: { './tables': 761 } })).toEqual([
      './tables sources: 761 code lines, above the target of 760',
    ])
  })
})

describe('networkApis', () => {
  it('FR-G5: finds whole names only, not prefetch, fetched or WebSocketish', () => {
    expect(networkApis('prefetch();fetched=1;WebSocketish;x.dispatch()')).toEqual([])
    expect(networkApis('globalThis["fetch"](u)')).toEqual(['fetch'])
  })
})
