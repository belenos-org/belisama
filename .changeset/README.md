# Changesets

Every change to a package's public behaviour or API adds a changeset:

```sh
bunx changeset
```

While the packages are below `1.0.0`, a breaking change is a `minor` changeset, never `major`: Changesets would turn `major` on `0.1.0` into `1.0.0`. `scripts/check-changesets.ts` refuses it (ADR 0006, section 3). `@belisama/core` and `@belisama/blocks` form one `fixed` group: they always carry the same version. `@belisama/ai` and `@belisama/vue` are in the `ignore` list until their own release (ADR 0005, ADR 0008 section 7): a changeset names ignored packages alone or not at all, since `changeset version` refuses a changeset that mixes an ignored package with a versioned one, and the same script refuses it before then.

Releases use `changeset version` followed by `bun install` to refresh `bun.lock`. `changeset publish` is never used. Publication follows [ADR 0006](../docs/decisions/0006-releases.md): the maintainer's explicit approval, then the release workflow, which he dispatches and approves; CI never publishes by itself. No package is published before then.
