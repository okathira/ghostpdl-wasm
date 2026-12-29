# Development

For installation and examples, see the [package README](README.md).

## Build and test locally

Use Node.js 24, npm, Git and Docker with BuildKit and Linux containers. On Windows, check out the submodule with LF line endings.

```sh
git -c core.autocrlf=false submodule update --init --depth 1
npm ci
npm run build:docker
npm test
npm pack --dry-run
```

Docker generates the configure script with Autoconf and Automake, then builds only the Ghostscript target with the SDK pinned in the Dockerfile. It exports `dist/gs.js` and `dist/gs.wasm`. CI runs the build and tests on pull requests and release tags. Releases reuse the tested artifacts.

### Test coverage

`npm test` checks TypeScript consumers, both JS entry points and the runtime version. It converts PostScript to PDF, rewrites the PDF, renders it to PNG and checks the dimensions and sample pixels.

With Google Chrome installed, run `npm run test:chrome` after building. CI runs this on pull requests and release tags. It rewrites a sample PDF and compares the first page pixel by pixel across the default loader and the `wasmBinary` option. Playwright Core uses the installed browser and serves the test files in memory.

### Build settings

For a native Linux build with the matching Emscripten SDK, Autoconf, Automake and Make available, run `npm run build` instead of the Docker build. To compare a second optimization pass, run `npm run optimize:docker` after building. This writes `dist/gs.binaryen.wasm` using the SDK's wasm-opt.

The [Dockerfile](Dockerfile) pins the Emscripten SDK. See [compile.sh](compile.sh) for the complete list of linker and configure options. When upgrading the SDK, compare its default `INCOMING_MODULE_JS_API` with the explicit list in the build script. Preserve `wasmBinary` and check the runtime targets in the README and `engines.node` in the package metadata.

## Dependency updates

### GhostPDL

Git stores a commit for the GhostPDL submodule. `ghostpdl.version` records the corresponding release number. To stage both and bump the npm version in `package.json` and `package-lock.json` for a specific newer release, set `VERSION` to the release number as spelled by Artifex, including any leading zeros, and run this in Bash.

```sh
bash scripts/update-ghostpdl.sh "${VERSION:?Set VERSION to the upstream release number}"
```

With no argument the script uses the authenticated GitHub CLI to find the latest [stable distribution](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/latest) and fetches the matching `ghostpdl-X.Y.Z` source tag. It rejects release candidates and downgrades.

The npm major and minor follow the upstream release line. On a new line, start with the upstream patch. On the same line, use the larger of the upstream patch and the previous npm patch plus one. This accounts for skipped upstream releases and package-only fixes. If the package is a prerelease, the new version starts at `-0` on `next`. A stable package stays on the stable channel. Promoting a prerelease is a separate decision.

**Update GhostPDL** runs on Mondays or manually from `main`. It creates a branch for the new version and opens a PR. If GitHub Actions cannot create the PR, open it from the comparison link in the job summary. You may need to approve CI runs on PRs opened by the workflow.

### Dependabot

Dependabot checks npm, GitHub Actions and Docker weekly. A single npm patch update in one verified Dependabot commit that only modifies `package.json` or `package-lock.json` is eligible for automatic merging. After `check` succeeds, the workflow verifies the signed update metadata and merges only that exact commit under the branch protection rules. Other updates need manual review. Use `@dependabot rebase` to refresh a stale PR. To hold an update, convert the PR to a draft or close it before `check` finishes. Merging a Dependabot PR does not create a tag or publish an npm release.

## Releases

### Set up npm Trusted Publishing

Just before the first prerelease, configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `@okathira/ghostpdl-wasm` on npm. Select **GitHub Actions**, owner `okathira`, repository `ghostpdl-wasm` and workflow filename `release.yml`. Leave the environment blank. Keep **Allow npm publish** and **Allow npm dist-tag** unchecked. This permits staging and requires maintainer approval before a version becomes public.

The first publish must succeed within **two days of registration**. If the configuration expires, delete it on npm and register it again.

Only the stage job requests a GitHub OIDC token. It runs on a GitHub-hosted runner with Node.js 26 and npm 11.15.0 or newer. The workflow does not use `NPM_TOKEN`. Verify the first prerelease and its provenance on npm before revoking the old token and removing its GitHub secret. Once all publishers use OIDC, require 2FA and disallow token publishing in the package settings. A dry run cannot verify the OIDC exchange.

### Choose the release PR

For **GhostPDL updates**, review the proposed npm version on the generated `deps/ghostpdl-<upstream version>` branch. CI checks the submodule against the Artifex tag and requires exactly the submodule, upstream version file and calculated npm manifest changes.

For **package changes or promotions**, merge any code changes first. Start from an up-to-date, clean `main` and open a separate `release/<new npm version>` PR. Leave the leading `v` off the branch name. Only change `package.json` and `package-lock.json`. The package version and both root lockfile versions must agree with the branch. The major and minor must still match GhostPDL.

Choose one [npm version](https://docs.npmjs.com/cli/v11/commands/npm-version/) increment. These examples use a hypothetical release line.

| Goal | Current | Increment | Release branch | npm channel |
| --- | --- | --- | --- | --- |
| Ship a patch | 1.2.3 | `patch` | `release/1.2.4` | `latest` |
| Test the next patch | 1.2.3 | `prepatch` | `release/1.2.4-0` | `next` |
| Test another candidate | 1.2.4-0 | `prerelease` | `release/1.2.4-1` | `next` |
| Promote the candidate | 1.2.4-1 | `patch` | `release/1.2.4` | `latest` |

Use `--no-git-tag-version` to prevent npm from committing and tagging before review. For example, to prepare the first candidate from `1.2.3` in Bash:

```sh
git switch main
git pull --ff-only
git switch -c release/1.2.4-0
npm version prepatch --no-git-tag-version --ignore-scripts
git diff -- package.json package-lock.json
git add package.json package-lock.json
git commit -S -m "Prepare 1.2.4-0 for npm next"
git push -u origin HEAD
gh pr create --base main --fill
```

On a stable version, `prerelease` also starts the next patch at `-0`. On a candidate, `prepatch` advances to the next patch's `-0` and `prerelease` increments the current numeric suffix. Automatic package tags accept only these single-step transitions and `patch`. Keep unrelated changes and dependency updates in separate PRs.

### Automatic tagging and recovery

For either kind of PR, check **Tag releases → verify** and the required build before merging into `main`. Use a merge commit for multi-commit PRs so the first parent represents the entire pre-release state. CI repeats the checks on the merged commit. Forks and other branch names do not trigger tagging.

While the merge is still the tip of `main`, CI creates a lightweight `v<package version>` tag on it and dispatches `release.yml` on that tag. The tag itself is unsigned. The signed-commit requirement and npm approval still apply. No existing tag is moved. Do not push a second tag or dispatch a second release.

If tagging fails, inspect the merge, existing tags, release runs and npm first. If the correct tag exists but dispatch failed and no release started, run `gh workflow run release.yml --ref "v${VERSION:?Set VERSION to the npm version}"`. If `main` advanced before tagging, review the intended commit and any newer releases before proceeding.

For an explicitly signed tag or a named prerelease such as `1.2.4-rc.1`, prepare the version on a branch outside both automatic prefixes. After merging, confirm that the exact commit on `main` contains the intended version and that its tag is unused. Run `git tag -s "v$VERSION" "$MERGE_SHA" -m "Release $VERSION"` and `git push origin "refs/tags/v$VERSION"` with those values. The tag push starts the same staged workflow.

### Approve and verify either kind of release

The workflow validates the tag, runs the Node and Chrome checks and submits the tested tarball with `npm stage publish`. The dist-tag is set at staging time. Review the package, version, channel and provenance in **Staged Packages** on npm. [Approve with 2FA](https://docs.npmjs.com/staged-publishing/) to publish. Reject any unexpected submission.

For 30 minutes, the read-only verification job checks the public registry for the exact tarball integrity and expected dist-tag. GitHub Release creation requires a match. If approval takes longer, approve on npm first, then use **Re-run failed jobs** while the build artifacts are available. This also works if only GitHub Release creation failed. Avoid rerunning the entire workflow, which would try to stage the same version again. If staging itself fails, check both Staged Packages and the public registry before retrying. Stop on any integrity mismatch.
