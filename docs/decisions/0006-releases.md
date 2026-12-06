# ADR 0006 — Releases: packing, dependency ranges, provenance and approval

- **Status:** **Accepted** on 2026-12-01 at 22:17 CET by the agent under the maintainer's rule of 10:36, open to his veto. Proposed at 22:09 (commit `8dd1fc9`, plan task P-T4); revised after an independent review (delegated, read-only, 22:15: accept with findings, no blocker, 6 major, 8 minor, 6 nits, all answered in [Review](#review)). **Accepting this ADR publishes nothing**: every publication still waits for the maintainer's explicit "yes" in the conversation (AGENTS.md), and the steps that only his accounts can take are listed in section 8.
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `@belisama/core` and `@belisama/blocks` from their first publication, and every later package (`@belisama/vue`, `@belisama/ai`).
- **Sources:** [ADR 0001](0001-foundations.md) sections 9 and 10; [ADR 0002](0002-editing-foundation.md) section 2; [ADR 0004](0004-blocks-design.md) section 1; the maintainer's answers of 2026-11-30 at 16:36 (Q3: the first consumer depends on belisama package by package through npm); [facts §1o](../context/facts.md#1o-npm-publication-bun-and-changesets-checked-for-adr-0006-2026-12-01-2155-2210-cet); the packed-tarball gate of `b0f230a`.

## Context

The first consumer is to install `@belisama/core` and `@belisama/blocks` from npm (Q3). ADR 0001 left the provenance mechanism and the registry account open until the first publication, with a CI that "never publishes by itself". Preparing it (P-T4) raised more questions: which tool rewrites the `workspace:` ranges, which ranges a published manifest carries, which version and tag come first, and how the first version can carry provenance.

The facts that decide (sources in [facts §1o](../context/facts.md#1o-npm-publication-bun-and-changesets-checked-for-adr-0006-2026-12-01-2155-2210-cet)):

1. `bun pm pack` (Bun 1.4.5, tested offline) rewrites `workspace:*`, `workspace:^` and `workspace:~` in every dependency field. `npm pack` and `changeset publish` (which falls back to npm under Bun; issue #1468 still open) do not.
2. `bun publish` supports neither provenance nor npm trusted publishing (OIDC). `npm publish ./package.tgz` publishes a tarball made by another tool, with provenance, from the manifest inside it, and runs no lifecycle script.
3. npm **trusted publishing** (npm CLI 11.5.1 or later) needs `id-token: write` and a GitHub-hosted runner, signs provenance automatically for a public package from a public repository, can be tied to one workflow file and one GitHub environment, **can only be configured for a package that already exists**, and a new configuration **expires if no publication succeeds within two days**. Provenance itself only needs the OIDC token: a publication authenticated by a token, from GitHub Actions, with `--provenance`, is signed too.
4. npm tokens: legacy tokens are gone; a granular token needs the **"Bypass 2FA"** option to publish for an account that has two-factor authentication, and "the ability to publish new package versions directly with a granular access token will be removed in **January 2027**" ([docs](https://docs.npmjs.com/about-access-tokens), read at 22:15). **Staged publishing** (npm 11.15 or later) queues a version for the maintainer's approval with 2FA; for a new package it first publishes a public `0.0.0-stage` placeholder.
5. GitHub environments with **required reviewers** are available to public repositories on the free plan; the job does not start, and no OIDC token exists, before a reviewer approves. A workflow that names a missing environment creates it **without** protection, and "allow administrators to bypass" is on by default.
6. Every ProseMirror-based library checked (`@tiptap/pm`, `prosemirror-markdown`, `@milkdown/prose`, `@remirror/pm`, `prosemirror-tables`) uses **caret ranges** on `prosemirror-*`. Two copies of `prosemirror-model` or `prosemirror-state` in one application break at run time ("multiple versions of prosemirror-model were loaded", "Adding different instances of a keyed plugin"), with reports from 2020 to 2026. Tiptap declares `@tiptap/core` as a **peer dependency** of its extensions.
7. Observed on the registry (no written rule found): a package's first publication sets `latest`, whatever `--tag` says. A caret range such as `^0.1.0` does not match pre-releases.
8. The pinned Node 22 image ships npm 10.9.9; `node:24-slim` ships Node 24.23.0 with npm 11.21.3 (checked at 22:15).

## Decisions

### 1. Packing and publishing tools

- **Pack** with `bun pm pack`, in the pinned Bun image, after the gates. **Publish** the resulting tarball with `npm publish ./<tarball> --access public`, from a pinned Node 24 image (npm 11.21 or later), so that provenance, trusted publishing and staged publishing are all available.
- **The published tarball is the checked tarball.** `scripts/check-pack.ts` gains `--out <dir>` to keep the tarballs it checked, and a `--release` mode that also requires a version other than `0.0.0`, `private` absent or false, and `CHANGELOG.md` in the tarball. The release workflow packs once, prints each tarball's name, version, file list, ranges and `sha512` integrity, and publishes those exact files.
- Changesets stays limited to `changeset` and `changeset version` (ADR 0001, section 10); `changeset publish` and `bun publish` are not used.

### 2. Dependency ranges in published manifests

- **`prosemirror-*`: caret ranges** whose lower bound is the version in `bun.lock` (`^1.25.13`), in `core` and `blocks`, instead of exact versions. The repository stays pinned: the committed lockfile and `--frozen-lockfile` fix every installed version, and the licence check reads that tree. What changes is what a host's package manager may choose: with carets it can share one copy of each ProseMirror module between belisama and the host (fact 6); with exact pins, a host that also depends on `prosemirror-model` at another patch gets two copies and the errors above.
- **The dependency check** replaces "exact version" by "a caret range whose lower bound is the version locked in `bun.lock`", for third parties in every published package; `bunfig.toml` drops `exact = true`; the `dependency-graph.json` comment says so.
- **`@belisama/*` edges are peer dependencies**: `blocks` → `core` is `"@belisama/core": "workspace:^"` in `peerDependencies` (packed as `^<version>`), never in `dependencies`; the same holds later for `vue` and `ai`. A host passes `blocks`' definitions to the editor that its own `core` creates; a second copy of `core` means a second schema base and second plugin keys. In `0.x` a caret range admits only the same minor version, the breaking-change boundary of `0.x`. The check refuses an `@belisama/*` package in `dependencies`. The workspace still resolves `core` for `blocks`' own build and tests through the root `devDependencies` (checked in the pinned image when it is implemented).
- **What a host sees.** npm 7+, pnpm and Bun install peers; Yarn does not, so each README's install line names every package it needs (`npm install @belisama/core @belisama/blocks`) and says that they are upgraded together; upgrading `core` alone across a minor version gives a peer conflict, which is the intended signal.
- The packed-tarball gate already refuses any `workspace:`, `link:`, `file:` or `catalog:` range left in a tarball, and checks that each `@belisama/*` range selects the version packed beside it.

### 3. Versions, changelog, tags

- **Lockstep versions** in `0.x`: one Changesets `fixed` group holds every published `@belisama/*` package.
- **No pre-release identifiers** in `0.x`: `0.y.z` already says "unstable", and a host's `^0.1.0` would not match `0.1.0-alpha.0` (fact 7). **A breaking change is recorded as a `minor` changeset, never `major`**, because Changesets would turn `major` on `0.1.0` into `1.0.0`; a check refuses `major` in `.changeset/*.md` while the version is below `1.0.0`. Fixes and additions are `patch`.
- **The first version is `0.1.0`**, on `latest` (which a first publication sets anyway). The `next` tag is reserved for a pre-release, if one is ever needed.
- Each package ships a `CHANGELOG.md` written by `changeset version`: `files` lists it, and the release mode of the tarball gate requires it.
- **Git tags and GitHub releases**: one annotated tag `v<version>` on the release commit, pushed with the maintainer's approval (tagging is on the AGENTS.md approval list); no GitHub release object is required.

### 4. The release workflow

- **`.github/workflows/release.yml`**, triggered by `workflow_dispatch` only, with an input `publish` (boolean, default `false`). Top-level `permissions: {}`.
- **Job `pack`** (`if: github.ref == 'refs/heads/main'`, `contents: read`, no secret, no `id-token`, checkout with `persist-credentials: false`, no Actions cache): installs, runs every gate (`scripts/ci-local.sh all`), packs with `check-pack.ts --release --out`, prints the summary of section 1, uploads the tarballs as an artifact and exposes their integrities as job outputs.
- **Job `publish`** (`needs: pack`, `if: inputs.publish && github.ref == 'refs/heads/main'`, `environment: npm`, `permissions: { id-token: write }` and nothing else), in a Node 24 container pinned by digest, run directly on the GitHub-hosted runner (not through `ci-local.sh`, whose containers would hide the OIDC variables): no checkout, no install, no cache; downloads the artifact, compares each `sha512` with `needs.pack.outputs`, skips a version already on the registry (so that a rerun after a partial failure is safe), publishes `core` before `blocks`, then compares `npm view <name>@<version> dist.integrity` with the printed value.
- Without `publish: true` the workflow is a dry run that never reaches the environment, so dispatching it before the environment exists cannot create an unprotected one.
- So CI still never publishes by itself: a publication needs the maintainer's "yes" in the conversation, his dispatch with `publish: true`, and his approval of the environment. `ci.yml` keeps refusing any publish command.

### 5. The workflow check (amends ADR 0001, section 9)

ADR 0001 section 9 forbids any publish command in a workflow. It now allows one place, under these checks:

- The push and pull-request triggers and the DCO job remain required for `ci.yml`, not for `release.yml`.
- The check reads each workflow's jobs by indentation (a small reader for the subset of YAML the workflows use, with only `node:*` APIs so that it runs under Bun and Node), not line by line.
- In `release.yml`: the only trigger is `workflow_dispatch`; top-level `permissions` is `{}`; `id-token: write` and `environment: npm` appear only in the job named `publish`; that job has `if:` testing `inputs.publish`; its only publish command is `npm publish ./<file>.tgz`.
- Everywhere else, including every other workflow, the scripts in `scripts/` and every `package.json` `scripts` field: no publish command, no `id-token: write`, no Tiptap registry.
- No publish token anywhere, the `publish` job included, since trusted publishing is on (note of 2026-12-06 in section 6): no name containing `NPM_TOKEN`, `NODE_AUTH_TOKEN` or `TIPTAP_PRO_TOKEN`, no `_authToken`, `NPM_CONFIG_USERCONFIG` or `NPM_CONFIG__AUTH`, and no secret at all in `release.yml`. Actions stay pinned by commit and images by digest.

### 6. Provenance from the first version

- Trusted publishing cannot be configured before a package exists (fact 3). The **first publication** of each package therefore authenticates with a **granular npm token**: "read and write" on the `@belisama` scope (the packages do not exist yet), "Bypass 2FA" on (otherwise a 2FA account cannot publish with it), expiry of one day, stored as the secret `NPM_TOKEN` of the environment `npm` only. The `publish` job passes `--provenance`, so `0.1.0` is signed from GitHub Actions like every later version. The token reaches npm in the `publish` job only: the job writes a user configuration in `$RUNNER_TEMP` holding the line `//registry.npmjs.org/:_authToken=${NPM_TOKEN}` (npm expands the variable when it reads the file, so the token itself is never written) and points `NPM_CONFIG_USERCONFIG` to it.
- **Deadline.** npm removes direct publication with a granular token in January 2027 (fact 4). If the first publication slips past it, the fallback is **staged publishing** from the same job (`npm stage publish`, approved by the maintainer on npmjs.com with 2FA), which leaves a public `0.0.0-stage` placeholder; publishing from his workstation without provenance stays the last resort. Either fallback is recorded when used.
- **After the first publication**, the maintainer sets each package to require 2FA and refuse tokens, deletes the secret and revokes the token at once. Because a trusted-publisher configuration expires two days after its creation unless a publication succeeds, he configures it (repository `belenos-org/belisama`, workflow `release.yml`, environment `npm`) **only when the next release is ready**, and that release is published within the two days; from then on the `publish` job uses OIDC only, and the workflow check refuses `NPM_TOKEN` again.
- **Note of 2026-12-06.** `0.2.0` was published by trusted publishing (OIDC), without a token (run 47700774283). The `publish` job lost its token branch, and the workflow check now refuses `NPM_TOKEN`, in any case, in every workflow, the `publish` job included. The environment `npm` and the repository hold no secret any more. The packages' "require 2FA and disallow tokens" stays deferred with 2FA (note of 2026-12-02).
- `repository.url` in each manifest stays `git+https://github.com/belenos-org/belisama.git` with its `directory`, which provenance requires to match the repository.

### 7. Lifting `private`

- `"private": true` stays in every manifest until the maintainer says "yes" to the first publication. Lifting it, the first version (`changeset version`) and the changelogs are then one commit, checked by the gates, pushed with his approval, before the release workflow runs.
- **Note of 2026-12-02 (10:56), after the judge of M5** (settled by the agent under the rule of 10:36, open to the maintainer's veto). A package that imports a sub-path of another `@belisama` package must never be released against a version of it that lacks the sub-path: `@belisama/ai` imports `@belisama/core/suggestions` and `@belisama/core/dictation`, which the `0.1.0` release candidate of `core` does not export, while `ai` packed today declares `"@belisama/core": "^0.1.0"`. The release mode of the tarball gate (`checkReleaseDependencies`, `scripts/lib/pack.ts`) therefore refuses, for each released package: an `@belisama/*` dependency not packed in the same release; a range whose lowest admitted version is not the release's own version (with the lockstep check, it is then also the version packed beside it, so never an older, already published one); and an import of an `@belisama/*` sub-path that the tarball packed beside it does not export. With the `fixed` group, `changeset version` moves a dependent and its dependencies to one new version, so the dependency's tarball is the one published with it, and the consumer import and type-check of the gate run against it. It changes nothing for `core` and `blocks` at `0.1.0`: on `release/0.1.0` the gate gives 0 violations and the same two integrities. Residual: a version edited by hand rather than by `changeset version` could still reuse a published number; versions are only moved by `changeset version`.

### 8. What only the maintainer can do

> **Note of 2026-12-02, 12:56.** The maintainer keeps two-factor authentication off on npm for now: step 1's 2FA and step 6's package-level "require 2FA and refuse tokens" are deferred ([decisions](../context/decisions.md)). At his request the agent ran steps 3 and 5 with `gh`; the token of step 4 needs his npm password.

Once he has said "yes" to publishing, in this order:

1. Log in to npm again (`npm login`; the session token was invalid on 2026-12-01) so that the agent can check his membership of the `belisama` organisation (`npm org ls belisama`, plan P-T2); turn on two-factor authentication on his npm account if it is off.
2. Turn on two-factor authentication on his GitHub account, which becomes the root of trust of the release (recommended; `belenos-org` does not require it yet, his choice of 2026-12-01).
3. Create the GitHub environment `npm` in `belenos-org/belisama`: himself as required reviewer, self-review allowed (he is the only maintainer, so this is one-person control), "allow administrators to bypass" **unticked**, `main` as the only deployment branch; **before** any secret is added.
4. Create the one-day token of section 6 and store it as that environment's `NPM_TOKEN`. (Steps 4 and 6 applied to `0.1.0` only: later releases use trusted publishing, with no token; note of 2026-12-06 in section 6.)
5. Approve the push of the release commit and of its tag; dispatch the release workflow with `publish: true`; check what `pack` printed (versions `0.1.0`, the file lists, the ranges `^…`) against the local `scripts/check-pack.ts --release` output the agent gives him; approve `publish`.
6. Right after: require 2FA and refuse tokens on each package, delete the secret, revoke the token. Configure trusted publishing when the next release is ready (section 6).

## Options not chosen

- **`changeset publish` or `bun publish`.** The first leaves `workspace:` ranges under Bun; the second has no provenance and no OIDC (fact 2).
- **Publishing from the maintainer's workstation.** No provenance, and a tarball that no gate on a clean runner produced. Kept only as the last resort of section 6.
- **A placeholder version or staged publishing for the first version**, to configure trusted publishing before `0.1.0`: an empty version on the registry for no gain while token publication still works. It becomes the fallback after January 2027.
- **Staged publishing for every version** (a second approval, with 2FA on npmjs.com, on top of the GitHub environment): worth adding if the GitHub account is ever considered the weaker link.
- **Exact pins in published manifests** (the current rule): reproducibility already comes from the lockfile, and exact pins cause the duplicate-copy failures of fact 6 in hosts.
- **`core` as a regular dependency of `blocks`**: it installs a second `core` whenever the host's version differs.

## Amendments

- **ADR 0001 section 4** ("dependencies are pinned to exact versions"): the lockfile pins the installed versions; published manifests declare caret ranges (section 2).
- **ADR 0001 section 9**: one workflow may publish, under section 5's checks. **Section 10**: "publication in `0.x` happens once the library is stable" becomes "when the maintainer approves it" (his answer of 2026-11-30 at 16:36 already moved it earlier); the provenance mechanism and the registry account are decided here.
- **ADR 0002 section 2**: the `prosemirror-*` modules are declared with caret ranges whose lower bound is the locked version; the lockfile pins the repository.
- **ADR 0004 section 1**: `blocks` declares `core` as a peer dependency (`workspace:^`), and its `prosemirror-*` modules with the same ranges as `core`.
- **FR-G4**: "at exact versions" becomes "with a caret range whose lower bound is the version locked in `bun.lock`".

## Consequences

- New plan tasks under P-T4 (see the [plan](../context/plan.md#publication-readiness)): P-T4a, the tarball gate (done, `b0f230a`); P-T4b, ranges and peer dependencies (dependency check, `bunfig.toml`, lockfile, READMEs' install lines); P-T4c, Changesets `fixed` group, changelogs, the `major` check, the release mode and `--out` of the tarball gate; P-T4d, `release.yml` and the new workflow check, then a dry run (`publish: false`) once pushed. Then, after his "yes", the release commit (section 7) and his steps (section 8).
- **Residual risk of caret ranges.** Exact pins never controlled the transitive tree (`prosemirror-markdown` already pulls `markdown-it` `^15`, which pulls `argparse`); carets add that a host may resolve a newer minor or patch of a `prosemirror-*` module than the one tested here, and in theory one under another licence. Accepted: ProseMirror follows semantic versioning and has been MIT since 2015; the licence check keeps covering the locked tree. A periodic resolution without the lockfile may be added in M4.
- **The token route has a deadline** (January 2027): the first publication should happen before then, or use the fallback of section 6.
- The Bun-packed tarball published by npm with OIDC is not tested end to end; the `publish` job's integrity comparison after publication is the check.
- `@belisama/vue` and `@belisama/ai` follow the same rules when they are published.

## Review

Independent review of the proposal (delegated, read-only, 2026-12-01 at 22:15): **accept with findings**, no blocker. Answers:

- **M1** (trusted-publisher configurations expire after two days): section 6 now configures trusted publishing only when the next release is ready, and secures the packages at once after the first publication.
- **M2** (the token needs "Bypass 2FA"; token publication ends in January 2027): section 6 names the option, records the deadline and the fallbacks; Consequences repeat the deadline.
- **M3** (the pinned Node 22 image has npm 10.9.9; `ci-local.sh` hides the OIDC variables): section 1 and section 4 use a Node 24 image pinned by digest, run directly on the runner; section 6 says how the token reaches npm.
- **M4** (a dry run could reach an auto-created, unprotected environment): the `publish` input, default `false`, guards the `publish` job, and the workflow check requires that guard.
- **M5** (a `major` changeset on `0.1.0` gives `1.0.0`): section 3 records breaking changes as `minor` and adds a check.
- **M6** (the workflow check cannot express the amendment; scripts could hide a publish command): section 5 specifies a job-aware reader, scans `scripts/` and the `package.json` scripts, and states the amendment of ADR 0001 section 9. `Bun.YAML` is not used, because the repository tooling must run under Node too (ADR 0001).
- **Minor 1** (dependency-check rule, `bunfig.toml`, peers only): section 2. **Minor 2** (residual risk understated): Consequences. **Minor 3** (`CHANGELOG.md` not shipped): section 3 and the release mode of section 1. **Minor 4** (peer behaviour for hosts; Bun 1.4.5 to check): section 2. **Minor 5** (release-job safety): section 4. **Minor 6** (environment settings, self-review, GitHub 2FA): section 8. **Minor 7** (missing steps: npm membership, push, tags): sections 3 and 8. **Minor 8** (ADR 0001 sections 9 and 10 amended without saying so): Amendments.
- **Nits**: fact 7 says "observed"; the token is scoped to `@belisama`; `pack` tests the branch too; section 8 names what to check; the plan's "pre-release" wording is corrected; `--out` keeps the checked tarballs.

**Judge of the implementation** (P-T4a to P-T4d, `0896436..7dd7176`, delegated, read-only, reported on 2026-12-01 before 22:33): accept with findings, no blocker. Answered at 22:36: the workflow check reads quoted and commented job keys, refuses any unreadable line at the job level, any environment and `write-all` outside the `publish` job, `NPM_TOKEN` in any case and at the top level, quoted extra triggers, and requires both guards at job level (`publish` and `pack`) and `needs: pack` (major 1 and 2); the publish-command pattern covers `npx npm@11 publish`, `npm -w … publish`, `pnpm -r publish`, `lerna`, `semantic-release` and `release-it`; the changeset check reads quotes and comments and names unreadable lines; section 6 describes the token mechanism as implemented; the registry check retries; a package without `dist/` fails the tarball gate; the `publish` job passes `RUNNER_ENVIRONMENT` into its container for provenance; tarballs with links or pax headers are refused, as are ranges that are not registry ranges (URLs, aliases, tags, `*`); release mode requires the provenance repository and no `publishConfig`; ADR 0001 and ADR 0005 and `environment.md` no longer describe exact pins (ADR 0005, still proposed, now adds `prosemirror-changeset` as `^2.4.6`).
