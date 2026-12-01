# ADR 0006 — Releases: packing, dependency ranges, provenance and approval

- **Status:** **Proposed** on 2026-12-01 at 22:09 CET (plan task P-T4), to be reviewed independently and then settled under the maintainer's rule of 10:36 (open to his veto). Accepting this ADR publishes nothing: every publication still waits for his explicit "yes" in the conversation (AGENTS.md), and the steps on npmjs.com and on GitHub that only his accounts can take are listed in section 7.
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `@belisama/core` and `@belisama/blocks` from their first publication, and every later package (`@belisama/vue`, `@belisama/ai`).
- **Sources:** [ADR 0001](0001-foundations.md) section 10 (releases: Changesets for versioning only, provenance "decided before the first publication"); [ADR 0002](0002-editing-foundation.md) section 2 (exact pins); [ADR 0004](0004-blocks-design.md) section 1 (blocks at core's exact versions); the maintainer's answers of 2026-11-30 at 16:36 (Q3: the first consumer depends on belisama package by package through npm); [facts §1o](../context/facts.md#1o-npm-publication-bun-and-changesets-checked-for-adr-0006-2026-12-01-2155-2210-cet) (research of 2026-12-01, sources and dates there); the packed-tarball gate of `b0f230a`.

## Context

The first consumer is to install `@belisama/core` and `@belisama/blocks` from npm (Q3). ADR 0001 left three things open until the first publication: the provenance mechanism, the registry account, and how a CI that "never publishes by itself" can still sign what is published. Preparing it (P-T4) raised three more questions: which tool rewrites the `workspace:` ranges, which ranges a published manifest should carry, and which version and tag come first.

The facts that decide (all in [facts §1o](../context/facts.md#1o-npm-publication-bun-and-changesets-checked-for-adr-0006-2026-12-01-2155-2210-cet)):

1. `bun pm pack` (Bun 1.4.5, tested offline) rewrites `workspace:*`, `workspace:^` and `workspace:~` in every dependency field. `npm pack` and `changeset publish` (which falls back to npm under Bun; issue #1468 still open) do not.
2. `bun publish` supports neither provenance nor npm trusted publishing (OIDC). `npm publish ./package.tgz` publishes a tarball made by another tool, with provenance, and reads the manifest inside it.
3. npm **trusted publishing** (generally available since 2025-07-31; npm CLI 11.5.1 or later, Node 22.14 or later) needs `id-token: write` and a GitHub-hosted runner, signs provenance automatically for a public package from a public repository, can be tied to one workflow file and one GitHub environment, but **can only be configured for a package that already exists** on the registry. Provenance itself only needs the OIDC token: a publication authenticated by a token, from GitHub Actions, with `--provenance`, is signed too. Legacy npm tokens are gone; granular tokens have an expiry date.
4. GitHub environments with **required reviewers** are available to public repositories on the free plan; the job does not start, and no OIDC token exists, before a reviewer approves.
5. Every ProseMirror-based library checked (`@tiptap/pm`, `prosemirror-markdown`, `@milkdown/prose`, `@remirror/pm`, `prosemirror-tables`) uses **caret ranges** on `prosemirror-*`; exact pins appear only inside one family. Two copies of `prosemirror-model` or `prosemirror-state` in one application break at run time ("multiple versions of prosemirror-model were loaded", "Adding different instances of a keyed plugin"), with reports from 2020 to 2026. Tiptap declares `@tiptap/core` as a **peer dependency** of its extensions.
6. On a package's first publication the registry sets `latest`, whatever `--tag` says; `npm install @scope/pkg` then installs that version, and a caret range such as `^0.1.0` does not match pre-releases.

## Decisions

### 1. Packing and publishing tools

- **Pack** with `bun pm pack`, in the pinned Bun image, after the gates. **Publish** the resulting tarball with `npm publish ./<tarball> --access public`, npm 11.5.1 or later, so that provenance and trusted publishing work.
- The tarball that is published is the tarball the gates checked: the release workflow packs once, prints each tarball's `sha512` integrity, checks it with `scripts/check-pack.ts`'s rules, and publishes those exact files.
- Changesets stays limited to `changeset` and `changeset version` (ADR 0001, section 10); `changeset publish` and `bun publish` are not used.

### 2. Dependency ranges in published manifests

- **`prosemirror-*`: caret ranges** (`^1.25.13`, the lower bound being the version tested) in `core` and `blocks`, instead of exact versions. The repository stays pinned: the committed lockfile and `--frozen-lockfile` fix every installed version, and the licence check reads that installed tree. What changes is what a consumer's package manager may choose: with carets it can share one copy of each ProseMirror module between belisama and the host (fact 5); with exact pins, a host that also depends on `prosemirror-model` at another patch version gets two copies and the errors above. This amends ADR 0002 section 2 and ADR 0004 section 1 ("at the exact versions core pins" becomes "with the same ranges as core"), and FR-G4 ("at exact versions" becomes "with a caret range whose lower bound is the locked version"). The dependency check enforces it.
- **`blocks` → `core`: a peer dependency**, `"@belisama/core": "workspace:^"` in the repository, packed as `^<version>`. A host passes `blocks`' definitions to the editor that its own `core` creates; a second copy of `core` would mean a second schema base and second plugin keys. A peer dependency makes the host install `core` itself, once (Tiptap does the same, fact 5). In `0.x` a caret range admits only the same minor version (`^0.1.0` is `>=0.1.0 <0.2.0`), which is exactly the breaking-change boundary of `0.x`. The same rule applies to every later package that extends `core` (`vue`, `ai`).
- The packed-tarball gate already refuses any `workspace:`, `link:`, `file:` or `catalog:` range left in a tarball, and checks that each `@belisama/*` range selects the version packed beside it.

### 3. Versions, changelog and tags

- **Lockstep versions** in `0.x`: one Changesets `fixed` group holds every published `@belisama/*` package, so they always carry the same version and a host never has to work out which `core` goes with which `blocks`.
- **No pre-release identifiers** in `0.x`: `0.y.z` already says "unstable" under semantic versioning, and a host's `^0.1.0` would not match `0.1.0-alpha.0` (fact 6). Breaking changes bump the minor version, fixes and additions the patch version.
- **The first version is `0.1.0`**, published on the `latest` tag (which the registry sets on a first publication anyway). The `next` tag is reserved for a pre-release, if one is ever needed.
- Each package has a `CHANGELOG.md` written by `changeset version` and shipped in its tarball. The README of each package keeps its status line truthful (pre-alpha until the maintainer accepts the milestones it covers).

### 4. Who publishes, and how it is approved

- **Only a workflow the maintainer starts and approves.** `.github/workflows/release.yml` runs on `workflow_dispatch` only, from `main` only. Its `pack` job has no secret and no `id-token`: it installs, runs every gate, packs, checks the tarballs and uploads them as an artifact. Its `publish` job uses the GitHub **environment `npm`**, whose protection rules require the maintainer's review and allow only the `main` branch; that job alone has `id-token: write`, downloads the artifact, checks each tarball's integrity against the one printed by `pack`, and publishes `core` before `blocks`.
- So CI still never publishes by itself (AGENTS.md): a publication needs his dispatch and then his approval, in addition to his "yes" in the conversation. The CI workflow (`ci.yml`) keeps refusing any publish command.
- The workflow check changes accordingly: a publish command is allowed only in `release.yml`, only when that workflow's only trigger is `workflow_dispatch`, only in a job that names an `environment`, and only as `npm publish ./<file>.tgz`; everything else it already checks (actions pinned by commit, images by digest, no Tiptap registry) still holds. A publish token is allowed only as `secrets.NPM_TOKEN` in that job, for the first publication (section 5).

### 5. Provenance from the first version

- Trusted publishing cannot be configured before a package exists (fact 3). Rather than publishing a first version without provenance or a placeholder version, the **first publication** of each package authenticates with a **granular npm token**: publish rights on the `@belisama` packages only, expiry of one day, stored as the secret `NPM_TOKEN` of the environment `npm` (never a repository secret). The workflow passes `--provenance`, so `0.1.0` is signed from GitHub Actions like every later version.
- Right after, the maintainer configures **trusted publishing** for each package (repository `belenos-org/belisama`, workflow `release.yml`, environment `npm`), sets each package to require two-factor authentication and refuse tokens, deletes the secret and revokes the token. From then on the `publish` job authenticates by OIDC only, and the workflow check refuses `NPM_TOKEN` again.
- `repository.url` in each manifest stays `git+https://github.com/belenos-org/belisama.git` with its `directory`, which provenance requires to match the repository.

### 6. Lifting `private`

- `"private": true` stays in every manifest until the maintainer says "yes" to the first publication. Lifting it, setting the first version and the changelog are then one commit, checked by the gates, before the release workflow runs.

### 7. What only the maintainer can do

In this order, once he has said "yes" to publishing:

1. Turn on two-factor authentication on his npm account if it is not on (publishing from the command line and the package settings require it).
2. Create the GitHub environment `npm` in `belenos-org/belisama` with himself as required reviewer and `main` as the only deployment branch, **before** any secret is added (a workflow that names a missing environment creates it without protection).
3. Create the one-day granular token and store it as that environment's `NPM_TOKEN`.
4. Dispatch the release workflow, check what `pack` printed, approve `publish`.
5. Configure trusted publishing for each package, require 2FA and refuse tokens, delete the secret, revoke the token.

## Options not chosen

- **`changeset publish` or `bun publish`.** The first leaves `workspace:` ranges under Bun; the second has no provenance and no OIDC (fact 2).
- **Publishing from the maintainer's workstation.** It works with 2FA, but gives no provenance and publishes a tarball that no gate on a clean runner produced.
- **A placeholder version** (`0.0.0`, or npm's staged publishing, which publishes a public `0.0.0-stage` placeholder for a new package) to configure trusted publishing before `0.1.0`: an empty version on the registry for no gain over a one-day token.
- **Staged publishing for every version** (the registry holds a version until the maintainer approves it with 2FA): a second approval on top of the GitHub environment. Worth adding later if the GitHub account is ever considered the weaker link; it needs npm 11.15 or later and 2FA.
- **Exact pins in published manifests** (the current ADR 0002 rule): reproducibility already comes from the lockfile, and exact pins cause the duplicate-copy failures of fact 5 in hosts.
- **`core` as a regular dependency of `blocks`**: it installs a second `core` whenever the host's version differs.

## Consequences

- New plan tasks under P-T4: ranges and peer dependency (dependency check, ADR amendments, lockfile); Changesets `fixed` group and changelogs; `release.yml` and the workflow-check change; a dry run of the release workflow up to the end of `pack` (the `publish` job cannot run without his approval). Then the commit that lifts `private` and sets `0.1.0`, after his "yes".
- The licence check keeps covering the locked tree; a consumer's own resolution may pick a later patch or minor of a `prosemirror-*` module. That residual risk (a licence change in a minor release of ProseMirror, MIT since 2015) is accepted and recorded.
- `@belisama/vue` and `@belisama/ai` follow the same rules when they are published: peer dependency on `core` (and `vue` for the adapter), caret ranges on third parties, the same workflow.
