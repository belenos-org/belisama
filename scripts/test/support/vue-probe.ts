// SPDX-License-Identifier: CECILL-C
// FR-VU8 probe, run in a child process with no DOM: imports Vue, then the built `@belisama/vue` by
// package name, renders `BelisamaEditor` alone, then beside `useSlashMenu` and `BelisamaSlashMenu`,
// to strings, and prints the DOM globals seen, the globals the package's import added and what the
// server HTML holds.
const dom = ['document', 'window', 'HTMLElement', 'Node'].filter((name) => name in globalThis)
const { createSSRApp, h } = await import('vue')
const { renderToString } = await import('vue/server-renderer')
const before = new Set(Reflect.ownKeys(globalThis))
const { BelisamaEditor, BelisamaSlashMenu, useSlashMenu } = await import('@belisama/vue')
const added = Reflect.ownKeys(globalThis)
  .filter((key) => !before.has(key))
  .map(String)
const doc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }],
}
const html = await renderToString(
  createSSRApp({ render: () => h(BelisamaEditor, { modelValue: doc }) }),
)
const withMenu = await renderToString(
  createSSRApp({
    setup() {
      const menu = useSlashMenu()
      return () => [
        h(BelisamaEditor, { ...menu.bind, modelValue: doc }),
        h(BelisamaSlashMenu, { menu }),
      ]
    },
  }),
)
console.log(
  JSON.stringify({
    dom,
    added,
    id: /\sid="[^"]+"/.test(html),
    editor: html.includes('contenteditable'),
    // the menu has no state before an editor is ready: beside the editor, it renders nothing
    menu: withMenu.includes('<div id=') && !withMenu.includes('listbox'),
  }),
)

export {}
