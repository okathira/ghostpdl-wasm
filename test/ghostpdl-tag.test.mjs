import assert from "node:assert/strict";
import test from "node:test";
import { planTag } from "../scripts/ghostpdl-tag.mjs";

const branch = "deps/ghostpdl-10.09.0";
const sha = "a".repeat(40);
const ref = "refs/tags/ghostpdl-10.09.0";

function fixture({ old = "10.8.4-1", version = "10.9.0-0", lock = version,
  extra = "", source = sha, annotated = false, pkg = {} } = {}) {
  const paths = ["ghostpdl", "ghostpdl.version", "package-lock.json", "package.json"];
  const files = {
    "HEAD^1:ghostpdl.version": "10.08.1\n",
    "HEAD:ghostpdl.version": "10.09.0\n",
    "HEAD^1:package.json": JSON.stringify({ version: old }),
    "HEAD:package.json": JSON.stringify({ version, ...pkg }),
    "HEAD^1:package-lock.json": JSON.stringify({ version: old, packages: { "": { version: old } } }),
    "HEAD:package-lock.json": JSON.stringify({ version: lock, packages: { "": { version: lock } } }),
  };
  return (command, arg) => {
    switch (command) {
      case "show": return files[arg];
      case "diff": return paths.join("\n") + "\n" + extra;
      case "ls-tree": return `160000 commit ${source}\tghostpdl\n`;
      case "ls-remote": return annotated ? `tag-object\t${ref}\n${sha}\t${ref}^{}\n` : `${sha}\t${ref}\n`;
      default: throw new Error(command);
    }
  };
}

test("plan the tag for an exact upstream update with either kind of source tag", () => {
  assert.equal(planTag(branch, fixture()), "v10.9.0-0");
  assert.equal(planTag(branch, fixture({ old: "10.8.4", version: "10.9.0", annotated: true })), "v10.9.0");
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
