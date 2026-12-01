# Environment

## Machine and paths

- Repository: `/home/jmercier/Codes/me/belenos-org/belisama` (moved on 2026-12-01 at 21:23: the projects of the umbrella organisation live under `~/Codes/me/belenos-org/`, as on GitHub), branch `main`, remote `origin` = `https://github.com/belenos-org/belisama.git`. A symbolic link keeps the old path `~/Codes/me/belisama` working for sessions started there; it can be removed once none uses it. Older documents cite the old paths.
- OS: Linux (GNOME on Wayland). The shell is bash.
- Containers: **podman** 5.8.9, rootless. Mount with `:Z` (SELinux).
- Sibling repositories, **read-only from a belisama session**:
  - `/home/jmercier/Codes/me/belenos-org/lugos` (moved with belisama; old path kept by a symbolic link) — the model for this repository's structure and tooling, and later, probably, a dependency of the optional AI package (never of `core`, `blocks` or `vue`);
  - `/home/jmercier/Codes/me/familly` — the first consumer's infrastructure and design notes.

## Toolchain (as in lugos; in place since M0 task T2)

- **Use pinned containers** for every check. The host Bun is 1.3.12 (seen on 2026-11-29), older than lugos's target 1.4.5; lugos recorded false failures with it.

  ```bash
  B="podman run --rm -v $PWD:/app:Z -w /app docker.io/oven/bun:1.4.5-slim"
  $B bun install --frozen-lockfile   # or: scripts/ci-local.sh install
  $B bun test
  ```

- **One command for every gate** (from M0): `scripts/ci-local.sh [dco|lock|install|check|test-bun|test-node|demo|release-pack|all]` (the `spikes` stage was removed with the spikes at M1-T12). Every stage except `install` and `lock` runs with `--network=none`; `dco` reads the history with the host's git. Since M1-T2, `check` builds core (`tsc -b`), compares its API with `api/core.d.ts` (`bun scripts/check-api.ts --update` after a deliberate API change) and runs the size and line check; since 2026-12-01 (P-T4) it also packs every package with `bun pm pack` and checks the tarballs a consumer would install (`scripts/check-pack.ts`: no `workspace:` range left, no build state or sources shipped, every export target present, every import declared, every entry imported with no DOM and type-checked under the `nodenext` and `bundler` resolutions with `skipLibCheck` off); `release-pack` (not part of `all`) builds and checks the tarballs in release mode and keeps them in `dist/tarballs/` for the release workflow (`.github/workflows/release.yml`, ADR 0006), and `changeset version` runs on the host because it reads git; `demo` builds the offline demo page (`demo/`, a host of core and blocks through their public entries since M2-T9) into `dist/demo/` (serve it with `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo`).
- **Version pins.** Images pinned by tag and digest, dependencies pinned to exact versions through a committed lockfile; since ADR 0006 (2026-12-01) the published manifests declare caret ranges whose lower bound is the locked version. Pins were re-verified on 2026-11-29 at 22:39 ([facts](facts.md#1b-toolchain-pins-re-verified-for-m0-task-t2-2026-11-29-2239-cet)).
- **Browsers and devices.** No real phone or tablet is needed (maintainer's decision of 2026-11-30, 00:03). Manual checks run on the workstation: narrow screens in the device mode of Chrome DevTools (for example 360 × 800, 768 × 1024, 1280 × 800), composition with dead keys in Chrome and Safari on macOS or with a desktop IME, and a screen reader when available. Device mode does not reproduce real virtual keyboards: an accepted residual risk ([requirements E8](requirements.md#e8-mobile-first-and-how-it-is-verified)).
- **Python is not used by belisama.**

## Identities

- **Git author:** `PhD Jonathan MERCIER <jonathan@mercier.paris>`, the personal identity, loaded from `~/.gitconfig-personal` through `includeIf "gitdir:~/Codes/me/"`. Checked on 2026-11-29 with `git config user.email`. Commits carry `Signed-off-by` (`git commit -s`).
- **GitHub CLI:** use only the **personal** account (`bioinfornatics`, as for lugos). Check `gh auth status` before any remote operation. Never use a professional account for this project. The repository lives in the umbrella organisation `belenos-org` (option A, decision of 2026-12-01, 21:14), which this personal account administers; lugos joined it on 2026-12-01 (`belenos-org/lugos`, checked at 21:54).
- **npm:** check `npm whoami` and the registry (`https://registry.npmjs.org/`) before anything related to publishing. Never publish to a company registry. No `.npmrc` may point to a private editor registry.

## Actions that need explicit approval

Ask the maintainer and wait for an explicit "yes" in the current conversation before:

- creating a remote repository, changing its visibility, or pushing to it;
- reserving an npm scope or name, `npm publish`, `npm dist-tag`, `npm deprecate`;
- spending money: paid services, paid APIs, devices or device clouds;
- adding a dependency outside the allow-list, or any dependency with telemetry (the only standing exception is `argparse` declared `PSF-2.0`, decided on 2026-11-29 at 22:13; any other `PSF-2.0` package still needs approval);
- writing code in `packages/vue` (the maintainer writes it);
- deleting history, force-pushing or rewriting tags.

Local commits on `main` are fine. ADR 0001 was accepted on 2026-11-29 at 22:37; dependencies are installed only from the committed lockfile (`--frozen-lockfile`), through `scripts/ci-local.sh install`.

## Secrets

belisama needs no secret: it makes no network call. Tests, fixtures and examples never contain tokens or personal data. Images in fixtures are generated or under a free licence.

## Research tips (this machine)

- Generic web search (`ddgs`) is blocked here (CAPTCHAs).
- What works:
  - the npm registry (`https://registry.npmjs.org/<pkg>/latest`, `https://registry.npmjs.org/-/v1/search?text=...`);
  - the GitHub API (`gh api ...`);
  - `curl -sL -A Mozilla/5.0 <url> | uvx html2text --ignore-links`;
  - raw files from `raw.githubusercontent.com` and `unpkg.com`.
- ProseMirror's source is no longer on GitHub; read published packages on `unpkg.com` or the registry.

## Relationship with the first consumer

- The first consumer's design lives in another repository, managed in a different session. Its tracker references this work as `familly-fuw.13`.
- **Do not modify that repository, or lugos, from a belisama session.** Report milestone progress to the maintainer, who updates the consumer side.
