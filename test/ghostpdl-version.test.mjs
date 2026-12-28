import assert from "node:assert/strict";
import test from "node:test";
import { nextPackageVersion, updatedManifests } from "../scripts/ghostpdl-version.mjs";

test("follow the release line without reusing package-only patches", () => {
  assert.equal(nextPackageVersion("10.08.1", "10.08.2", "10.8.4"), "10.8.5");
  assert.equal(nextPackageVersion("10.08.1", "10.08.4", "10.8.1"), "10.8.4");
  assert.equal(nextPackageVersion("10.08.1", "10.09.0", "10.8.4"), "10.9.0");
  assert.equal(nextPackageVersion("10.09.2", "11.00.1", "10.9.5"), "11.0.1");
});

test("a prerelease stays on next when GhostPDL changes", () => {
  assert.equal(nextPackageVersion("10.08.1", "10.08.2", "10.8.1-1"), "10.8.2-0");
  assert.equal(nextPackageVersion("10.08.1", "10.09.0", "10.8.4-rc.2"), "10.9.0-0");
});

test("reject non-upgrades, ambiguous versions and mismatched release lines", () => {
  for (const target of ["10.08.1", "10.8.1", "10.07.9", "10.08.0", "10.09.0rc1", "11.0"]) {
    assert.throws(() => nextPackageVersion("10.08.1", target, "10.8.1"));
  }
  assert.throws(() => nextPackageVersion("10.08.1", "10.09.0", "10.7.1"));
});

test("change only the package and both root lock versions", () => {
  const pkg = { version: "10.8.2", name: "example" };
  const dep = { version: "1.0.0" };
  const lock = { ...pkg, packages: { "": { ...pkg }, "node_modules/dep": dep } };
  const read = path => ({
    "package.json": JSON.stringify(pkg),
    "package-lock.json": JSON.stringify(lock),
    "ghostpdl.version": "10.08.1\n",
  })[path];
  const next = { ...pkg, version: "10.8.3" };
  assert.deepEqual(updatedManifests(read, "10.08.2"), {
    "package.json": next,
    "package-lock.json": { ...next, packages: { "": next, "node_modules/dep": dep } },
  });
  lock.packages[""].version = "10.8.0";
  assert.throws(() => updatedManifests(read, "10.08.2"), /disagree/);
});
