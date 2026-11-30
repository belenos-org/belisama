// SPDX-License-Identifier: CECILL-C
// Image sources (M2-T2; ADR 0004, section 2): resource attributes, the image check on every path,
// `imageProtocols`, and the public validity check `nodeRefusal`.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { renderHTML } from '../src/html.ts'
import {
  ConfigurationError,
  type Definition,
  DocumentError,
  defineNode,
  nodeRefusal,
} from '../src/index.ts'
import { setMarkdown } from '../src/markdown.ts'
import { closeAll, doc, open, p } from './support/editing.ts'
import { UNSAFE_URLS } from './support/fixtures.ts'
import { testCaption, testImage, testSource } from './support/test-image.ts'

afterEach(closeAll)

const extensions = [testImage, testCaption]
const image = (src: string, alt = 'A cat') => ({ type: 'test_image', attrs: { src, alt } })

const ALLOWED_SOURCES = [
  'https://example.org/a.png',
  'http://example.org/a.png',
  '/images/a.png',
  'a.png',
  'data:image/png;base64,iVBORw0KGgo=',
  'DATA:IMAGE/JPEG;base64,AAAA',
  'data:image/gif,GIF89a',
  'data:image/webp;charset=utf-8;base64,AAAA',
]
const HOSTILE_SOURCES = [
  ...UNSAFE_URLS,
  'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  'data:image/avif;base64,AAAA',
  'data:image/pngx,AAAA',
  'data:image/png',
  'data:text/html,<script>alert(1)</script>',
  '%64ata:text/html,x',
  'https://example.org/\uFFFD.png',
  ' https://example.org/a.png',
  'blob:https://example.org/0b6f',
]

const refused = (definition: Definition, reason: RegExp) => {
  expect(() => open(doc(p('x')), { extensions: [definition] })).toThrow(ConfigurationError)
  expect(() => open(doc(p('x')), { extensions: [definition] })).toThrow(reason)
}

describe('FR-R1: resource attributes', () => {
  it('FR-R1: a definition that declares src as an image resource renders it on img', () => {
    const editor = open(doc(image('/a.png'), p('x')), { extensions })
    expect(editor.view.dom.querySelector('img')?.getAttribute('src')).toBe('/a.png')
  })

  it('FR-R1: refuses src from a definition without resources, on another tag, and srcset', () => {
    refused(
      defineNode({
        name: 'plain_image',
        spec: { group: 'block', atom: true, toDOM: () => ['img', { src: '/a.png' }] },
        markdown: 'fenced',
      }),
      /plain_image: .*"src"/,
    )
    for (const tag of ['div', 'image', 'IMG', 'iframe']) {
      refused(
        defineNode({
          name: 'odd_image',
          spec: { group: 'block', atom: true, toDOM: () => [tag, { src: '/a.png' }] },
          resources: { src: 'image' },
          markdown: 'fenced',
        }),
        /odd_image: /,
      )
    }
    refused(
      defineNode({
        name: 'set_image',
        spec: {
          group: 'block',
          atom: true,
          attrs: { src: { default: '/a.png' } },
          toDOM: () => ['img', { srcset: '/a.png 2x' }],
        },
        resources: { src: 'image' },
        markdown: 'fenced',
      }),
      /set_image: .*"srcset"/,
    )
    refused(
      defineNode({
        name: 'bad_kind',
        spec: {
          group: 'block',
          atom: true,
          attrs: { src: { default: '/a.png' } },
          toDOM: () => ['hr'],
        },
        resources: { src: 'video' } as never,
        markdown: 'fenced',
      }),
      /bad_kind: .*resources/,
    )
    refused(
      defineNode({
        name: 'no_attr',
        spec: { group: 'block', atom: true, toDOM: () => ['hr'] },
        resources: { src: 'image' },
        markdown: 'fenced',
      }),
      /no_attr: .*"src"/,
    )
  })

  it('FR-R1: a node with required attributes is checked at its first render', () => {
    const late = defineNode({
      name: 'late_image',
      spec: {
        group: 'block',
        atom: true,
        attrs: { src: {} },
        toDOM: () => ['img', { src: '/a.png' }],
      },
      markdown: 'fenced',
    })
    const editor = open(doc(p('x')), { extensions: [late] })
    expect(() =>
      editor.setJSON(doc({ type: 'late_image', attrs: { src: '/a.png' } }, p('x'))),
    ).toThrow(ConfigurationError)
  })
})

describe('FR-R2: one image check on every path', () => {
  it('FR-R2: allowed sources load, insert, paste, import and render', () => {
    for (const src of ALLOWED_SOURCES) {
      const editor = open(doc(p('x')), { extensions })
      expect(editor.setJSON(doc(image(src), p('x'))), src).toBe('done')
      expect(editor.run('insertTestImage', { src, alt: 'A' }), src).toBe('done')
      expect(renderHTML(doc(image(src)), { extensions }), src).toContain('<img src="')
      editor.setJSON(doc(p('x')))
      editor.view.pasteHTML(`<img src="${src}" alt="Pasted">`)
      expect(JSON.stringify(editor.getJSON()), src).toContain('"Pasted"')
      closeAll()
    }
  })

  it('FR-R2: hostile sources are refused by JSON load, commands, paste, Markdown and the renderer', () => {
    for (const src of HOSTILE_SOURCES) {
      const editor = open(doc(p('Start')), { extensions })
      const before = JSON.stringify(editor.getJSON())
      expect(() => editor.setJSON(doc(image(src), p('x'))), JSON.stringify(src)).toThrow(
        DocumentError,
      )
      expect(editor.run('insertTestImage', { src, alt: 'A' }), JSON.stringify(src)).toBe('refused')
      expect(JSON.stringify(editor.getJSON())).toBe(before)
      editor.view.pasteHTML(
        `<p>before</p><img src="${src.replace(/"/g, '&quot;')}" alt="Pasted"><p>after</p>`,
      )
      const pasted = JSON.stringify(editor.getJSON())
      expect(pasted, JSON.stringify(src)).not.toContain('test_image')
      expect(pasted).toContain('after')
      const fence = `\`\`\`belisama:test_image\n${JSON.stringify({ attrs: { src, alt: 'A' } })}\n\`\`\``
      setMarkdown(editor, `${fence}\n\nafter`)
      expect(JSON.stringify(editor.getJSON()), JSON.stringify(src)).not.toContain('"test_image"')
      expect(() => renderHTML(doc(image(src)), { extensions }), JSON.stringify(src)).toThrow(
        DocumentError,
      )
      closeAll()
    }
  })

  it('FR-R2: the renderer and the editor check the src that toDOM writes, not only the attribute', () => {
    const computed = defineNode({
      name: 'computed_image',
      spec: {
        group: 'block',
        atom: true,
        attrs: { src: { default: '/a.png' } },
        toDOM: () => ['img', { src: 'javascript:alert(1)' }],
      },
      resources: { src: 'image' },
      markdown: 'fenced',
    })
    expect(() => open(doc(p('x')), { extensions: [computed] })).toThrow(ConfigurationError)
    expect(() =>
      renderHTML(doc({ type: 'computed_image', attrs: { src: '/a.png' } }), {
        extensions: [computed],
      }),
    ).toThrow(/computed_image/)
  })
})

describe('FR-R3: imageProtocols', () => {
  it('FR-R3: a scheme added by the host passes everywhere', () => {
    const src = 'blob:https://example.org/0b6f'
    const options = { extensions, imageProtocols: ['blob'] }
    const editor = open(doc(p('x')), options)
    expect(editor.setJSON(doc(image(src), p('x')))).toBe('done')
    expect(renderHTML(doc(image(src)), options)).toContain(`src="${src}"`)
    setMarkdown(
      editor,
      `\`\`\`belisama:test_image\n${JSON.stringify({ attrs: { src, alt: 'A' } })}\n\`\`\``,
    )
    expect(JSON.stringify(editor.getJSON())).toContain(src)
  })

  it('FR-R3: refuses schemes that run code or read files, and malformed options', () => {
    for (const imageProtocols of [
      ['javascript'],
      ['data'],
      ['FILE'],
      ['vbscript'],
      ['a:b'],
      'blob',
    ]) {
      const options = { extensions, imageProtocols } as never
      expect(() => open(doc(p('x')), options), JSON.stringify(imageProtocols)).toThrow(
        ConfigurationError,
      )
      expect(() => renderHTML(doc(p('x')), options)).toThrow(/imageProtocols/)
    }
  })
})

describe('FR-V1: nodeRefusal', () => {
  it('FR-V1: gives null for a valid node and the named reason otherwise, as setJSON', () => {
    const editor = open(doc(p('x')), { extensions })
    const { schema } = editor.view.state
    expect(nodeRefusal(schema.nodeFromJSON(image('/a.png')))).toBeNull()
    expect(nodeRefusal(schema.nodeFromJSON(image('javascript:x')))).toMatch(
      /^test_image: src is not an allowed image source/,
    )
    expect(nodeRefusal(schema.nodeFromJSON(doc(p('a'), image('file:///x'))))).toMatch(
      /^test_image:/,
    )
    const broken = schema.nodes.doc?.create(null, [schema.text('loose')])
    expect(broken && nodeRefusal(broken)).toMatch(/content/i)
  })
})

describe('FR-R4: link attributes', () => {
  const sourced = [testSource]
  const source = (url: unknown) => ({ type: 'test_source', attrs: { url } })
  const fence = (url: unknown) =>
    `\`\`\`belisama:test_source\n${JSON.stringify({ attrs: { url } })}\n\`\`\``

  it('FR-R4: allowed link targets, and no target, load, insert, paste, import and render', () => {
    for (const url of ['https://example.org/a', 'mailto:a@example.org', '/a', '#part', null]) {
      const editor = open(doc(p('x')), { extensions: sourced })
      expect(editor.setJSON(doc(source(url), p('x'))), String(url)).toBe('done')
      expect(editor.run('insertTestSource', { url })).toBe('done')
      setMarkdown(editor, fence(url))
      expect(editor.getJSON().content?.[0]).toEqual(source(url))
      const html = renderHTML(doc(source(url)), { extensions: sourced })
      expect(html).toBe(
        url === null
          ? '<a class="test-source">source</a>'
          : `<a class="test-source" href="${url}">source</a>`,
      )
      closeAll()
    }
  })

  it('FR-R4: hostile targets are refused like links on every path', () => {
    for (const url of [...UNSAFE_URLS, 'https://example.org/\uFFFD', 'tel:+33100000000', 3]) {
      const editor = open(doc(p('Start')), { extensions: sourced })
      const before = JSON.stringify(editor.getJSON())
      expect(() => editor.setJSON(doc(source(url))), JSON.stringify(url)).toThrow(DocumentError)
      expect(editor.run('insertTestSource', { url }), JSON.stringify(url)).toBe('refused')
      expect(JSON.stringify(editor.getJSON())).toBe(before)
      if (typeof url === 'string') {
        editor.view.pasteHTML(
          `<p>before</p><a class="test-source" href="${url.replace(/"/g, '&quot;')}">s</a><p>after</p>`,
        )
        expect(JSON.stringify(editor.getJSON()), JSON.stringify(url)).not.toContain('test_source')
      }
      setMarkdown(editor, `${fence(url)}\n\nafter`)
      expect(JSON.stringify(editor.getJSON()), JSON.stringify(url)).not.toContain('"test_source"')
      expect(() => renderHTML(doc(source(url)), { extensions: sourced })).toThrow(DocumentError)
      closeAll()
    }
  })

  it('FR-R4: the schemes follow linkProtocols; a link attribute gives no right to write src', () => {
    const url = 'tel:+33100000000'
    const options = { extensions: sourced, linkProtocols: ['tel'] }
    const editor = open(doc(p('x')), options)
    expect(editor.setJSON(doc(source(url)))).toBe('done')
    expect(renderHTML(doc(source(url)), options)).toContain(`href="${url}"`)
    refused(
      defineNode({
        name: 'linked_image',
        spec: {
          group: 'block',
          atom: true,
          attrs: { url: { default: '/a.png' } },
          toDOM: (node) => ['img', { src: node.attrs.url }],
        },
        resources: { url: 'link' },
        markdown: 'fenced',
      }),
      /linked_image: .*"src"/,
    )
  })
})
