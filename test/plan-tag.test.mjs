import assert from "node:assert/strict";
import test from "node:test";
import { planTag } from "../scripts/plan-tag.mjs";

const branch = "deps/ghostpdl-10.09.0";
const sha = "a".repeat(40);
const ref = "refs/tags/ghostpdl-10.09.0";

function fixture({ old = "10.8.4-1", version = "10.9.0-0", lock = version, root = lock,
  extra, source = sha, annotated = false, pkg = {}, packageOnly = false, mode = "" } = {}) {
  const paths = ["package-lock.json", "package.json"];
  if (!packageOnly) paths.push("ghostpdl", "ghostpdl.version");
  if (extra) paths.push(extra);
  const files = {
    "HEAD^1:ghostpdl.version": "10.08.1\n",
    "HEAD:ghostpdl.version": packageOnly ? "10.08.1\n" : "10.09.0\n",
    "HEAD^1:package.json": JSON.stringify({ version: old }),
    "HEAD:package.json": JSON.stringify({ version, ...pkg }),
    "HEAD^1:package-lock.json": JSON.stringify({ version: old, packages: { "": { version: old } } }),
    "HEAD:package-lock.json": JSON.stringify({ version: lock, packages: { "": { version: root } } }),
  };
  return (command, arg, option) => {
    switch (command) {
      case "show": return files[arg];
      case "diff": return option === "--summary" ? mode : paths.join("\0") + "\0";
      case "ls-tree": return `160000 commit ${source}\tghostpdl\n`;
      case "ls-remote":
        assert.equal(packageOnly, false, "Package releases must not query upstream");
        return annotated ? `tag-object\t${ref}\n${sha}\t${ref}^{}\n` : `${sha}\t${ref}\n`;
      default: throw new Error(command);
    }
  };
}

test("plan the tag for an exact upstream update with either kind of source tag", () => {
  assert.equal(planTag(branch, fixture()), "v10.9.0-0");
  assert.equal(planTag(branch, fixture({ old: "10.8.4", version: "10.9.0", annotated: true })), "v10.9.0");
});

test("tag package patches, first and subsequent prereleases, and promotions", () => {
  for (const [old, version] of [
    ["10.8.1", "10.8.2"],
    ["10.8.1", "10.8.2-0"],
    ["10.8.1-1", "10.8.1-2"],
    ["10.8.2-9", "10.8.2-10"],
    ["10.8.1-2", "10.8.1"],
    ["10.8.1-2", "10.8.2-0"],
  ]) {
    const git = fixture({ packageOnly: true, old, version });
    assert.equal(planTag(`release/${version}`, git), `v${version}`);
  }
});

test("reject ambiguous, repeated, skipped and out-of-line package releases", () => {
  for (const version of ["10.8.0", "10.8.1", "10.8.1-0", "10.8.2-1", "10.8.2-00",
    "10.8.3", "10.9.0", "11.0.0", "10.8.2-rc.1", "10.8.2+build", "v10.8.2"]) {
    const git = fixture({ packageOnly: true, old: "10.8.1", version });
    assert.throws(() => planTag(`release/${version}`, git), /bump/);
  }
});

test("require a matching branch, both lockfile versions and no unrelated changes", () => {
  const release = (options = {}) => fixture({ packageOnly: true, old: "10.8.1", version: "10.8.2", ...options });
  assert.throws(() => planTag("release/10.8.2-0", release()), /package.json/);
  assert.throws(() => planTag("release/10.8.2", release({ root: "10.8.1" })), /package-lock.json/);
  assert.throws(() => planTag("release/10.8.2", release({ pkg: { scripts: {} } })), /package.json/);
  assert.throws(() => planTag("release/10.8.2", release({ mode: "mode change" })), /only/);
  for (const extra of ["ghostpdl", "ghostpdl.version", "scripts/plan-tag.mjs", "README.md"]) {
    assert.throws(() => planTag("release/10.8.2", release({ extra })), /only/);
  }
});

test("do not tag unrelated PRs, extra changes, a different pin or a channel switch", () => {
  assert.throws(() => planTag("dependabot/npm_and_yarn/example", fixture()), /branch/);
  assert.throws(() => planTag("deps/ghostpdl-10.09.1", fixture()), /branch/);
  assert.throws(() => planTag(branch, fixture({ extra: "README.md" })), /only/);
  assert.throws(() => planTag(branch, fixture({ source: "b".repeat(40) })), /Submodule/);
  assert.throws(() => planTag(branch, fixture({ pkg: { scripts: {} } })), /package.json/);
  assert.throws(() => planTag(branch, fixture({ version: "10.9.0" })), /package.json/);
  assert.throws(() => planTag(branch, fixture({ lock: "10.9.1" })), /package-lock.json/);
});
