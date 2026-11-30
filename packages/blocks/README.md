# @belisama/blocks

> **Status: pre-alpha, not published.** Milestone M2 is in progress ([plan](../../docs/context/plan.md#m2--specification), [ADR 0004](../../docs/decisions/0004-blocks-design.md)). This README grows with each block; until then, the package exports only its name.

## Purpose

The generic blocks of an article — a figure, a gallery, a quote with attribution and an embed — for the belisama editor, made only with the public extension API of `@belisama/core`. No network: images, links and players come from the host through ports.

## Install

```sh
npm install @belisama/core @belisama/blocks
```

## Minimal example

Written with the first block (M2-T5).

## API surface

| Name | Kind | Description |
|---|---|---|
| `packageName` | constant | `'@belisama/blocks'`. |

## Non-goals

- No upload, storage, resizing or image processing: the host's image picker returns addresses.
- No player, frame or remote request: an embed is a link unless the host's embed policy supplies an element.
- No product block (artwork, event, venue, review): those belong to the host, on the same public API.

## Licence

CeCILL-C v1.0. See [LICENSE](../../LICENSE).
