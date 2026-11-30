// SPDX-License-Identifier: CECILL-C
// Every source file and package manifest declares CeCILL-C (ADR 0001, section 1).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkLicenceCopies, checkManifest, checkSourceHeader, scanTree } from '../lib/spdx.ts'

const HEADER = '// SPDX-License-Identifier: CECILL-C'

describe('source headers', () => {
  it('accepts the header on the first line', () => {
    expect(checkSourceHeader('a.ts', `${HEADER}\nexport {}\n`)).toBeNull()
  })

  it('accepts the header right after a shebang', () => {
    expect(checkSourceHeader('a.mjs', `#!/usr/bin/env node\n${HEADER}\n`)).toBeNull()
  })

  it('refuses a file without the header', () => {
    expect(checkSourceHeader('a.ts', 'export {}\n')).toEqual({
      path: 'a.ts',
      reason: `first line must be "${HEADER}"`,
    })
  })

  it('refuses a header that is not on the first line', () => {
    expect(checkSourceHeader('a.ts', `\n\n${HEADER}\n`)).not.toBeNull()
  })

  it('refuses another licence identifier', () => {
    expect(checkSourceHeader('a.ts', '// SPDX-License-Identifier: MIT\n')).not.toBeNull()
  })

  it('expects the HTML comment header in a Vue single-file component', () => {
    const html = '<!-- SPDX-License-Identifier: CECILL-C -->'
    expect(checkSourceHeader('A.vue', `${html}\n<template></template>\n`)).toBeNull()
    expect(checkSourceHeader('A.vue', `${HEADER}\n<template></template>\n`)).toEqual({
      path: 'A.vue',
      reason: `first line must be "${html}"`,
    })
  })
})

describe('package manifests', () => {
  it('accepts "license": "CECILL-C"', () => {
    expect(checkManifest('package.json', '{"license":"CECILL-C"}')).toBeNull()
  })

  it('refuses a missing or different licence', () => {
    expect(checkManifest('package.json', '{}')).toEqual({
      path: 'package.json',
      reason: 'must declare "license": "CECILL-C"',
    })
    expect(checkManifest('package.json', '{"license":"MIT"}')).not.toBeNull()
  })

  it('refuses an unreadable manifest', () => {
    expect(checkManifest('package.json', '{')).not.toBeNull()
  })
})

describe('scanTree', () => {
  let root = ''
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('reports planted violations and skips dependencies, docs and build output', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-spdx-'))
    const put = (path: string, content: string) => {
      mkdirSync(join(root, path, '..'), { recursive: true })
      writeFileSync(join(root, path), content)
    }
    put('package.json', '{"license":"CECILL-C"}')
    put('packages/x/package.json', '{"license":"MIT"}')
    put('packages/x/src/ok.ts', `${HEADER}\n`)
    put('packages/x/src/planted.ts', 'export {}\n')
    put('packages/x/src/view.tsx', 'export {}\n')
    put('packages/x/src/types.d.ts', 'export {}\n')
    put('packages/x/src/Planted.vue', '<template></template>\n')
    put('packages/x/src/Fine.vue', '<!-- SPDX-License-Identifier: CECILL-C -->\n')
    put('packages/x/README.md', 'no header needed\n')
    put('node_modules/dep/index.js', 'module.exports = 1\n')
    put('node_modules/dep/package.json', '{"license":"MIT"}')
    put('coverage/x.js', 'x\n')
    put('dist/x.js', 'x\n')

    const violations = await scanTree(root)

    expect(violations.map((v) => v.path).sort()).toEqual([
      'packages/x/package.json',
      'packages/x/src/Planted.vue',
      'packages/x/src/planted.ts',
      'packages/x/src/types.d.ts',
      'packages/x/src/view.tsx',
    ])
  })
})

describe('licence copies (before publication)', () => {
  const MANIFEST = '{"license":"CECILL-C","files":["dist","README.md","LICENSE","LICENSE.fr"]}'
  let root = ''
  afterEach(() => rmSync(root, { recursive: true, force: true }))
  const put = (path: string, content: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), content)
  }

  it('accepts packages that ship byte-identical copies of both licence texts', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-licence-'))
    put('LICENSE', 'english\n')
    put('LICENSE.fr', 'français\n')
    put('packages/a/package.json', MANIFEST)
    put('packages/a/LICENSE', 'english\n')
    put('packages/a/LICENSE.fr', 'français\n')
    put('packages/notes/README.md', 'not a package\n')

    expect(await checkLicenceCopies(root)).toEqual([])
  })

  it('names a missing copy, a differing copy and a manifest that does not pack them', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-licence-'))
    put('LICENSE', 'english\n')
    put('LICENSE.fr', 'français\n')
    put('packages/a/package.json', MANIFEST)
    put('packages/a/LICENSE', 'english\n')
    put('packages/b/package.json', MANIFEST)
    put('packages/b/LICENSE', 'english, edited\n')
    put('packages/b/LICENSE.fr', 'français\n')
    put('packages/c/package.json', '{"license":"CECILL-C","files":["dist"]}')
    put('packages/c/LICENSE', 'english\n')
    put('packages/c/LICENSE.fr', 'français\n')

    expect(await checkLicenceCopies(root)).toEqual([
      { path: 'packages/a/LICENSE.fr', reason: 'is missing: copy LICENSE.fr from the root' },
      { path: 'packages/b/LICENSE', reason: 'differs from the root LICENSE: copy it again' },
      { path: 'packages/c/package.json', reason: '"files" must list "LICENSE" and "LICENSE.fr"' },
    ])
  })

  it('names a missing root text', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-licence-'))
    put('LICENSE', 'english\n')

    expect(await checkLicenceCopies(root)).toEqual([
      { path: 'LICENSE.fr', reason: 'is missing at the root' },
    ])
  })
})
