// SPDX-License-Identifier: CECILL-C
// The demo page runs offline: its Content-Security-Policy blocks every remote request
// (M1-T2), and the page itself names no remote resource.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  checkDemoPage,
  checkModuleScripts,
  preloadChunks,
  staticChunks,
  stripDebugId,
} from '../lib/demo.ts'

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'"
const page = (csp: string | null, body = '<script src="./demo.js"></script>') =>
  [
    '<!doctype html>',
    '<html lang="en"><head>',
    csp === null ? '' : `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<link rel="stylesheet" href="./style.css">',
    `</head><body>${body}</body></html>`,
  ].join('\n')

describe('checkDemoPage', () => {
  it('accepts a page whose policy allows only its own files', () => {
    expect(checkDemoPage(page(CSP))).toEqual([])
  })

  it('refuses a page without a Content-Security-Policy', () => {
    expect(checkDemoPage(page(null))).toEqual(['no Content-Security-Policy meta element'])
  })

  it("refuses a policy whose default is not 'none', or without base-uri and form-action", () => {
    expect(checkDemoPage(page("default-src 'self'; script-src 'self'"))).toEqual([
      "default-src must be 'none'",
      "base-uri must be 'none'",
      "form-action must be 'none'",
    ])
  })

  it('refuses any remote, wildcard or scheme source, and inline scripts', () => {
    const csp = `${CSP}; connect-src https://api.example.com; font-src *; frame-src https:`
    expect(checkDemoPage(page(csp))).toEqual([
      'connect-src allows https://api.example.com',
      'font-src allows *',
      'frame-src allows https:',
    ])
    const inline = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
    expect(checkDemoPage(page(inline))).toEqual(["script-src allows 'unsafe-inline'"])
  })

  it('refuses a policy that is not in the head, before every script and stylesheet', () => {
    const late = page(null).replace(
      '</body>',
      `<meta http-equiv="Content-Security-Policy" content="${CSP}"></body>`,
    )
    expect(checkDemoPage(late)).toEqual([
      'the Content-Security-Policy must be in <head>, before every script and stylesheet',
    ])
  })

  it('reads the policy whatever the order of its attributes', () => {
    const reordered = page(null).replace(
      '<link',
      `<meta content="${CSP}" http-equiv="Content-Security-Policy">\n<link`,
    )
    expect(checkDemoPage(reordered)).toEqual([])
  })

  it('refuses a page that names a remote resource', () => {
    const body = '<script src="https://cdn.example.com/x.js"></script><img src="//t.example/p.gif">'
    expect(checkDemoPage(page(CSP, body))).toEqual([
      'the page names a remote resource: https://cdn.example.com/x.js',
      'the page names a remote resource: //t.example/p.gif',
    ])
  })

  it('accepts the demo page (demo/index.html)', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../demo/index.html'), 'utf8')
    expect(checkDemoPage(html)).toEqual([])
  })
})

describe('checkModuleScripts (2026-12-04, the demo as ES modules)', () => {
  it('demo-lazy-md-8: refuses a classic script: the demo is built as ES modules with code splitting', () => {
    expect(checkModuleScripts('<script src="./demo.js"></script>')).toEqual([
      'the script ./demo.js must be a module (type="module"): the demo is built as ES modules',
    ])
    expect(checkModuleScripts("<script defer type='module' src=./demo.js></script>")).toEqual([])
  })

  it('accepts the demo page (demo/index.html)', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../demo/index.html'), 'utf8')
    expect(checkModuleScripts(html)).toEqual([])
  })
})

describe('the start-up chunks of the demo (2026-12-04)', () => {
  // As Bun's --metafile gives them: the entry imports a shared chunk statically and the Markdown
  // chunk on demand, which imports the shared chunk too.
  const metafile = {
    outputs: {
      './demo.js': {
        imports: [
          { path: './markdown-689d4w06.js', kind: 'dynamic-import' },
          { path: './main-jaqq70f1.js', kind: 'import-statement' },
        ],
      },
      './main-jaqq70f1.js': { imports: [{ path: './deep-0000.js', kind: 'import-statement' }] },
      './deep-0000.js': {},
      './markdown-689d4w06.js': {
        imports: [{ path: './main-jaqq70f1.js', kind: 'import-statement' }],
      },
    },
  }

  it('demo-lazy-md-10: staticChunks follows the static imports of the entry, not its dynamic ones', () => {
    expect(staticChunks(metafile, 'demo.js')).toEqual(['main-jaqq70f1.js', 'deep-0000.js'])
    expect(staticChunks({ outputs: { './demo.js': {} } }, 'demo.js')).toEqual([])
  })

  it('demo-lazy-md-11: preloadChunks links each start-up chunk at the end of the head, so that the browser fetches it with the entry, not after it', () => {
    const html = page(CSP, '<script type="module" src="./demo.js"></script>')
    const preloaded = preloadChunks(html, ['main-jaqq70f1.js'])
    expect(preloaded).toContain('<link rel="modulepreload" href="./main-jaqq70f1.js">\n</head>')
    expect(checkDemoPage(preloaded)).toEqual([])
    expect(preloadChunks(html, [])).toBe(html)
  })
})

describe('stripDebugId (beads belisama-bpg)', () => {
  it('removes the debug id comment that Bun adds with an external source map, nothing else', () => {
    const code = '(()=>{a();})();\n'
    expect(stripDebugId(`${code}\n//# debugId=4CB4B302638D3E4864756E2164756E21\n`)).toBe(code)
    expect(stripDebugId(code)).toBe(code)
  })
})
