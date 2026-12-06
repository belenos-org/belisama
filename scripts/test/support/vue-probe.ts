// SPDX-License-Identifier: CECILL-C
// FR-VU8 probe, run in a child process with no DOM: imports Vue, then the built `@belisama/vue` by
// package name, renders `BelisamaEditor` alone, then beside `useSlashMenu` and `BelisamaSlashMenu`,
// then beside the selection toolbar and `@belisama/vue/block-actions`'s handle and menu, to strings, and prints the DOM globals seen, the globals the package's import added and what the
// server HTML holds.
const dom = ['document', 'window', 'HTMLElement', 'Node'].filter((name) => name in globalThis)
const { createSSRApp, h } = await import('vue')
const { renderToString } = await import('vue/server-renderer')
const before = new Set(Reflect.ownKeys(globalThis))
const {
  BelisamaEditor,
  BelisamaSelectionToolbar,
  BelisamaSlashMenu,
  useSelectionToolbar,
  useSlashMenu,
} = await import('@belisama/vue')
const { BelisamaBlockHandle, BelisamaBlockMenu, useBlockActions } = await import(
  '@belisama/vue/block-actions'
)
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
const withBlocks = await renderToString(
  createSSRApp({
    setup() {
      const toolbar = useSelectionToolbar({ bold: ['toggleStrong'] })
      const actions = useBlockActions()
      return () => [
        h(BelisamaEditor, {
          ...toolbar.bind,
          modelValue: doc,
          options: { features: [actions.feature] },
        }),
        h(BelisamaSelectionToolbar, { toolbar, label: 'Selection' }),
        h(BelisamaBlockHandle, { actions }),
        h(BelisamaBlockMenu, { actions }),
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
    menu: withMenu === `<!--[-->${html}<!---->${'<!--]-->'}`,
    // nor do the selection toolbar, with no focus, and the block handle and menu, with no state
    blocks: withBlocks === `<!--[-->${html}<!----><!----><!---->${'<!--]-->'}`,
  }),
)

export {}
