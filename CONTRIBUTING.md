# Developing ghostpdl-wasm

For installation and examples, see the [package README](README.md).

## Build and test

Use Node.js 24, npm, Git and Docker with BuildKit and Linux containers.
On Windows, check out the submodule with LF line endings.

```sh
git -c core.autocrlf=false submodule update --init --depth 1
npm ci
npm run build:docker
npm test
npm pack --dry-run
```

Docker generates the configure script with Autoconf and Automake, then
builds only the Ghostscript target with the SDK pinned in the Dockerfile.
It exports `dist/gs.js` and `dist/gs.wasm`. CI runs the build and tests on pull
requests and release tags. Releases reuse the tested artifacts.

The tests check TypeScript consumers, both JS entry points and the runtime
version. They convert PostScript to PDF, rewrite that PDF, render it to PNG
and check the dimensions and sample pixels.

With Google Chrome installed, run `npm run test:chrome` after building.
CI runs this on pull requests and release tags. It rewrites a sample PDF
and compares the first page pixel by pixel across the default loader
and the `wasmBinary` option. Playwright Core uses the installed browser
and serves the test files in memory.

For a native Linux build with the matching Emscripten SDK, Autoconf,
Automake and Make available, run `npm run build` instead of the Docker build.
To compare a second optimization pass, run `npm run optimize:docker` after
building. This writes `dist/gs.binaryen.wasm` using the SDK's wasm-opt.

### Build settings

The [Dockerfile](Dockerfile) pins the Emscripten SDK. See
[compile.sh](compile.sh) for the complete list of linker and configure
options. When upgrading the SDK, compare its default `INCOMING_MODULE_JS_API`
with the explicit list in the build script. Preserve `wasmBinary` and check
the runtime targets in the README and `engines.node` in the package metadata.

## Dependency updates

Git stores a commit for the GhostPDL submodule. `ghostpdl.version` records
the corresponding release number. To stage both and bump the npm version
in `package.json` and `package-lock.json` for a specific newer
release, set `VERSION` to the release number as spelled by Artifex, including
any leading zeros, and run this in Bash.

```sh
bash scripts/update-ghostpdl.sh "${VERSION:?Set VERSION to the upstream release number}"
```

With no argument the script uses the authenticated GitHub CLI to find the
latest [stable distribution](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/latest)
and fetches the matching `ghostpdl-X.Y.Z` source tag. It rejects release
candidates and downgrades.

The npm major and minor follow the upstream release line. On a new line,
start with the upstream patch. On the same line, use the larger of the
upstream patch and the previous npm patch plus one. This accounts for
skipped upstream releases and package-only fixes. If the package is a
prerelease, the new version starts at `-0` on `next`. A stable package stays
on the stable channel. Promoting a prerelease is a separate decision.

The **Update GhostPDL** workflow runs on Mondays or on manual dispatch from
the default branch. It pushes a versioned branch and opens a PR. The
organization and repository must allow GitHub Actions to create pull
requests. If that step is blocked, use the comparison link in the job
summary to open the PR. A maintainer may need to approve the CI run for
a PR created by the workflow token.

Dependabot checks npm, GitHub Actions and Docker weekly. A single npm
patch update in one verified Dependabot commit that only modifies
`package.json` or `package-lock.json` is eligible for automatic merging.
After `check` succeeds, the workflow verifies the signed update metadata
and merges only that exact commit under the branch protection rules.
Other updates need manual review. Use `@dependabot rebase` to refresh a
stale PR. To hold an update, convert the PR to a draft or close it before
`check` finishes.
Merging a Dependabot PR does not create a tag or publish an npm release.

## Publishing a release

### One-time setup for maintainers

Just before the first prerelease, configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/)
for `@okathira/ghostpdl-wasm` on npm. Select **GitHub Actions**, owner
`okathira`, repository `ghostpdl-wasm` and workflow filename `release.yml`.
Leave the environment blank. Keep **Allow npm publish** and **Allow npm
dist-tag** unchecked. This permits staging and requires maintainer approval
before a version becomes public.

The first publish must succeed within **two days of registration**.
If the configuration expires, delete it on npm and register it again.

Only the stage job requests a GitHub OIDC token. It runs on a GitHub-hosted
runner with Node.js 26 and npm 11.15.0 or newer. The workflow does not use
`NPM_TOKEN`. Verify the first prerelease and its provenance on npm before
revoking the old token and removing its GitHub secret. Once all publishers
use OIDC, require 2FA and disallow token publishing in the package settings.
A dry run cannot verify the OIDC exchange.

### Automatic tags for GhostPDL updates

Review the proposed npm version and the **Tag GhostPDL updates** check.
Merge the in-repository `deps/ghostpdl-<upstream version>` PR into `main`.
CI compares the merge against its first parent. It requires exactly the
upstream gitlink, version file and calculated npm manifest changes, and
checks the gitlink against the Artifex tag. Keep unrelated changes separate.

While the merge is still the tip of `main`, CI creates a lightweight
`v<package version>` tag on that commit. It dispatches `release.yml` on the
tag because pushes from the workflow token do not start another workflow.
No existing tag is moved. If the tag step fails, inspect the commit,
tag, existing release runs and npm before retrying. If the correct tag
exists but dispatch failed and no release started, run
`gh workflow run release.yml --ref "v${VERSION:?Set VERSION to the npm version}"`.
If `main` advanced before tagging, review the merge and any newer releases
before considering a manual tag.

### Manual tags for promotions and package-only releases

Choose the npm version using the [versioning policy](README.md#versioning).
Update the npm package version and lockfile together. Merge the change
into `main`, then tag that commit. Push a tag matching
`v` plus the exact version in `package.json`. For example, `1.2.0` requires
`v1.2.0` and targets `latest`. A version such as `1.2.0-rc.1` requires
`v1.2.0-rc.1` and targets `next` as a prerelease.

### Approve and verify either kind of release

The workflow validates the tag, runs the Node and Chrome checks and
submits the tested tarball with `npm stage publish`. The dist-tag is set
at staging time. Review the package, version, channel and provenance in
**Staged Packages** on npm. [Approve with 2FA](https://docs.npmjs.com/staged-publishing/)
to publish. Reject any unexpected submission.

For 30 minutes, the read-only verification job checks the public registry
for the exact tarball integrity and expected dist-tag. GitHub Release
creation requires a match. If approval takes longer, approve on npm first,
then use **Re-run failed jobs** while the build artifacts are available.
This also works if only GitHub Release creation failed. Avoid rerunning
the entire workflow, which would try to stage the same version again.
If staging itself fails, check both Staged Packages and the public registry
before retrying. Stop on any integrity mismatch.
