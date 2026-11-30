// SPDX-License-Identifier: CECILL-C
// FR-H3 probe, run in a child process with no DOM: imports the built HTML entry by package name,
// renders a document and prints the DOM globals seen, the HTML and the globals the import added.
const before = new Set(Reflect.ownKeys(globalThis))
const dom = ['document', 'window', 'HTMLElement', 'Node'].filter((name) => name in globalThis)
const { renderHTML } = await import('@belisama/core/html')
const html = renderHTML({
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title & <more>' }] },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'site',
          marks: [{ type: 'link', attrs: { href: 'https://example.org/', title: null } }],
        },
      ],
    },
  ],
})
const added = Reflect.ownKeys(globalThis)
  .filter((key) => !before.has(key))
  .map(String)
console.log(JSON.stringify({ dom, html, added }))

export {}
