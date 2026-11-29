# @belisama/core

> **Status: pre-alpha, not published.** This package is a placeholder that sets up the workspace, type-checking and tests. The editing engine arrives in milestone M1, on the foundation chosen by the M0 spike (ADR 0002).

## Purpose

`@belisama/core` will hold the base schema, commands, plugins (history, input rules, paste cleaning, headless slash menu), JSON and Markdown serialisation, HTML output and the extension API for custom blocks. It uses only the DOM, ProseMirror and its own code.

## Install

Not published yet. Once it is published:

```sh
bun add @belisama/core
```

## Minimal example

```ts
import { packageName } from '@belisama/core'

console.log(packageName) // '@belisama/core'
```

## API surface

| Export | Kind | Description |
|---|---|---|
| `packageName` | `'@belisama/core'` constant | The npm name of the package. A placeholder until the M1 API exists. |

## Non-goals

- No framework: no Vue, no React. Framework code belongs in adapter packages.
- No `node:*` imports and no runtime-specific globals (`process`, `Buffer`, `Bun`).
- No network call, no telemetry, no AI client.
- No business rules: belisama provides mechanisms, and applications decide policies.

## Licence

CeCILL-C v1.0 (`CECILL-C`). See the repository's `LICENSE` file.
