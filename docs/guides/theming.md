# Theming

belisama styles only what it renders — the editable area, the classes it gives the slash menu's listbox and options, the blocks — and leaves the look of your toolbar, dialogs and content to you. Its stylesheets expose a contract of CSS custom properties; the full list of tokens, with their light and dark defaults, is in [core's README](../../packages/core/README.md#theming).

## Load the stylesheets

<!-- example-prelude
-->
```ts
import '@belisama/core/style.css'
import '@belisama/blocks/style.css' // only if you use the blocks
```

Every rule sits in `@layer belisama`, so any unlayered rule of yours wins without `!important`.

## Map your brand onto the semantic tokens

Set the semantic tokens from your own brand tokens, on `:root` or on any element that wraps an editor:

```css
:root {
  color-scheme: light dark; /* follow the system; `light` or `dark` forces one */
  --belisama-color-accent: light-dark(#0f5132, #7fd1a8);
  --belisama-color-on-accent: light-dark(#ffffff, #062016);
  --belisama-color-raised: light-dark(#ffffff, #1b1f1d);
  --belisama-radius: 0.5rem;
}
```

- `light-dark()` needs Chrome 123, Firefox 120 or Safari 17.5. For older browsers, repeat plain light values inside `@supports not (color: light-dark(#000, #fff)) { :root { … } }`, as belisama's own stylesheet does; otherwise a token holding an unsupported function is invalid where it is read.
- Give each token a plain value or one of **your** variables. Do not define a belisama token from another belisama token on `:root`: a custom property resolves where it is declared, so a brand set on an inner element would not reach it.
- Check contrast yourself when you change colours: text at least 4.5:1, control boundaries and focus indicators at least 3:1 (WCAG 2.2 AA). The defaults meet AA in light and dark.
- Two editors on one page may carry two brands: tokens inherit, so put each brand on the element that wraps its editor.

## Tune one component

Component tokens (`--belisama-menu-*`, `--belisama-active-*`) are not declared by belisama; its rules read them with the semantic token as fallback. Set one to change a single component:

```css
.article-editor {
  --belisama-menu-shadow: none;
  --belisama-active-background: light-dark(#e7f1ec, #21352b);
  --belisama-active-color: inherit;
}
```

## Touch targets

`--belisama-target-size` (default `44px`) is the minimum **height** of the controls belisama styles, such as slash-menu options and the figure's fields; their width follows their content and container, so give your menu renderer's options a width of at least the same value if they can be narrow. You may lower it to `24px`, the WCAG 2.2 AA minimum, under your own responsibility; your toolbar and dialogs should follow the same token so that the page stays consistent.

## Your own kit

belisama has no UI kit, by design: the Vue adapter stays thin and the styled components live in your application (decision of 2026-11-30). Build your toolbar and menu renderer from your design system, read the same tokens for colours, radius, focus and target size, and apply the attributes belisama gives you (`MenuState.attributes`, `MenuItem.attributes`) so that roles and states stay right.
